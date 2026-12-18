use crate::{documents, native_error::NativeError};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, NativeError>;
pub(crate) const CUSTOM_DIRECTORY_NAME: &str = "JSON Atlas Indexes";
pub(crate) const CONFIG_NAME: &str = "index-directory.json";
fn error(error: impl std::fmt::Display) -> NativeError {
    NativeError::from_display(error)
}

pub(crate) fn location(config: &Path, default: &Path) -> Result<PathBuf> {
    match fs::read(config) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(error),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(default.to_owned()),
        Err(e) => Err(error(e)),
    }
}

pub(crate) fn source_key(canonical: &Path) -> String {
    format!(
        "{:x}",
        Sha256::digest(canonical.as_os_str().as_encoded_bytes())
    )
}

pub(crate) fn lazy_key(canonical: &Path) -> String {
    format!(
        "{:x}",
        Sha256::new()
            .chain_update(b"lazy-v1\0")
            .chain_update(canonical.as_os_str().as_encoded_bytes())
            .finalize()
    )
}

pub(crate) fn managed_file(name: &str, retained: bool) -> bool {
    if retained && name == "current.json" {
        return true;
    }
    let Some((generation, suffix)) = name.split_once('.') else {
        return false;
    };
    let mut parts = generation.split('-');
    let native = parts.next().is_some_and(|part| part.parse::<u32>().is_ok())
        && parts
            .next()
            .is_some_and(|part| part.parse::<u128>().is_ok())
        && parts.next().is_some_and(|part| !part.is_empty());
    native
        && generation.len() < 160
        && generation
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        && (suffix == "lease"
            || suffix == "tmp"
            || ["idx", "nodes"].into_iter().any(|base| {
                suffix == base
                    || suffix.strip_prefix(base).is_some_and(|part| {
                        [
                            ".children",
                            ".branches",
                            ".keys",
                            ".keysort-a",
                            ".keysort-b",
                        ]
                        .contains(&part)
                    })
            }))
}

fn entries(path: &Path) -> Result<Vec<fs::DirEntry>> {
    match fs::read_dir(path) {
        Ok(entries) => entries.collect::<io::Result<Vec<_>>>().map_err(error),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(error(e)),
    }
}

pub(crate) fn is_redirected(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Includes junctions and mount points as well as symbolic links.
        metadata.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        metadata.is_symlink()
    }
}

fn plain_entry(entry: &fs::DirEntry) -> Result<Option<fs::Metadata>> {
    let metadata = entry.metadata().map_err(error)?;
    Ok((!is_redirected(&metadata)).then_some(metadata))
}

fn index_files(root: &Path) -> Result<Vec<PathBuf>> {
    if fs::symlink_metadata(root).is_ok_and(|meta| is_redirected(&meta)) {
        return Err(NativeError::localized(
            "The cache directory is a symbolic link",
            "缓存目录是符号链接",
        ));
    }
    let mut files = Vec::new();
    for entry in entries(root)? {
        let Some(metadata) = plain_entry(&entry)? else {
            continue;
        };
        if metadata.is_file() && managed_file(&entry.file_name().to_string_lossy(), false) {
            files.push(entry.path());
        } else if metadata.is_dir() && entry.file_name() == "reopen-v1" {
            for source in entries(&entry.path())? {
                let key = source.file_name();
                let key = key.to_string_lossy();
                if key.len() != 64
                    || !key.bytes().all(|byte| byte.is_ascii_hexdigit())
                    || !plain_entry(&source)?.is_some_and(|metadata| metadata.is_dir())
                {
                    continue;
                }
                for file in entries(&source.path())? {
                    if plain_entry(&file)?.is_some_and(|metadata| metadata.is_file())
                        && managed_file(&file.file_name().to_string_lossy(), true)
                    {
                        files.push(file.path());
                    }
                }
            }
        }
    }
    Ok(files)
}

fn lock_leases(files: &[PathBuf]) -> Result<Vec<File>> {
    files
        .iter()
        .filter(|path| path.extension().is_some_and(|ext| ext == "lease"))
        .map(|path| {
            let file = OpenOptions::new()
                .read(true)
                .write(true)
                .open(path)
                .map_err(error)?;
            file.try_lock().map_err(|_| {
                NativeError::localized(
                    "An index in this cache is in use",
                    "此缓存中仍有索引正在使用",
                )
            })?;
            Ok(file)
        })
        .collect()
}

fn remove_files(root: &Path, files: &[PathBuf]) -> usize {
    let mut failed = 0;
    let mut dirs = HashSet::new();
    for path in files {
        if let Err(e) = fs::remove_file(path) {
            failed += usize::from(e.kind() != io::ErrorKind::NotFound);
        }
        if let Some(parent) = path.parent().filter(|parent| *parent != root) {
            dirs.insert(parent);
        }
    }
    for dir in dirs {
        let _ = fs::remove_dir(dir);
    }
    let _ = fs::remove_dir(root.join("reopen-v1"));
    failed
}

fn listed_keys(listed: &[String]) -> Result<HashSet<String>> {
    listed
        .iter()
        .map(|path| {
            documents::validate_local_path(path)?;
            let path = Path::new(path);
            let canonical = match fs::canonicalize(path) {
                Ok(canonical) => canonical,
                Err(e) if e.kind() == io::ErrorKind::NotFound => {
                    // A missing file may still have a tab. Canonicalize the closest
                    // existing parent and preserve the suffix from the tab path.
                    path.ancestors()
                        .skip(1)
                        .find_map(|ancestor| {
                            let parent = fs::canonicalize(ancestor).ok()?;
                            Some(parent.join(path.strip_prefix(ancestor).ok()?))
                        })
                        .ok_or_else(|| error(e))?
                }
                Err(e) => return Err(error(e)),
            };
            Ok([source_key(&canonical), lazy_key(&canonical)])
        })
        .collect::<Result<Vec<_>>>()
        .map(|pairs| pairs.into_iter().flatten().collect())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CleanupPolicy {
    idle_days: u32,
    budget_mib: u32,
}

pub(crate) fn prune(root: &Path, listed: &[String], policy: CleanupPolicy) -> Result<usize> {
    if policy.idle_days == 0 && policy.budget_mib == 0 {
        return Ok(0);
    }
    let keys = listed_keys(listed)?;
    let budget = u64::from(policy.budget_mib) * 1024 * 1024;
    let idle_seconds = u64::from(policy.idle_days) * 86400;
    let now = SystemTime::now();
    let mut total = 0u64;
    let mut groups = HashMap::new();
    for path in index_files(root)? {
        let dir = path.parent().expect("cache file has a parent");
        let meta = fs::metadata(&path).map_err(error)?;
        total = total.saturating_add(meta.len());
        if dir != root && !keys.contains(dir.file_name().unwrap().to_string_lossy().as_ref()) {
            let (last_used, bytes, files) = groups
                .entry(dir.to_owned())
                .or_insert_with(|| (UNIX_EPOCH, 0u64, Vec::new()));
            *bytes = bytes.saturating_add(meta.len());
            *last_used = (*last_used).max(meta.modified().map_err(error)?);
            files.push(path);
        }
    }
    let mut candidates: Vec<_> = groups.into_values().collect();
    candidates.sort_by_key(|entry| entry.0);
    let mut removed = 0;
    for (last_used, bytes, files) in candidates {
        let expired = idle_seconds > 0
            && now.duration_since(last_used).unwrap_or_default().as_secs() >= idle_seconds;
        if !expired && (budget == 0 || total <= budget) {
            break;
        }
        // Another instance may be reading, building, or verifying this source.
        let Ok(leases) = lock_leases(&files) else {
            continue;
        };
        if leases.is_empty()
            || leases.iter().any(|lease| {
                lease
                    .metadata()
                    .and_then(|meta| meta.modified())
                    .map_or(true, |time| time > last_used)
            })
        {
            continue;
        }
        if remove_files(root, &files) != 0 {
            return Err(NativeError::localized(
                "Index cleanup was incomplete",
                "部分索引未能清理",
            ));
        }
        total = total.saturating_sub(bytes);
        removed += files.len();
    }
    Ok(removed)
}

pub(crate) fn clean(root: &Path, listed: &[String], active_indexes: &[PathBuf]) -> Result<usize> {
    let keys = listed_keys(listed)?;
    let active: HashSet<_> = active_indexes
        .iter()
        .filter_map(|path| path.file_stem())
        .collect();
    let files: Vec<_> = index_files(root)?
        .into_iter()
        .filter(|path| {
            let relative = path
                .strip_prefix(root)
                .expect("enumerated below the cache root");
            let mut parts = relative.iter();
            let Some(first) = parts.next() else {
                return false;
            };
            if first == "reopen-v1" {
                return parts
                    .next()
                    .is_some_and(|key| !keys.contains(key.to_string_lossy().as_ref()));
            }
            let name = first.to_string_lossy();
            name.split_once('.')
                .is_some_and(|(generation, _)| !active.contains(std::ffi::OsStr::new(generation)))
        })
        .collect();
    let _leases = lock_leases(&files)?;
    let failed = remove_files(root, &files);
    if failed != 0 {
        return Err(NativeError::localized(
            format!("Could not remove {failed} cache files"),
            format!("有 {failed} 个缓存文件未能删除"),
        ));
    }
    Ok(files.len())
}

pub(crate) fn migrate(root: &Path, parent: &str, config: &Path) -> Result<(PathBuf, usize)> {
    documents::validate_local_path(parent)?;
    let parent = fs::canonicalize(parent).map_err(error)?;
    documents::validate_local_path(&parent.to_string_lossy())?;
    let target = parent.join(CUSTOM_DIRECTORY_NAME);
    let old = fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    if target.starts_with(&old) || old.starts_with(&target) {
        return Err(NativeError::localized(
            "Choose a folder outside the current cache",
            "请选择当前缓存目录之外的文件夹",
        ));
    }
    let files = index_files(root)?;
    let _leases = lock_leases(&files)?;
    fs::create_dir(&target).map_err(error)?;
    let mut copied = Vec::new();
    let mut created_parents = HashSet::new();
    let result = (|| {
        for source in &files {
            let relative = source.strip_prefix(root).map_err(error)?;
            let destination = target.join(relative);
            let parent = destination.parent().expect("destination has a parent");
            if parent != target {
                created_parents.insert(parent.to_owned());
            }
            fs::create_dir_all(parent).map_err(error)?;
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&destination)
                .map_err(error)?;
            copied.push(destination);
            // Leases are empty lock files. Recreate them without reading through an exclusive lock.
            if !source.extension().is_some_and(|ext| ext == "lease") {
                let mut input = File::open(source).map_err(error)?;
                let expected = input.metadata().map_err(error)?.len();
                let count = io::copy(&mut input, &mut output).map_err(error)?;
                if count != expected || input.metadata().map_err(error)?.len() != expected {
                    return Err(NativeError::localized(
                        "An index changed during migration",
                        "迁移期间有索引发生变化",
                    ));
                }
            }
            output
                .set_modified(
                    fs::metadata(source)
                        .map_err(error)?
                        .modified()
                        .map_err(error)?,
                )
                .map_err(error)?;
            output.sync_all().map_err(error)?;
        }
        let after: HashSet<_> = index_files(root)?.into_iter().collect();
        if after != files.iter().cloned().collect() {
            return Err(NativeError::localized(
                "The cache changed during migration",
                "迁移过程中缓存目录发生变化",
            ));
        }
        persist(config, &target)
    })();
    if let Err(e) = result {
        remove_files(&target, &copied);
        for parent in created_parents {
            let _ = fs::remove_dir(parent);
        }
        let _ = fs::remove_dir(target.join("reopen-v1"));
        let _ = fs::remove_dir(&target);
        return Err(e);
    }
    let failed = remove_files(root, &files);
    let _ = fs::remove_dir(root);
    Ok((target, failed))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base =
            std::env::temp_dir().join(format!("atlas-maintenance-{}-{stamp}", std::process::id()));
        fs::create_dir(&base).unwrap();
        base
    }

    fn generation(root: &Path, source: &Path) -> PathBuf {
        let canonical = fs::canonicalize(source).unwrap();
        let dir = root.join("reopen-v1").join(source_key(&canonical));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("current.json"), "manifest").unwrap();
        fs::write(dir.join("123-456-fixture.idx"), "index").unwrap();
        fs::write(dir.join("123-456-fixture.lease"), []).unwrap();
        dir
    }

    #[test]
    fn automatic_cleanup_respects_age_budget_and_leases() {
        let base = fixture();
        let root = base.join("indexes");
        let make = |name: &str, days: u64| {
            let source = base.join(name);
            fs::write(&source, "[]").unwrap();
            let dir = generation(&root, &source);
            let time = SystemTime::now() - std::time::Duration::from_secs(days * 86400);
            for entry in fs::read_dir(&dir).unwrap() {
                let path = entry.unwrap().path();
                let file = File::options().write(true).open(&path).unwrap();
                if path.extension().unwrap() == "idx" {
                    file.set_len(300_000).unwrap();
                }
                file.set_modified(time).unwrap();
            }
            dir
        };
        let listed = make("listed.json", 60);
        let busy = make("busy.json", 45);
        let lease = File::open(busy.join("123-456-fixture.lease")).unwrap();
        lease.lock_shared().unwrap();
        let old = make("old.json", 31);
        let older = make("older.json", 15);
        let recent = make("recent.json", 1);
        let paths = [base.join("listed.json").to_string_lossy().into_owned()];
        let run = |idle_days, budget_mib| {
            prune(
                &root,
                &paths,
                CleanupPolicy {
                    idle_days,
                    budget_mib,
                },
            )
            .unwrap()
        };
        assert_eq!(run(0, 0), 0);
        assert_eq!(run(30, 0), 3);
        assert!(!old.exists());
        assert!(older.exists());
        assert_eq!(run(0, 1), 3);
        assert!(!older.exists());
        assert!(recent.exists() && listed.exists() && busy.exists());
        assert!(base.join("old.json").exists());
        drop(lease);
        assert_eq!(run(30, 1), 3);
        assert!(!busy.exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn cleanup_preserves_listed_and_open_indexes_and_unrelated_data() {
        let base = fixture();
        let root = base.join("indexes");
        let listed = base.join("listed.json");
        let unlisted = base.join("unlisted.json");
        fs::write(&listed, "[]").unwrap();
        fs::write(&unlisted, "[]").unwrap();
        let retained = generation(&root, &listed);
        let removed = generation(&root, &unlisted);
        let reading = root.join("123-456-open.idx");
        fs::write(&reading, "transient").unwrap();
        fs::write(root.join("other.txt"), "keep").unwrap();
        fs::remove_file(&listed).unwrap(); // A missing source can still have a tab.
        assert_eq!(
            clean(
                &root,
                &[listed.to_string_lossy().into_owned()],
                &[reading.clone()]
            )
            .unwrap(),
            3
        );
        assert!(!removed.exists());
        assert!(retained.join("current.json").exists());
        assert!(reading.exists());
        assert!(root.join("other.txt").exists());
        assert!(unlisted.exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn migration_commits_only_after_copy_and_rolls_back_on_config_failure() {
        let base = fixture();
        let root = base.join("indexes");
        let listed = base.join("listed.json");
        fs::write(&listed, "[]").unwrap();
        let old = generation(&root, &listed);
        fs::write(root.join("other.txt"), "keep").unwrap();
        let parent = base.join("destination");
        fs::create_dir(&parent).unwrap();
        let config = base.join("configuration").join("index-directory.json");
        fs::write(config.parent().unwrap(), "blocks the settings directory").unwrap();
        assert!(migrate(&root, &parent.to_string_lossy(), &config).is_err());
        assert!(old.join("123-456-fixture.idx").exists());
        assert!(!parent.join("JSON Atlas Indexes").exists());

        fs::remove_file(config.parent().unwrap()).unwrap();
        let (target, failed) = migrate(&root, &parent.to_string_lossy(), &config).unwrap();
        assert_eq!(failed, 0);
        assert_eq!(location(&config, &root).unwrap(), target);
        let new = target.join(old.strip_prefix(&root).unwrap());
        assert_eq!(fs::read(new.join("123-456-fixture.idx")).unwrap(), b"index");
        assert!(new.join("123-456-fixture.lease").exists());
        assert!(!old.exists());
        assert!(root.join("other.txt").exists());

        let second = base.join("second");
        fs::create_dir(&second).unwrap();
        let (second_target, _) = migrate(&target, &second.to_string_lossy(), &config).unwrap();
        assert_eq!(location(&config, &root).unwrap(), second_target);
        assert!(!target.exists());
        fs::remove_dir_all(base).unwrap();
    }
}

fn persist(config: &Path, target: &Path) -> Result<()> {
    fs::create_dir_all(config.parent().expect("configuration has a parent")).map_err(error)?;
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(error)?
        .as_nanos();
    let temporary = config.with_extension(format!("{}-{timestamp}.tmp", std::process::id()));
    let result = (|| {
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(error)?;
        output
            .write_all(&serde_json::to_vec(target).map_err(error)?)
            .map_err(error)?;
        output.sync_all().map_err(error)?;
        drop(output);
        fs::rename(&temporary, config).map_err(error)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}
