use super::{err, jsonl::LineIndex, sidecar, Indexed, KeyState, Result};
use crate::native_error::NativeError;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::SystemTime,
};

// Bump this when the layout of an index or its sidecars changes.
const FORMAT: u32 = 1;
static MANIFEST_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Stamp {
    size: u64,
    modified: Option<SystemTime>,
}

impl Stamp {
    fn file(file: &File) -> Result<Self> {
        let info = file.metadata().map_err(err)?;
        Ok(Self {
            size: info.len(),
            modified: info.modified().ok(),
        })
    }
}

#[derive(Serialize, Deserialize)]
struct IndexFiles {
    index: u64,
    children: Option<u64>,
    branches: Option<u64>,
    keys: Option<u64>,
    branch_count: u64,
    key_state: KeyState,
}

#[derive(Serialize, Deserialize)]
struct Manifest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cursor: Option<Checkpoint>,
    format: u32,
    generation: String,
    stamp: Stamp,
    hash: [u8; 32],
    files: IndexFiles,
    counts: [u64; 3],
    jsonl: bool,
    long: Option<IndexFiles>,
}

struct Entry(PathBuf);

impl Entry {
    fn manifest(&self) -> PathBuf {
        self.0.join("current.json")
    }
    fn index(&self, generation: &str) -> PathBuf {
        self.0.join(generation).with_extension("idx")
    }
    fn read(&self) -> Option<Manifest> {
        // Manifest size stays small even for very large sources.
        let data = File::open(self.manifest()).ok()?;
        let manifest: Manifest = serde_json::from_reader(data.take(64 * 1024)).ok()?;
        (manifest.format == FORMAT && valid_generation(&manifest.generation)).then_some(manifest)
    }
    fn discard(&self, generation: &str) -> bool {
        let _guard = MANIFEST_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if self
            .read()
            .is_some_and(|manifest| manifest.generation == generation)
        {
            return fs::remove_file(self.manifest()).is_ok();
        }
        false
    }
    fn lease(&self, generation: &str) -> Result<File> {
        let _guard = MANIFEST_LOCK.lock().map_err(err)?;
        let lease = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(self.0.join(generation).with_extension("lease"))
            .map_err(err)?;
        lease.lock_shared().map_err(err)?;
        Ok(lease)
    }
    fn clean_abandoned(&self, reusable: bool) {
        let _guard = MANIFEST_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let current = reusable
            .then(|| self.read())
            .flatten()
            .map(|manifest| manifest.generation);
        let Ok(entries) = self.0.read_dir() else {
            return;
        };
        for file in entries.flatten() {
            let path = file.path();
            if path.extension().and_then(|value| value.to_str()) != Some("lease") {
                continue;
            }
            if !crate::cache_directory::managed_file(&file.file_name().to_string_lossy(), false) {
                continue;
            }
            let Some(key) = path.file_stem().and_then(|value| value.to_str()) else {
                continue;
            };
            if !valid_generation(key) || current.as_deref() == Some(key) {
                continue;
            }
            if !fs::symlink_metadata(&path)
                .is_ok_and(|meta| meta.is_file() && !crate::cache_directory::is_redirected(&meta))
            {
                continue;
            }
            let Ok(lease) = OpenOptions::new().read(true).write(true).open(&path) else {
                continue;
            };
            if lease.try_lock().is_err() {
                continue;
            }
            remove_index_files(&self.index(key));
            let _ = fs::remove_file(path.with_extension("tmp"));
            let _ = fs::remove_file(&path);
        }
    }
}

pub(crate) fn clean_interrupted(root: &Path) {
    let plain_directory = |path: &Path| {
        fs::symlink_metadata(path)
            .is_ok_and(|meta| meta.is_dir() && !crate::cache_directory::is_redirected(&meta))
    };
    if !plain_directory(root) {
        return;
    }
    Entry(root.to_owned()).clean_abandoned(false);
    let retained = root.join("reopen-v1");
    if !plain_directory(&retained) {
        return;
    }
    if let Ok(sources) = retained.read_dir() {
        for source in sources.flatten() {
            let name = source.file_name();
            let key = name.to_string_lossy();
            let path = source.path();
            if key.len() == 64
                && key.bytes().all(|byte| byte.is_ascii_hexdigit())
                && plain_directory(&path)
            {
                Entry(path).clean_abandoned(true);
            }
        }
    }
}

fn valid_generation(key: &str) -> bool {
    !key.is_empty()
        && key.len() < 160
        && key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

pub(super) struct Session {
    entry: Entry,
    generation: String,
    reusable: bool,
    expected: Option<[u8; 32]>,
    confirmed: bool,
    cancel: Arc<AtomicBool>,
    lease: Option<File>,
}

impl Session {
    pub(super) fn retained(&self) -> bool {
        self.reusable
            && self
                .entry
                .read()
                .is_some_and(|manifest| manifest.generation == self.generation)
    }
    pub(super) fn keep_files(&mut self) -> bool {
        let _guard = MANIFEST_LOCK
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if self.retained() {
            if let Some(lease) = &self.lease {
                let _ = lease.set_modified(SystemTime::now());
            }
            return true;
        }
        self.lease.take();
        let path = self.entry.0.join(&self.generation).with_extension("lease");
        let Ok(lease) = OpenOptions::new().read(true).write(true).open(path) else {
            return true;
        };
        if lease.try_lock().is_err() {
            return true;
        }
        self.lease = Some(lease);
        false
    }
}

fn hash_file(path: &Path, stamp: &Stamp, cancel: &AtomicBool) -> Result<[u8; 32]> {
    let mut file = File::open(path).map_err(err)?;
    if &Stamp::file(&file)? != stamp {
        return Err(NativeError::localized(
            "The file has changed",
            "文件已发生变化",
        ));
    }
    let mut digest = Sha256::new();
    let mut buffer = vec![0; 1024 * 1024];
    let mut bytes = 0;
    loop {
        if cancel.load(Ordering::Acquire) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        let n = file.read(&mut buffer).map_err(err)?;
        if n == 0 {
            break;
        }
        bytes += n as u64;
        digest.update(&buffer[..n]);
    }
    if bytes != stamp.size
        || &Stamp::file(&file)? != stamp
        || &Stamp::file(&File::open(path).map_err(err)?)? != stamp
    {
        return Err(NativeError::localized(
            "The file has changed",
            "文件已发生变化",
        ));
    }
    Ok(digest.finalize().into())
}

fn open_part(path: &Path, len: u64) -> Result<File> {
    let file = File::open(path).map_err(err)?;
    if file.metadata().map_err(err)?.len() != len {
        return Err(NativeError::localized(
            "The disk index is incomplete",
            "磁盘索引不完整",
        ));
    }
    Ok(file)
}

impl IndexFiles {
    fn collect(doc: &Indexed, sync: &mut Vec<File>) -> Result<Self> {
        let mut size = |file: &File| {
            sync.push(file.try_clone().map_err(err)?);
            file.metadata().map(|value| value.len()).map_err(err)
        };
        Ok(Self {
            index: size(
                doc.index
                    .as_ref()
                    .ok_or_else(|| NativeError::localized("The index is closed", "索引已关闭"))?,
            )?,
            children: doc.children.as_ref().map(&mut size).transpose()?,
            branches: doc.branches.as_ref().map(&mut size).transpose()?,
            keys: doc.keys.as_ref().map(&mut size).transpose()?,
            branch_count: doc.branch_count,
            key_state: doc.key_state.clone(),
        })
    }

    fn restore(&self, path: &str, index: PathBuf) -> Result<Indexed> {
        let source = File::open(path).map_err(err)?;
        let file = open_part(&index, self.index)?;
        let mut doc = Indexed::from_files(path, index, source, file)?;
        // Preserve the published generation until its owner has accepted it.
        doc.owned = false;
        doc.children = self
            .children
            .map(|n| open_part(&doc.children_path, n))
            .transpose()?;
        doc.branches = self
            .branches
            .map(|n| open_part(&doc.branches_path, n))
            .transpose()?;
        doc.keys = self
            .keys
            .map(|n| open_part(&doc.keys_path, n))
            .transpose()?;
        doc.branch_count = self.branch_count;
        doc.key_state = self.key_state.clone();
        Ok(doc)
    }
}

fn remove_index_files(index: &Path) {
    for base in [index.to_path_buf(), index.with_extension("nodes")] {
        for suffix in [
            "",
            ".children",
            ".branches",
            ".keys",
            ".keysort-a",
            ".keysort-b",
        ] {
            let _ = fs::remove_file(sidecar(&base, suffix));
        }
    }
}

fn restore(path: &str, index: PathBuf, stamp: &Stamp, manifest: &Manifest) -> Result<Indexed> {
    let mut doc = manifest.files.restore(path, index)?;
    if Stamp::file(&doc.source)? != *stamp {
        return Err(NativeError::localized(
            "The file has changed",
            "文件已发生变化",
        ));
    }
    if manifest.jsonl {
        let long = manifest
            .long
            .as_ref()
            .map(|files| files.restore(path, doc.index_path.with_extension("nodes")))
            .transpose()?;
        [doc.records, doc.bad, doc.comments] = manifest.counts;
        doc.kind = "jsonl".into();
        let offsets = File::open(&doc.index_path).map_err(err)?;
        doc.jsonl = Some(Box::new(LineIndex::restore(
            &doc.source_path,
            offsets,
            stamp.size,
            manifest.counts,
            long,
        )?));
    }
    Ok(doc)
}

pub(crate) struct Options {
    pub wrap: bool,
    pub strict: bool,
    pub reuse: bool,
    pub verify_first: bool,
}

#[derive(Serialize, Deserialize)]
struct Checkpoint {
    stack: Vec<(u64, super::Node)>,
    pos: u64,
    nodes: u64,
    done: bool,
    kind: u64,
}

pub(super) fn hash_range(
    path: &Path,
    from: u64,
    to: u64,
    mut digest: Sha256,
    cancel: &AtomicBool,
) -> Result<Sha256> {
    let mut file = File::open(path).map_err(err)?;
    file.seek(SeekFrom::Start(from)).map_err(err)?;
    let mut buf = vec![0; 64 * 1024];
    let mut left = to - from;
    while left > 0 {
        if cancel.load(Ordering::Relaxed) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        let size = left.min(buf.len() as u64) as usize;
        file.read_exact(&mut buf[..size]).map_err(err)?;
        digest.update(&buf[..size]);
        left -= size as u64;
    }
    Ok(digest)
}

// A resumed generation is mutable. Require exclusive ownership before appending.
fn resume_lazy(entry: &Entry, path: &str, strict: bool, cancel: &AtomicBool) -> Option<Indexed> {
    let m = entry.read()?;
    let c = m.cursor?;
    let source = File::open(path).ok()?;
    if c.stack.len() > 128
        || c.nodes > m.stamp.size.saturating_add(1)
        || c.nodes > u64::MAX / 48
        || c.stack.iter().any(|(id, n)| {
            *id == 0
                || *id >= c.nodes
                || n.count == 0
                || n.count > c.nodes
                || !matches!(n.kind, 1 | 2)
        })
        || (!c.stack.is_empty() && (c.done || m.counts[0] == 0 || m.jsonl))
        || Stamp::file(&source).ok()? != m.stamp
        || c.pos > m.stamp.size
        || !matches!(c.kind, 1 | 2)
        || c.nodes <= m.counts[0]
        || (strict && (m.counts[1] > 0 || m.counts[2] > 0))
    {
        return None;
    }
    let index = entry.index(&m.generation);
    let writable = |p: &Path, len: u64| {
        let meta = fs::symlink_metadata(p).ok()?;
        if !meta.is_file() || crate::cache_directory::is_redirected(&meta) || meta.len() != len {
            return None;
        }
        OpenOptions::new().read(true).write(true).open(p).ok()
    };
    let lease = writable(&index.with_extension("lease"), 0)?;
    lease.try_lock().ok()?;
    let digest = hash_range(Path::new(path), 0, c.pos, Sha256::new(), cancel).ok()?;
    if <[u8; 32]>::from(digest.clone().finalize()) != m.hash {
        return None;
    }
    let ids = writable(&index.with_extension("nodes"), m.counts[0].checked_mul(8)?)?;
    let file = writable(&index, m.files.index)?;
    let mut doc = Indexed::from_files(path, index, source, file).ok()?;
    doc.owned = false;
    if let Some(len) = m.files.children {
        doc.children = Some(writable(&doc.children_path, len)?);
    }
    if let Some(len) = m.files.branches {
        doc.branches = Some(writable(&doc.branches_path, len)?);
    }
    if let Some(len) = m.files.keys {
        doc.keys = Some(writable(&doc.keys_path, len)?);
    }
    doc.key_state = m.files.key_state;
    doc.branch_count = m.files.branch_count;
    [doc.records, doc.bad, doc.comments] = m.counts;
    if m.jsonl {
        doc.kind = "jsonl".into();
    }
    doc.lazy = Some(super::lazy::Cursor {
        stack: c.stack,
        ids,
        pos: c.pos,
        nodes: c.nodes,
        done: c.done,
        kind: c.kind,
        digest,
    });
    doc.cache = Some(Session {
        entry: Entry(entry.0.clone()),
        generation: m.generation,
        reusable: true,
        expected: None,
        confirmed: false,
        cancel: Arc::new(AtomicBool::new(false)),
        lease: Some(lease),
    });
    doc.owned = true;
    Some(doc)
}

pub(super) fn save_lazy(doc: &Indexed) -> Result<()> {
    let Some(session) = doc.cache.as_ref().filter(|s| s.reusable) else {
        return Ok(());
    };
    let c = doc.lazy.as_ref().unwrap();
    let manifest = Manifest {
        format: FORMAT,
        generation: session.generation.clone(),
        stamp: Stamp {
            size: doc.size,
            modified: doc.modified,
        },
        hash: c.digest.clone().finalize().into(),
        counts: [doc.records, doc.bad, doc.comments],
        jsonl: doc.kind == "jsonl",
        long: None,
        files: IndexFiles::collect(doc, &mut Vec::new())?,
        cursor: Some(Checkpoint {
            stack: c.stack.clone(),
            pos: c.pos,
            nodes: c.nodes,
            done: c.done,
            kind: c.kind,
        }),
    };
    let _guard = MANIFEST_LOCK.lock().map_err(err)?;
    publish_manifest(session, &manifest)
}

pub(crate) fn open_lazy(
    path: &str,
    dir: &Path,
    generation: &str,
    count: u64,
    strict: bool,
    reuse: bool,
    cancel: &AtomicBool,
) -> Result<(Indexed, serde_json::Value)> {
    let retained = reuse
        .then(|| fs::canonicalize(path).ok())
        .flatten()
        .and_then(|canonical| {
            let location = dir
                .join("reopen-v1")
                .join(crate::cache_directory::lazy_key(&canonical));
            fs::create_dir_all(&location).ok()?;
            Some(Entry(location))
        });
    let reusable = retained.is_some();
    let entry = retained.unwrap_or_else(|| Entry(dir.to_owned()));
    if reusable {
        entry.clean_abandoned(true);
        if let Some(mut doc) = resume_lazy(&entry, path, strict, cancel) {
            if !doc.lazy.as_ref().unwrap().done
                && doc.lazy.as_ref().unwrap().stack.is_empty()
                && doc.records < count
            {
                doc.extend_lazy(count - doc.records, strict, cancel)?;
            }
            let info = doc.info(true, strict)?;
            return Ok((doc, info));
        }
    }
    let lease = entry.lease(generation)?;
    let index = entry.index(generation);
    let session = Session {
        entry,
        generation: generation.to_owned(),
        reusable,
        expected: None,
        confirmed: false,
        cancel: Arc::new(AtomicBool::new(false)),
        lease: Some(lease),
    };
    let (mut doc, info) = Indexed::open_lazy(path, index, count, strict, cancel)?;
    doc.cache = Some(session);
    let _ = save_lazy(&doc);
    Ok((doc, info))
}

pub(crate) fn open(
    path: &str,
    dir: &Path,
    generation: &str,
    cancel: &AtomicBool,
    progress: &dyn Fn(Option<u64>),
    options: Options,
) -> Result<(Indexed, serde_json::Value)> {
    let Options {
        wrap,
        strict,
        reuse,
        verify_first,
    } = options;
    let entry = if reuse {
        fs::canonicalize(path).ok().and_then(|canonical| {
            let key = crate::cache_directory::source_key(&canonical);
            let dir = dir.join("reopen-v1").join(key);
            fs::create_dir_all(&dir).ok().map(|_| Entry(dir))
        })
    } else {
        None
    };
    if let Some(entry) = entry.as_ref() {
        entry.clean_abandoned(true);
        if let Some(manifest) = entry.read().filter(|m| m.cursor.is_none()) {
            let mut source = File::open(path).map_err(err)?;
            Indexed::check_source_prefix(&mut source)?;
            let stamp = Stamp::file(&source)?;
            let index = entry.index(&manifest.generation);
            // Size mismatches never need a hash. Known metadata changes require
            // confirmation before exposing byte offsets from an older version.
            let matched = stamp.size == manifest.stamp.size;
            let confirm =
                matched && (verify_first || stamp.modified.is_none() || stamp != manifest.stamp);
            let eligible = matched
                && (!confirm || {
                    progress(None);
                    hash_file(Path::new(path), &stamp, cancel)
                        .is_ok_and(|hash| hash == manifest.hash)
                });
            if cancel.load(Ordering::Acquire) {
                return Err(NativeError::localized("Cancelled", "已取消"));
            }
            if let Some(lease) = eligible
                .then(|| entry.lease(&manifest.generation).ok())
                .flatten()
            {
                if let Ok(mut doc) = restore(path, index.clone(), &stamp, &manifest) {
                    if let Ok(mut info) = doc.info(wrap, strict) {
                        let _ = lease.set_modified(SystemTime::now());
                        info["verificationPending"] = serde_json::json!(!confirm);
                        doc.cache = Some(Session {
                            entry: Entry(entry.0.clone()),
                            generation: manifest.generation,
                            reusable: true,
                            expected: Some(manifest.hash),
                            confirmed: confirm,
                            cancel: Arc::new(AtomicBool::new(false)),
                            lease: Some(lease),
                        });
                        doc.owned = true;
                        if let Some(long) = doc.jsonl.as_mut().and_then(|lines| lines.long.as_mut())
                        {
                            long.owned = true;
                        }
                        return Ok((doc, info));
                    }
                }
            }
            if entry.discard(&manifest.generation) {
                entry.clean_abandoned(true);
            }
        }
    }
    let reusable = entry.is_some();
    let entry = entry.unwrap_or_else(|| Entry(dir.to_owned()));
    let lease = entry.lease(generation)?;
    let index = entry.index(generation);
    let session = Session {
        entry,
        generation: generation.to_owned(),
        reusable,
        expected: None,
        confirmed: false,
        cancel: Arc::new(AtomicBool::new(false)),
        lease: Some(lease),
    };
    let mut doc = Indexed::open(path, index, cancel, &|bytes| progress(Some(bytes)))?;
    let info = doc.info(wrap, strict)?;
    doc.cache = Some(session);
    Ok((doc, info))
}

pub(crate) fn cancel(doc: &Indexed, forget: bool) {
    if let Some(session) = doc.cache.as_ref() {
        session.cancel.store(true, Ordering::Release);
        if forget && session.reusable {
            session.entry.discard(&session.generation);
        }
    }
}

pub(crate) fn verify(doc: &Mutex<Indexed>) -> Result<bool> {
    // Keep the document lock available for pagination and search while hashing.
    let (path, mut manifest, expected, confirmed, cancel, sync) = {
        let doc = doc.lock().map_err(err)?;
        if doc.lazy.is_some() {
            return Ok(true);
        }
        let Some(session) = doc.cache.as_ref().filter(|session| session.reusable) else {
            return Ok(true);
        };
        let mut sync = Vec::new();
        let manifest = Manifest {
            cursor: None,
            format: FORMAT,
            generation: session.generation.clone(),
            stamp: Stamp {
                size: doc.size,
                modified: doc.modified,
            },
            hash: [0; 32],
            files: IndexFiles::collect(&doc, &mut sync)?,
            counts: [doc.records, doc.bad, doc.comments],
            jsonl: doc.jsonl.is_some(),
            long: doc
                .jsonl
                .as_ref()
                .and_then(|lines| lines.long.as_ref())
                .map(|long| IndexFiles::collect(long, &mut sync))
                .transpose()?,
        };
        (
            doc.source_path.clone(),
            manifest,
            session.expected,
            session.confirmed,
            session.cancel.clone(),
            sync,
        )
    };
    let hash = if confirmed {
        Ok(expected.unwrap())
    } else {
        hash_file(&path, &manifest.stamp, &cancel)
    };
    if cancel.load(Ordering::Acquire) {
        return Ok(true);
    }
    let valid = expected.is_none() || hash.as_ref().is_ok_and(|hash| Some(*hash) == expected);
    if !valid {
        let mut doc = doc.lock().map_err(err)?;
        if cancel.load(Ordering::Acquire) {
            return Ok(true);
        }
        if let Some(session) = doc.cache.as_ref() {
            session.entry.discard(&manifest.generation);
        }
        doc.invalidated = true;
        return Ok(false);
    }

    // An already published, unchanged index requires no additional cache writes.
    if expected.is_some() && !confirmed {
        return Ok(true);
    }
    manifest.hash = hash?;
    if expected.is_none() {
        for file in sync {
            if cancel.load(Ordering::Acquire) {
                return Ok(true);
            }
            file.sync_all().map_err(err)?;
        }
    }
    let doc = doc.lock().map_err(err)?;
    if cancel.load(Ordering::Acquire) {
        return Ok(true);
    }
    doc.check()?;
    if Stamp::file(&File::open(&path).map_err(err)?)? != manifest.stamp {
        return Err(NativeError::localized(
            "The file has changed",
            "文件已发生变化",
        ));
    }
    let session = doc
        .cache
        .as_ref()
        .ok_or_else(|| NativeError::localized("The index is closed", "索引已关闭"))?;
    let _guard = MANIFEST_LOCK.lock().map_err(err)?;
    if confirmed && !session.retained() {
        return Ok(true);
    }
    publish_manifest(session, &manifest).map(|()| true)
}

fn publish_manifest(session: &Session, manifest: &Manifest) -> Result<()> {
    let temporary = session.entry.0.join(format!("{}.tmp", session.generation));
    let publish = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(err)?;
        file.write_all(&serde_json::to_vec(&manifest).map_err(err)?)
            .map_err(err)?;
        file.sync_all().map_err(err)?;
        drop(file);
        fs::rename(&temporary, session.entry.manifest()).map_err(err)?;
        Ok(())
    })();
    let _ = fs::remove_file(temporary);
    publish
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::AtomicUsize;

    struct Fixture {
        dir: PathBuf,
        path: PathBuf,
    }

    impl Fixture {
        fn new(extension: &str, contents: &str) -> Self {
            static SERIAL: AtomicUsize = AtomicUsize::new(0);
            let dir = std::env::temp_dir().join(format!(
                "atlas-cache-test-{}-{}",
                std::process::id(),
                SERIAL.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&dir).unwrap();
            let path = dir.join("source").with_extension(extension);
            fs::write(&path, contents).unwrap();
            Self { dir, path }
        }

        fn open(&self, generation: &str, reuse: bool) -> (Indexed, usize) {
            let scanned = std::cell::Cell::new(0);
            let (doc, _) = open(
                self.path.to_str().unwrap(),
                &self.dir,
                &format!("123-456-{generation}"),
                &AtomicBool::new(false),
                &|bytes| {
                    if bytes.is_some() {
                        scanned.set(scanned.get() + 1);
                    }
                },
                Options {
                    wrap: true,
                    strict: false,
                    reuse,
                    verify_first: false,
                },
            )
            .unwrap();
            (doc, scanned.get())
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn nested_lazy_array_pauses_inside_an_object_and_resumes() {
        let rows = (0..205)
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let f = Fixture::new(
            "json",
            &format!(r#"{{"meta":1,"body":{{"data":[{rows}],"ok":true}},"tail":3}}"#),
        );
        let cancel = AtomicBool::new(false);
        let open = |name: &str| {
            open_lazy(
                f.path.to_str().unwrap(),
                &f.dir,
                &format!("123-456-{name}"),
                100,
                false,
                true,
                &cancel,
            )
            .unwrap()
        };
        let (mut doc, info) = open("one");
        assert_eq!(
            info["lazy"]["pending"],
            json!({"path":["body","data"],"count":100})
        );
        assert!(doc.text(&[json!("body")], true).is_err());
        drop(doc);
        let (mut doc, _) = open("two");
        let info = doc.extend_lazy(100, false, &cancel).unwrap();
        assert_eq!(info["lazy"]["pending"]["count"], 200);
        let path = [json!("body"), json!("data"), json!(199)];
        assert_eq!(doc.text(&path, true).unwrap(), "199");
        doc.extend_lazy(100, false, &cancel).unwrap();
        assert_eq!(doc.text(&path, true).unwrap(), "199");
        assert_eq!(
            doc.text(&[json!("body"), json!("ok")], true).unwrap(),
            "true"
        );
        let info = doc.extend_lazy(100, false, &cancel).unwrap();
        assert_eq!(info["lazy"]["complete"], true);
        assert_eq!(doc.text(&[json!("tail")], true).unwrap(), "3");
    }
    #[test]
    fn lazy_progress_reopens_extends_and_invalidates() {
        let f = Fixture::new("json", "[1,2,3,4]");
        let open = |name: &str| {
            open_lazy(
                f.path.to_str().unwrap(),
                &f.dir,
                &format!("123-456-{name}"),
                1,
                false,
                true,
                &AtomicBool::new(false),
            )
            .unwrap()
            .0
        };
        let mut doc = open("first");
        doc.extend_lazy(2, false, &AtomicBool::new(false)).unwrap();
        drop(doc);
        let mut doc = open("second");
        assert_eq!(doc.records, 3);
        doc.extend_lazy(1, false, &AtomicBool::new(false)).unwrap();
        assert_eq!(doc.text(&[json!(3)], true).unwrap(), "4");
        drop(doc);
        fs::write(&f.path, "[9,8,7,6]").unwrap();
        let mut doc = open("third");
        assert_eq!(doc.records, 1);
        assert_eq!(doc.text(&[json!(0)], true).unwrap(), "9");
    }
    #[test]
    fn moved_generation_reopens_without_reindexing() {
        use crate::cache_directory;
        let fixture = Fixture::new("json", r#"[{"value":42}]"#);
        let (doc, _) = fixture.open("123-456-original", true);
        let old = doc.index_path.clone();
        assert!(verify(&Mutex::new(doc)).unwrap());
        let destination = Fixture::new("json", "[]");
        let config = destination
            .dir
            .join("settings")
            .join("index-directory.json");
        let (target, remaining) =
            cache_directory::migrate(&fixture.dir, &destination.dir.to_string_lossy(), &config)
                .unwrap();
        assert_eq!(remaining, 0);
        assert!(!old.exists());
        assert!(fixture.path.exists());
        let (mut reopened, _) = open(
            fixture.path.to_str().unwrap(),
            &cache_directory::location(&config, &fixture.dir).unwrap(),
            "123-457-reopened",
            &AtomicBool::new(false),
            &|bytes| assert!(bytes.is_none(), "the migrated index should be reused"),
            Options {
                wrap: true,
                strict: false,
                reuse: true,
                verify_first: true,
            },
        )
        .unwrap();
        assert!(reopened.index_path.starts_with(target));
        assert_eq!(
            reopened.text(&[json!(0), json!("value")], true).unwrap(),
            "42"
        );
    }

    #[test]
    fn published_wide_json_and_long_jsonl_indexes_reopen_without_scanning() {
        let fields = (0..200)
            .map(|i| format!(r#""key{i}":{i}"#))
            .collect::<Vec<_>>()
            .join(",");
        let ordinary = format!("{{{fields}}}");
        let long = format!(
            "{{{fields},\"large\":\"{}\"}}\n{{\"last\":true}}\n",
            "a".repeat(1024 * 1024)
        );
        for (extension, text, prefix) in [
            ("json", ordinary.as_str(), vec![]),
            ("jsonl", long.as_str(), vec![json!(0)]),
        ] {
            let fixture = Fixture::new(extension, text);
            let (doc, scanned) = fixture.open("first", true);
            assert!(scanned > 0);
            let saved = doc.index_path.clone();
            assert!(verify(&Mutex::new(doc)).unwrap());
            assert!(saved.is_file());
            let (mut reopened, scanned) = fixture.open("second", true);
            assert_eq!(scanned, 0);
            assert_eq!(reopened.index_path, saved);
            let page = reopened
                .page(&prefix, 0, Some(&json!("key199")), 10, false, true)
                .unwrap();
            assert!(page["items"]
                .as_array()
                .unwrap()
                .iter()
                .any(|row| row["value"] == 199));
            assert!(reopened.search_copy().is_ok());
            cancel(&reopened, true);
            drop(reopened);
            assert!(!saved.exists());
        }
    }

    #[test]
    fn hash_validation_handles_timestamp_only_changes_and_same_stamp_content_changes() {
        let fixture = Fixture::new("json", "[1]");
        let (doc, _) = fixture.open("first", true);
        let saved = doc.index_path.clone();
        let modified = doc.modified.unwrap();
        assert!(verify(&Mutex::new(doc)).unwrap());

        let file = OpenOptions::new().write(true).open(&fixture.path).unwrap();
        let new_time = modified + std::time::Duration::from_secs(5);
        file.set_modified(new_time).unwrap();
        drop(file);
        let (doc, scanned) = fixture.open("timestamp-only", true);
        assert_eq!(scanned, 0);
        assert!(verify(&Mutex::new(doc)).unwrap());
        let mut file = OpenOptions::new()
            .write(true)
            .truncate(true)
            .open(&fixture.path)
            .unwrap();
        file.write_all(b"[2]").unwrap();
        file.set_modified(new_time).unwrap();
        drop(file);
        let (doc, scanned) = fixture.open("provisional", true);
        assert_eq!(scanned, 0);
        let doc = Mutex::new(doc);
        assert!(!verify(&doc).unwrap());
        assert!(doc.lock().unwrap().check().is_err());
        drop(doc);
        assert!(!saved.exists());
        let (doc, scanned) = fixture.open("changed", true);
        assert!(scanned > 0);
        assert!(verify(&Mutex::new(doc)).unwrap());

        fs::write(&fixture.path, "[200]").unwrap();
        let (doc, scanned) = fixture.open("different-size", true);
        assert!(scanned > 0);
        assert!(verify(&Mutex::new(doc)).unwrap());
        let (doc, scanned) = fixture.open("always", false);
        assert!(scanned > 0);
        assert!(!doc.cache.as_ref().unwrap().reusable);
    }

    #[test]
    fn verify_first_withholds_cached_offsets_until_the_hash_matches() {
        let fixture = Fixture::new("json", "[1]");
        let (doc, _) = fixture.open("original", true);
        let saved = doc.index_path.clone();
        let modified = doc.modified.unwrap();
        assert!(verify(&Mutex::new(doc)).unwrap());

        let reopen = |generation| {
            let checked = std::cell::Cell::new(false);
            let (doc, info) = open(
                fixture.path.to_str().unwrap(),
                &fixture.dir,
                generation,
                &AtomicBool::new(false),
                &|bytes| {
                    if bytes.is_none() {
                        checked.set(true);
                    }
                },
                Options {
                    wrap: true,
                    strict: false,
                    reuse: true,
                    verify_first: true,
                },
            )
            .unwrap();
            assert!(checked.get());
            assert_ne!(info["verificationPending"], json!(true));
            doc
        };
        assert_eq!(reopen("matching").index_path, saved);

        fs::write(&fixture.path, "[2]").unwrap();
        OpenOptions::new()
            .write(true)
            .open(&fixture.path)
            .unwrap()
            .set_modified(modified)
            .unwrap();
        assert_ne!(reopen("changed").index_path, saved);
    }

    #[test]
    fn startup_cleanup_preserves_published_and_locked_indexes() {
        let fixture = Fixture::new("json", "[1,2,3]");
        let (mut building, _) = fixture.open("orphan-reusable", true);
        let building_path = building.index_path.clone();
        let (published, _) = fixture.open("published", true);
        let published_path = published.index_path.clone();
        assert!(verify(&Mutex::new(published)).unwrap());
        let (locked, _) = fixture.open("locked-scratch", false);
        let (mut orphan, _) = fixture.open("orphan-scratch", false);
        let orphan_path = orphan.index_path.clone();
        orphan.cache.take();
        orphan.owned = false;
        drop(orphan);
        building.cache.take();
        building.owned = false;
        drop(building);
        let unrelated = fixture.dir.join("notes.idx");
        fs::write(&unrelated, b"keep").unwrap();
        fs::write(unrelated.with_extension("lease"), b"keep").unwrap();

        clean_interrupted(&fixture.dir);
        assert!(published_path.exists());
        assert!(locked.index_path.exists());
        assert!(unrelated.exists());
        assert!(!orphan_path.exists());
        assert!(!building_path.exists());
    }

    #[test]
    fn incomplete_and_damaged_generations_are_rebuilt() {
        let fixture = Fixture::new("json", "[1,2,3]");
        let (mut doc, _) = fixture.open("interrupted", true);
        // Leave the index on disk with no published hash, as with forced exit.
        let abandoned = doc.index_path.clone();
        doc.cache.take();
        doc.owned = false;
        drop(doc);
        let (doc, scanned) = fixture.open("replacement", true);
        assert!(scanned > 0);
        assert!(!abandoned.exists());
        let saved = doc.index_path.clone();
        assert!(verify(&Mutex::new(doc)).unwrap());
        File::create(saved).unwrap();
        let (_, scanned) = fixture.open("damaged", true);
        assert!(scanned > 0);
    }
}
