//! A bounded-memory JSON scanner. The preorder index lives on disk; only the
//! parser stack, fixed-size I/O buffers and one page of previews stay in memory.
use crate::{
    documents::{check_document_prefix, DOCUMENT_PREFIX_BYTES},
    native_error::NativeError,
};
use serde_json::{json, Value};
use std::{
    collections::{hash_map::RandomState, HashMap},
    fs::{File, OpenOptions},
    hash::BuildHasher,
    io::{BufRead, BufReader, BufWriter, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::SystemTime,
};

// 8192 compact records or 4096 wide records: both fit without division per node.
const INDEX_BLOCK: usize = 192 * 1024;
const PREVIEW: u64 = 8192;
#[path = "lazy_index.rs"]
mod lazy;
const TEXT_LIMIT: u64 = 8 * 1024 * 1024;
#[cfg(test)]
#[path = "indexed_bench.rs"]
mod benchmarks;
#[path = "index_cache.rs"]
pub(super) mod cache;
#[path = "jsonl_index.rs"]
mod jsonl;
#[path = "key_index.rs"]
mod key_index;
#[path = "native_search.rs"]
pub(super) mod native_search;
#[path = "search_regex.rs"]
mod search_regex;
type Result<T> = std::result::Result<T, NativeError>;

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct KeyState(u64, u64);

impl KeyState {
    fn new() -> Self {
        let random = RandomState::new();
        Self(random.hash_one(0u8), random.hash_one(1u8))
    }
}

impl BuildHasher for KeyState {
    type Hasher = siphasher::sip::SipHasher13;

    fn build_hasher(&self) -> Self::Hasher {
        Self::Hasher::new_with_keys(self.0, self.1)
    }
}

#[derive(Clone, Copy)]
struct Branch {
    children: u64,
    keys: u64,
}

/// (document id, search id) → cancel flag, shared by search jobs and leases.
type CancelMap = Arc<Mutex<HashMap<(String, String), Arc<AtomicBool>>>>;

#[derive(Default)]
pub struct IndexState {
    pub jobs: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub sessions: Mutex<HashMap<String, Arc<Mutex<Indexed>>>>,
    searches: CancelMap,
}

pub struct SearchLease {
    jobs: CancelMap,
    key: (String, String),
    pub doc: Arc<Mutex<Indexed>>,
    pub cancel: Arc<AtomicBool>,
}
impl Drop for SearchLease {
    fn drop(&mut self) {
        self.cancel.store(true, Ordering::Relaxed);
        if let Ok(mut jobs) = self.jobs.lock() {
            jobs.remove(&self.key);
        }
    }
}
impl IndexState {
    pub(crate) fn open_index_paths(&self) -> Result<Vec<(PathBuf, PathBuf)>> {
        self.sessions
            .lock()
            .map_err(err)?
            .values()
            .map(|doc| {
                let doc = doc.lock().map_err(err)?;
                Ok((doc.source_path.clone(), doc.index_path.clone()))
            })
            .collect()
    }

    pub fn begin_search(&self, id: &str, query_id: &str) -> Result<SearchLease> {
        if query_id.is_empty()
            || query_id.len() > 100
            || !query_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        {
            return Err(NativeError::localized(
                "Invalid search ID",
                "无效的搜索标识",
            ));
        }
        let sessions = self.sessions.lock().map_err(err)?;
        let doc = sessions.get(id).cloned().ok_or_else(|| {
            NativeError::localized(
                "The index is closed. Reopen the file",
                "索引已关闭，请重新打开文件",
            )
        })?;
        let mut jobs = self.searches.lock().map_err(err)?;
        let key = (id.to_string(), query_id.to_string());
        if jobs.contains_key(&key) {
            return Err(NativeError::localized(
                "The search ID is already in use",
                "搜索标识已存在",
            ));
        }
        for ((owner, _), cancel) in jobs.iter() {
            if owner == id {
                cancel.store(true, Ordering::Relaxed);
            }
        }
        let cancel = Arc::new(AtomicBool::new(false));
        jobs.insert(key.clone(), cancel.clone());
        Ok(SearchLease {
            jobs: self.searches.clone(),
            key,
            doc,
            cancel,
        })
    }
    pub fn cancel_search(&self, id: &str, query_id: &str) -> Result<()> {
        if let Some(cancel) = self
            .searches
            .lock()
            .map_err(err)?
            .get(&(id.into(), query_id.into()))
        {
            cancel.store(true, Ordering::Relaxed);
        }
        Ok(())
    }
    pub fn close_session(&self, id: &str, forget: bool) -> Result<()> {
        // Same lock order as begin_search closes the registration/close race.
        let mut sessions = self.sessions.lock().map_err(err)?;
        for ((owner, _), cancel) in self.searches.lock().map_err(err)?.iter() {
            if owner == id {
                cancel.store(true, Ordering::Relaxed);
            }
        }
        if let Some(doc) = sessions.remove(id) {
            let doc = doc.lock().map_err(err)?;
            cache::cancel(&doc, forget);
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
struct Node {
    start: u64,
    end: u64,
    next: u64,
    count: u64,
    ks: u64,
    ke: u64,
    kind: u64,
    // Hydrated from the sparse branch directory, never stored in every node.
    children: u64,
}

/// One fixed-size block, shared by sequential writes and ancestor backpatches.
/// No drop-time writes: parse errors may discard the pending block safely.
struct NodeBuffer {
    width: usize,
    bytes: Vec<u8>,
    base: Option<u64>,
    valid: usize,
    dirty: bool,
}
impl NodeBuffer {
    fn new(width: usize) -> Self {
        assert!(matches!(width, 4 | 8));
        Self {
            width,
            bytes: Vec::new(),
            base: None,
            valid: 0,
            dirty: false,
        }
    }
    fn record(&self) -> u64 {
        (self.width * 6) as u64
    }
    fn flush(&mut self, file: &mut File) -> Result<()> {
        if self.dirty {
            file.seek(SeekFrom::Start(self.base.unwrap()))
                .map_err(err)?;
            file.write_all(&self.bytes[..self.valid]).map_err(err)?;
            self.dirty = false;
        }
        Ok(())
    }
    fn load(&mut self, file: &mut File, id: u64) -> Result<usize> {
        let pos = id
            .checked_mul(self.record())
            .ok_or_else(|| NativeError::localized("Index position overflow", "索引位置溢出"))?;
        let offset = (id & if self.width == 4 { 8191 } else { 4095 }) * self.record();
        let base = pos - offset;
        if self.base != Some(base) {
            self.flush(file)?;
            self.bytes.resize(INDEX_BLOCK, 0);
            self.bytes.fill(0);
            file.seek(SeekFrom::Start(base)).map_err(err)?;
            self.valid = 0;
            while self.valid < INDEX_BLOCK {
                let n = file.read(&mut self.bytes[self.valid..]).map_err(err)?;
                if n == 0 {
                    break;
                }
                self.valid += n;
            }
            self.base = Some(base);
        }
        Ok((pos - base) as usize)
    }
}
impl Node {
    fn write(self, file: &mut File, buffer: &mut NodeBuffer, id: u64) -> Result<()> {
        let offset = buffer.load(file, id)?;
        let record = buffer.record() as usize;
        let bytes = &mut buffer.bytes[offset..offset + record];
        let key_len = self
            .ke
            .checked_sub(self.ks)
            .filter(|n| *n <= 64 * 1024)
            .ok_or_else(|| NativeError::localized("Invalid field name index", "字段名索引无效"))?;
        if !(1..=6).contains(&self.kind) {
            return Err(NativeError::localized("Invalid node type", "节点类型无效"));
        }
        let words = [
            self.start,
            self.end
                .checked_sub(self.start)
                .ok_or_else(|| NativeError::localized("Invalid value range", "值范围无效"))?,
            self.next
                .checked_sub(id)
                .ok_or_else(|| NativeError::localized("Invalid subtree range", "子树范围无效"))?,
            self.count,
            self.start.checked_sub(self.ks).ok_or_else(|| {
                NativeError::localized("Invalid field name position", "字段名位置无效")
            })?,
            (key_len << 3) | self.kind,
        ];
        if buffer.width == 4 {
            for (chunk, n) in bytes.as_chunks_mut::<4>().0.iter_mut().zip(words) {
                write_word(chunk, n)?;
            }
        } else {
            for (chunk, n) in bytes.as_chunks_mut::<8>().0.iter_mut().zip(words) {
                write_word(chunk, n)?;
            }
        }
        buffer.valid = buffer.valid.max(offset + record);
        buffer.dirty = true;
        Ok(())
    }
    fn read(file: &mut File, buffer: &mut NodeBuffer, id: u64) -> Result<Self> {
        let offset = buffer.load(file, id)?;
        let record = buffer.record() as usize;
        if offset + record > buffer.valid {
            return Err(NativeError::localized(
                "The index file is incomplete",
                "索引文件不完整",
            ));
        }
        let bytes = &buffer.bytes[offset..offset + record];
        let mut v = [0; 6];
        if buffer.width == 4 {
            for (i, chunk) in bytes.as_chunks::<4>().0.iter().enumerate() {
                v[i] = read_word(chunk);
            }
        } else {
            for (i, chunk) in bytes.as_chunks::<8>().0.iter().enumerate() {
                v[i] = read_word(chunk);
            }
        }
        let ks = v[0].checked_sub(v[4]).ok_or_else(|| {
            NativeError::localized("Invalid field name position", "字段名位置无效")
        })?;
        let kind = v[5] & 7;
        if !(1..=6).contains(&kind) || v[5] >> 3 > 64 * 1024 {
            return Err(NativeError::localized("Invalid node index", "节点索引无效"));
        }
        Ok(Self {
            start: v[0],
            end: v[0]
                .checked_add(v[1])
                .ok_or_else(|| NativeError::localized("Value range overflow", "值范围溢出"))?,
            next: id
                .checked_add(v[2])
                .ok_or_else(|| NativeError::localized("Subtree range overflow", "子树范围溢出"))?,
            count: v[3],
            ks,
            ke: ks.checked_add(v[5] >> 3).ok_or_else(|| {
                NativeError::localized("Field name range overflow", "字段名范围溢出")
            })?,
            kind,
            children: 0,
        })
    }
}
const MAX_PAGE_ITEMS: u64 = 1000;

fn index_width(source_size: u64) -> usize {
    // A valid JSON has fewer nodes than bytes, including the one-past sentinel.
    if source_size < u32::MAX as u64 {
        4
    } else {
        8
    }
}
fn read_word(bytes: &[u8]) -> u64 {
    if bytes.len() == 4 {
        u32::from_le_bytes(bytes.try_into().unwrap()) as u64
    } else {
        u64::from_le_bytes(bytes.try_into().unwrap())
    }
}
fn write_word(bytes: &mut [u8], n: u64) -> Result<()> {
    if bytes.len() == 4 {
        bytes.copy_from_slice(
            &u32::try_from(n)
                .map_err(|_| {
                    NativeError::localized("32-bit index position overflow", "32 位索引位置溢出")
                })?
                .to_le_bytes(),
        );
    } else {
        bytes.copy_from_slice(&n.to_le_bytes());
    }
    Ok(())
}
fn sidecar(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(suffix);
    PathBuf::from(name)
}
fn err(e: impl std::fmt::Display) -> NativeError {
    NativeError::from_display(e)
}

pub fn stat(path: &str) -> Result<Value> {
    super::documents::validate_local_path(path)?;
    let path = std::fs::canonicalize(path).map_err(NativeError::file_io)?;
    super::documents::validate_local_path(&path.to_string_lossy())?;
    let meta = path.metadata().map_err(NativeError::file_io)?;
    if !meta.is_file() {
        return Err(NativeError::localized(
            "Choose a file instead of a directory",
            "请选择文件，不能打开目录",
        ));
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !["json", "jsonl", "ndjson", "jsonlines", "txt"].contains(&ext.as_str()) {
        return Err(NativeError::localized(
            "Only JSON, JSONL, NDJSON, JSONLines and TXT files are supported",
            "只支持 JSON / JSONL / NDJSON / JSONLines / TXT 文件",
        ));
    }
    Ok(
        json!({"path":super::documents::display_path(&path), "name":path.file_name().unwrap_or_default().to_string_lossy(), "size":meta.len()}),
    )
}

struct Scanner<'a> {
    input: BufReader<File>,
    index: &'a mut File,
    buffer: NodeBuffer,
    pos: u64,
    nodes: u64,
    cancel: &'a AtomicBool,
    progress: &'a dyn Fn(u64),
    next_progress: u64,
    line_mode: bool,
    io_failed: bool,
}
impl Scanner<'_> {
    fn peek(&mut self) -> Result<Option<u8>> {
        Ok(self
            .input
            .fill_buf()
            .map_err(|e| {
                self.io_failed = true;
                err(e)
            })?
            .first()
            .copied())
    }
    fn byte(&mut self) -> Result<u8> {
        let b = self
            .peek()?
            .ok_or_else(|| NativeError::localized("Unexpected end of file", "文件意外结束"))?;
        if self.line_mode && b == b'\n' {
            return Err(NativeError::localized(
                "A JSONL record cannot span multiple lines",
                "JSONL 记录不能跨行",
            ));
        }
        self.advance(1)?;
        Ok(b)
    }
    #[inline]
    fn advance(&mut self, count: usize) -> Result<()> {
        self.input.consume(count);
        self.pos += count as u64;
        if count > 1 && self.cancel.load(Ordering::Relaxed) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        if self.pos >= self.next_progress {
            if self.cancel.load(Ordering::Relaxed) {
                return Err(NativeError::localized("Cancelled", "已取消"));
            }
            (self.progress)(self.pos);
            self.next_progress = self.pos + 256 * 1024;
        }
        Ok(())
    }
    fn space(&mut self) -> Result<()> {
        while let Some(b) = self.peek()? {
            if !matches!(b, b' ' | b'\t' | b'\r' | b'\n') || (self.line_mode && b == b'\n') {
                break;
            }
            self.byte()?;
        }
        Ok(())
    }
    fn expect(&mut self, b: u8) -> Result<()> {
        if self.peek()? != Some(b) {
            return Err(NativeError::localized(
                format!("Byte {}: JSON syntax error", self.pos),
                format!("字节 {}：JSON 语法错误", self.pos),
            ));
        }
        self.byte()?;
        Ok(())
    }
    fn hex(&mut self) -> Result<u16> {
        let mut n = 0;
        for _ in 0..4 {
            let c = self.byte()?;
            n = n * 16
                + match c {
                    b'0'..=b'9' => (c - b'0') as u16,
                    b'a'..=b'f' => (c - b'a' + 10) as u16,
                    b'A'..=b'F' => (c - b'A' + 10) as u16,
                    _ => {
                        return Err(NativeError::localized(
                            "Invalid Unicode escape",
                            "无效的 Unicode 转义",
                        ))
                    }
                };
        }
        Ok(n)
    }
    /// Reads the byte after a backslash, rejecting a raw line break inside JSONL.
    fn escape(&mut self) -> Result<u8> {
        if self.line_mode && self.peek()? == Some(b'\n') {
            return Err(NativeError::localized(
                "Invalid string escape",
                "无效的字符串转义",
            ));
        }
        self.byte()
    }
    fn string(&mut self) -> Result<()> {
        self.expect(b'"')?;
        #[cfg(test)]
        if benchmarks::scalar_baseline() {
            return self.string_tail();
        }
        // Short ASCII keys can be validated and consumed in a single operation.
        // Escape-dense tails retain the scalar loop unchanged.
        let bytes = self.input.fill_buf().map_err(|e| {
            self.io_failed = true;
            err(e)
        })?;
        if let Some(end) = bytes[..bytes.len().min(32)]
            .iter()
            .position(|b| matches!(*b,b'"'|b'\\'|0..=31|128..=255))
        {
            match bytes[end] {
                b'"' => {
                    self.advance(end + 1)?;
                    return Ok(());
                }
                b'\\' => {
                    self.advance(end)?;
                    return self.string_tail();
                }
                0..=31 => {
                    return Err(NativeError::localized(
                        "The string contains an unescaped control character",
                        "字符串包含未转义控制字符",
                    ))
                }
                _ => {}
            }
        }
        loop {
            // Validate a buffered run without allocating or invoking byte() for
            // every character. Partial UTF-8 at a buffer edge uses the slow path.
            let count = {
                let bytes = self.input.fill_buf().map_err(|e| {
                    self.io_failed = true;
                    err(e)
                })?;
                let end = memchr::memchr2(b'"', b'\\', bytes).unwrap_or(bytes.len());
                let plain = &bytes[..end];
                if plain.iter().any(|b| *b < 32) {
                    return Err(NativeError::localized(
                        "The string contains an unescaped control character",
                        "字符串包含未转义控制字符",
                    ));
                }
                match std::str::from_utf8(plain) {
                    Ok(_) => plain.len(),
                    Err(e) if e.error_len().is_none() => e.valid_up_to(),
                    Err(_) => {
                        return Err(NativeError::localized(
                            "The file is not valid UTF-8",
                            "文件不是有效 UTF-8",
                        ))
                    }
                }
            };
            if count > 0 {
                self.advance(count)?;
                continue;
            }
            if self.peek()?.is_some_and(|b| b >= 128) {
                let b = self.byte()?;
                self.utf8(b)?;
            } else {
                return self.string_tail();
            }
        }
    }
    #[inline]
    fn utf8(&mut self, b: u8) -> Result<()> {
        let len = match b {
            0xC2..=0xDF => 2,
            0xE0..=0xEF => 3,
            0xF0..=0xF4 => 4,
            _ => {
                return Err(NativeError::localized(
                    "The file is not valid UTF-8",
                    "文件不是有效 UTF-8",
                ))
            }
        };
        let mut bytes = [0; 4];
        bytes[0] = b;
        for c in bytes.iter_mut().take(len).skip(1) {
            *c = self.byte()?;
        }
        std::str::from_utf8(&bytes[..len]).map_err(|_| {
            NativeError::localized("The file is not valid UTF-8", "文件不是有效 UTF-8")
        })?;
        Ok(())
    }
    fn string_tail(&mut self) -> Result<()> {
        loop {
            if self.line_mode && self.peek()? == Some(b'\n') {
                return Err(NativeError::localized(
                    "The string contains an unescaped newline",
                    "字符串包含未转义换行",
                ));
            }
            let b = self.byte()?;
            match b {
                b'"' => return Ok(()),
                0..=31 => {
                    return Err(NativeError::localized(
                        "The string contains an unescaped control character",
                        "字符串包含未转义控制字符",
                    ))
                }
                b'\\' => match self.escape()? {
                    b'"' | b'\\' | b'/' | b'b' | b'f' | b'n' | b'r' | b't' => {}
                    b'u' => {
                        let n = self.hex()?;
                        if (0xD800..=0xDBFF).contains(&n) {
                            self.expect(b'\\')?;
                            self.expect(b'u')?;
                            if !(0xDC00..=0xDFFF).contains(&self.hex()?) {
                                return Err(NativeError::localized(
                                    "Invalid Unicode surrogate pair",
                                    "无效的 Unicode 代理对",
                                ));
                            }
                        } else if (0xDC00..=0xDFFF).contains(&n) {
                            return Err(NativeError::localized(
                                "Invalid Unicode surrogate pair",
                                "无效的 Unicode 代理对",
                            ));
                        }
                    }
                    _ => {
                        return Err(NativeError::localized(
                            "Invalid string escape",
                            "无效的字符串转义",
                        ))
                    }
                },
                128..=255 => self.utf8(b)?,
                _ => {}
            }
        }
    }
    fn value(&mut self, depth: usize, ks: u64, ke: u64) -> Result<u64> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        if depth > 128 {
            return Err(NativeError::localized(
                "JSON nesting exceeds 128 levels",
                "JSON 嵌套超过 128 层",
            ));
        }
        self.space()?;
        let id = self.nodes;
        self.nodes += 1;
        let mut node = Node {
            start: self.pos,
            ks,
            ke,
            ..Default::default()
        };
        node.kind = match self
            .peek()?
            .ok_or_else(|| NativeError::localized("Missing JSON value", "缺少 JSON 值"))?
        {
            b'{' => 1,
            b'[' => 2,
            b'"' => 3,
            b't' | b'f' => 4,
            b'n' => 5,
            b'-' | b'0'..=b'9' => 6,
            _ => {
                return Err(NativeError::localized(
                    format!("Byte {}: invalid JSON value", self.pos),
                    format!("字节 {}：无效的 JSON 值", self.pos),
                ))
            }
        };
        match node.kind {
            1 | 2 => {
                self.byte()?;
                self.space()?;
                let end = if node.kind == 1 { b'}' } else { b']' };
                if self.peek()? != Some(end) {
                    loop {
                        let (ks, ke) = if node.kind == 1 {
                            self.space()?;
                            let start = self.pos;
                            self.string()?;
                            let stop = self.pos;
                            if stop - start > 64 * 1024 {
                                return Err(NativeError::localized(
                                    "Indexed mode supports field names up to 64 KiB",
                                    "索引模式暂不支持超过 64 KiB 的字段名",
                                ));
                            }
                            self.space()?;
                            self.expect(b':')?;
                            (start, stop)
                        } else {
                            (0, 0)
                        };
                        self.value(depth + 1, ks, ke)?;
                        node.count += 1;
                        self.space()?;
                        if self.peek()? == Some(end) {
                            break;
                        }
                        self.expect(b',')?;
                    }
                }
                self.expect(end)?;
            }
            3 => self.string()?,
            _ => {
                let mut token = Vec::new();
                while let Some(b) = self.peek()? {
                    if matches!(b, b' ' | b'\t' | b'\r' | b'\n' | b',' | b']' | b'}') {
                        break;
                    }
                    if token.len() >= 1024 {
                        return Err(NativeError::localized(
                            "A number exceeds 1,024 bytes",
                            "数字超过 1024 字节",
                        ));
                    }
                    token.push(self.byte()?);
                }
                serde_json::from_slice::<Value>(&token).map_err(err)?;
            }
        }
        node.end = self.pos;
        node.next = self.nodes;
        if let Err(error) = node.write(self.index, &mut self.buffer, id) {
            self.io_failed = true;
            return Err(error);
        }
        Ok(id)
    }
}

pub struct Indexed {
    lazy: Option<lazy::Cursor>,
    owned: bool,
    cache: Option<cache::Session>,
    invalidated: bool,
    source_path: PathBuf,
    jsonl: Option<Box<jsonl::LineIndex>>,
    source: File,
    index: Option<File>,
    node_buffer: NodeBuffer,
    children: Option<File>,
    children_path: PathBuf,
    branches: Option<File>,
    branches_path: PathBuf,
    branch_count: u64,
    branch_cache: HashMap<u64, Branch>,
    keys: Option<File>,
    keys_path: PathBuf,
    key_state: KeyState,
    width: usize,
    index_path: PathBuf,
    size: u64,
    modified: Option<SystemTime>,
    root: u64,
    records: u64,
    bad: u64,
    comments: u64,
    kind: String,
    syntax_failed: bool,
}
impl Drop for Indexed {
    fn drop(&mut self) {
        if self.cache.as_mut().is_some_and(cache::Session::keep_files) {
            if let Some(lines) = self.jsonl.as_mut() {
                lines.retain_index();
            }
            return;
        }
        if !self.owned {
            return;
        }
        if self.lazy.take().is_some() {
            let _ = std::fs::remove_file(self.index_path.with_extension("nodes"));
        }
        self.jsonl.take();
        self.index.take();
        if self.children.take().is_some() {
            let _ = std::fs::remove_file(&self.children_path);
        }
        if self.branches.take().is_some() {
            let _ = std::fs::remove_file(&self.branches_path);
        }
        if self.keys.take().is_some() {
            let _ = std::fs::remove_file(&self.keys_path);
        }
        let _ = std::fs::remove_file(&self.index_path);
    }
}
impl Indexed {
    fn check_source_prefix(source: &mut File) -> Result<()> {
        let mut prefix = Vec::with_capacity(DOCUMENT_PREFIX_BYTES);
        (&mut *source)
            .take(DOCUMENT_PREFIX_BYTES as u64)
            .read_to_end(&mut prefix)
            .map_err(err)?;
        source.rewind().map_err(err)?;
        check_document_prefix(&prefix)
    }

    pub fn open(
        path: &str,
        index_path: PathBuf,
        cancel: &AtomicBool,
        progress: &dyn Fn(u64),
    ) -> Result<Self> {
        let mut doc = Self::empty(path, index_path)?;
        Self::check_source_prefix(&mut doc.source)?;
        let ext = Path::new(path)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let jsonl = ["jsonl", "ndjson", "jsonlines"].contains(&ext.as_str());
        let first = doc.scan(jsonl, cancel, progress);
        if let Err(e) = first {
            if jsonl || cancel.load(Ordering::Relaxed) || !doc.syntax_failed {
                return Err(e);
            }
            doc.index.as_mut().unwrap().set_len(0).map_err(err)?;
            doc.scan(true, cancel, progress)
                .map_err(|fallback| format!("JSON：{e}；JSONL：{fallback}"))?;
        }
        doc.check()?;
        Ok(doc)
    }
    fn empty(path: &str, index_path: PathBuf) -> Result<Self> {
        let source = File::open(path).map_err(err)?;
        let index = OpenOptions::new()
            .read(true)
            .write(true)
            .create_new(true)
            .open(&index_path)
            .map_err(err)?;
        Self::from_files(path, index_path, source, index)
    }
    fn from_files(path: &str, index_path: PathBuf, source: File, index: File) -> Result<Self> {
        let meta = source.metadata().map_err(err)?;
        Ok(Self {
            owned: true,
            lazy: None,
            cache: None,
            invalidated: false,
            source_path: PathBuf::from(path),
            jsonl: None,
            source,
            index: Some(index),
            node_buffer: NodeBuffer::new(index_width(meta.len())),
            children: None,
            children_path: sidecar(&index_path, ".children"),
            branches: None,
            branches_path: sidecar(&index_path, ".branches"),
            branch_count: 0,
            branch_cache: HashMap::new(),
            keys: None,
            keys_path: sidecar(&index_path, ".keys"),
            key_state: KeyState::new(),
            width: index_width(meta.len()),
            index_path,
            size: meta.len(),
            modified: meta.modified().ok(),
            root: 0,
            records: 0,
            bad: 0,
            comments: 0,
            kind: "json".into(),
            syntax_failed: false,
        })
    }
    pub fn search_copy(&self) -> Result<Self> {
        if self.lazy.is_some() {
            return Err(NativeError::localized(
                "Search the current page only",
                "懒加载仅支持搜索当前页",
            ));
        }
        self.check()?;
        let open_optional = |file: &Option<File>, path: &Path| -> Result<Option<File>> {
            file.as_ref()
                .map(|_| File::open(path).map_err(err))
                .transpose()
        };
        let copy = Self {
            owned: false,
            lazy: None,
            cache: None,
            invalidated: false,
            source_path: self.source_path.clone(),
            source: File::open(&self.source_path).map_err(err)?,
            index: Some(File::open(&self.index_path).map_err(err)?),
            node_buffer: NodeBuffer::new(self.width),
            children: open_optional(&self.children, &self.children_path)?,
            children_path: self.children_path.clone(),
            branches: open_optional(&self.branches, &self.branches_path)?,
            branches_path: self.branches_path.clone(),
            keys: open_optional(&self.keys, &self.keys_path)?,
            keys_path: self.keys_path.clone(),
            key_state: self.key_state.clone(),
            branch_count: self.branch_count,
            branch_cache: HashMap::new(),
            width: self.width,
            index_path: self.index_path.clone(),
            size: self.size,
            modified: self.modified,
            root: self.root,
            records: self.records,
            bad: self.bad,
            comments: self.comments,
            kind: self.kind.clone(),
            syntax_failed: false,
            jsonl: self
                .jsonl
                .as_ref()
                .map(|lines| {
                    lines
                        .search_copy(&self.source_path, &self.index_path)
                        .map(Box::new)
                })
                .transpose()?,
        };
        copy.check()?;
        Ok(copy)
    }
    fn scan(&mut self, jsonl: bool, cancel: &AtomicBool, progress: &dyn Fn(u64)) -> Result<()> {
        if jsonl {
            let lines = jsonl::LineIndex::build(
                &self.source_path,
                self.index.as_ref().unwrap(),
                self.index_path.with_extension("nodes"),
                cancel,
                progress,
            )?;
            self.records = lines.records;
            self.bad = lines.bad;
            self.comments = lines.comments;
            self.kind = "jsonl".into();
            self.jsonl = Some(Box::new(lines));
            return Ok(());
        }
        let mut source = self.source.try_clone().map_err(err)?;
        source.rewind().map_err(err)?;
        let mut s = Scanner {
            input: BufReader::with_capacity(256 * 1024, source),
            index: self.index.as_mut().unwrap(),
            buffer: NodeBuffer::new(self.width),
            pos: 0,
            nodes: 0,
            cancel,
            progress,
            next_progress: 0,
            line_mode: jsonl,
            io_failed: false,
        };
        let parsed: Result<()> = (|| {
            if s.peek()? == Some(0xEF) {
                for b in [0xEF, 0xBB, 0xBF] {
                    s.expect(b)?;
                }
            }
            s.value(0, 0, 0)?;
            s.space()?;
            if s.peek()?.is_some() {
                return Err(NativeError::localized(
                    "Unexpected content after the root value",
                    "根节点后存在多余内容",
                ));
            }
            Ok(())
        })();
        // Only invalid JSON may fall back to JSONL. Disk failures are fatal.
        self.syntax_failed = parsed.is_err() && !s.io_failed;
        parsed?;
        progress(s.pos);
        s.buffer.flush(s.index)?;
        let nodes = s.nodes;
        self.build_children(0, nodes, cancel)?;
        self.kind = "json".into();
        Ok(())
    }
    pub fn check(&self) -> Result<()> {
        if self.invalidated {
            return Err(NativeError::localized(
                "The file changed. Rebuilding the index",
                "文件内容已变化，正在重新建立索引",
            ));
        }
        let m = self.source.metadata().map_err(err)?;
        if m.len() != self.size || m.modified().ok() != self.modified {
            return Err(NativeError::localized(
                "The file changed. Reopen it to rebuild the index",
                "文件已发生变化，请重新打开以建立索引",
            ));
        }
        Ok(())
    }
    fn node(&mut self, id: u64) -> Result<Node> {
        if let Some(cursor) = self.lazy.as_ref().filter(|_| id == 0) {
            return Ok(Node {
                kind: cursor.kind,
                count: self.records,
                end: cursor.pos,
                next: cursor.nodes,
                ..Default::default()
            });
        }
        let pending = self
            .lazy
            .as_ref()
            .map(|c| c.stack.as_slice())
            .unwrap_or_default();
        if let Some((_, node)) = pending.iter().find(|(open, _)| *open == id) {
            return Ok(*node);
        }
        let mut node = Node::read(self.index.as_mut().unwrap(), &mut self.node_buffer, id)?;
        if node.count > 100 && pending.first().is_none_or(|(first, _)| id < *first) {
            node.children = self.branch(id)?.children + 1;
        }
        Ok(node)
    }
    fn branch(&mut self, id: u64) -> Result<Branch> {
        if let Some(offset) = self.branch_cache.get(&id) {
            return Ok(*offset);
        }
        // Directory records are appended in preorder, including JSONL long rows.
        let file = self.branches.as_mut().ok_or_else(|| {
            NativeError::localized("Missing index for a wide container", "宽容器索引缺失")
        })?;
        let (mut left, mut right) = (0, self.branch_count);
        let mut bytes = [0; 24];
        while left < right {
            let mid = left + (right - left) / 2;
            file.seek(SeekFrom::Start(mid * 24)).map_err(err)?;
            file.read_exact(&mut bytes).map_err(err)?;
            let node_id = read_word(&bytes[..8]);
            if node_id < id {
                left = mid + 1;
            } else if node_id > id {
                right = mid;
            } else {
                let branch = Branch {
                    children: read_word(&bytes[8..16]),
                    keys: read_word(&bytes[16..]),
                };
                if self.branch_cache.len() >= 64 {
                    self.branch_cache.clear();
                }
                self.branch_cache.insert(id, branch);
                return Ok(branch);
            }
        }
        Err(NativeError::localized(
            "Missing index for a wide container",
            "宽容器索引缺失",
        ))
    }
    /// A bounded-memory second pass writes contiguous IDs only for wide containers.
    fn build_children(&mut self, start: u64, end: u64, cancel: &AtomicBool) -> Result<()> {
        let file = self.index.as_mut().unwrap();
        let mut buffer = NodeBuffer::new(self.width);
        let mut key_reader = None;
        for id in start..end {
            if id % 4096 == 0 && cancel.load(Ordering::Relaxed) {
                return Err(NativeError::localized("Cancelled", "已取消"));
            }
            let node = Node::read(file, &mut buffer, id)?;
            if node.count <= 100 {
                continue;
            }
            if self.children.is_none() {
                self.children = Some(
                    OpenOptions::new()
                        .read(true)
                        .write(true)
                        .create_new(true)
                        .open(&self.children_path)
                        .map_err(err)?,
                );
            }
            if self.branches.is_none() {
                self.branches = Some(
                    OpenOptions::new()
                        .read(true)
                        .write(true)
                        .create_new(true)
                        .open(&self.branches_path)
                        .map_err(err)?,
                );
            }
            let table = self.children.as_mut().unwrap();
            let offset = table.seek(SeekFrom::End(0)).map_err(err)?;
            let mut writer = BufWriter::with_capacity(256 * 1024, table);
            let mut key_builder = if node.kind == 1 {
                Some(key_index::Builder::new(&self.index_path))
            } else {
                None
            };
            if key_builder.is_some() && key_reader.is_none() {
                key_reader = Some(key_index::KeyReader::new(&self.source_path)?);
            }
            let mut child = id + 1;
            for i in 0..node.count {
                if i % 4096 == 0 && cancel.load(Ordering::Relaxed) {
                    return Err(NativeError::localized("Cancelled", "已取消"));
                }
                let mut bytes = [0; 8];
                write_word(&mut bytes[..self.width], child)?;
                writer.write_all(&bytes[..self.width]).map_err(err)?;
                let n = Node::read(file, &mut buffer, child)?;
                if let Some(builder) = key_builder.as_mut() {
                    let hash = key_reader
                        .as_mut()
                        .unwrap()
                        .hash(n.ks, n.ke, &self.key_state)?;
                    builder.push(hash, i, cancel)?;
                }
                child = n.next;
            }
            writer.flush().map_err(err)?;
            let keys = if let Some(builder) = key_builder {
                if self.keys.is_none() {
                    self.keys = Some(
                        OpenOptions::new()
                            .read(true)
                            .write(true)
                            .create_new(true)
                            .open(&self.keys_path)
                            .map_err(err)?,
                    );
                }
                builder.finish(self.keys.as_mut().unwrap(), self.width, cancel)?
            } else {
                0
            };
            let directory = self.branches.as_mut().unwrap();
            let mut bytes = [0; 24];
            bytes[..8].copy_from_slice(&id.to_le_bytes());
            bytes[8..16].copy_from_slice(&offset.to_le_bytes());
            bytes[16..].copy_from_slice(&keys.to_le_bytes());
            directory.seek(SeekFrom::End(0)).map_err(err)?;
            directory.write_all(&bytes).map_err(err)?;
            self.branch_count += 1;
        }
        buffer.flush(file)?;
        self.node_buffer = NodeBuffer::new(self.width);
        self.branch_cache.clear();
        if cancel.load(Ordering::Relaxed) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        Ok(())
    }
    fn child_ids(&mut self, id: u64, parent: Node, start: u64, count: u64) -> Result<Vec<u64>> {
        if start > parent.count || count > parent.count - start || count > MAX_PAGE_ITEMS {
            return Err(NativeError::localized(
                "Invalid child node range",
                "无效的子节点范围",
            ));
        }
        if let Some(cursor) = self.lazy.as_mut().filter(|_| id == 0) {
            cursor.ids.seek(SeekFrom::Start(start * 8)).map_err(err)?;
            let mut bytes = vec![0; count as usize * 8];
            cursor.ids.read_exact(&mut bytes).map_err(err)?;
            return Ok(bytes
                .as_chunks::<8>()
                .0
                .iter()
                .copied()
                .map(u64::from_le_bytes)
                .collect());
        }
        if parent.children != 0 {
            let table = self.children.as_mut().ok_or_else(|| {
                NativeError::localized("Missing child node index", "子节点索引缺失")
            })?;
            table
                .seek(SeekFrom::Start(
                    parent.children - 1 + start * self.width as u64,
                ))
                .map_err(err)?;
            let mut bytes = vec![0; count as usize * self.width];
            table.read_exact(&mut bytes).map_err(err)?;
            return Ok(bytes.chunks_exact(self.width).map(read_word).collect());
        }
        let mut child = id + 1;
        for _ in 0..start {
            child = self.node(child)?.next;
        }
        let mut ids = Vec::with_capacity(count as usize);
        for _ in 0..count {
            ids.push(child);
            child = self.node(child)?.next;
        }
        Ok(ids)
    }
    fn bytes(&mut self, start: u64, end: u64, limit: u64) -> Result<Vec<u8>> {
        if end < start || end - start > limit {
            return Err(NativeError::localized(
                "The value is too large to read or copy in full (limit: 8 MiB)",
                "内容过大，暂不支持全文读取或复制（上限 8 MiB）",
            ));
        }
        self.source.seek(SeekFrom::Start(start)).map_err(err)?;
        let mut bytes = vec![0; (end - start) as usize];
        self.source.read_exact(&mut bytes).map_err(err)?;
        Ok(bytes)
    }
    fn key(&mut self, n: Node) -> Result<Value> {
        serde_json::from_slice(&self.bytes(n.ks, n.ke, 64 * 1024)?).map_err(err)
    }
    fn root_id(&self, wrap: bool) -> u64 {
        if self.lazy.is_none() && self.kind == "jsonl" && (self.records == 1 || !wrap) {
            1
        } else {
            self.root
        }
    }
    fn key_pair(&mut self, base: u64, ordinal: u64) -> Result<(u64, u64)> {
        let file = self
            .keys
            .as_mut()
            .ok_or_else(|| NativeError::localized("Missing key index", "键名索引缺失"))?;
        file.seek(SeekFrom::Start(base + ordinal * (8 + self.width) as u64))
            .map_err(err)?;
        let mut bytes = [0; 16];
        file.read_exact(&mut bytes[..8 + self.width]).map_err(err)?;
        Ok((read_word(&bytes[..8]), read_word(&bytes[8..8 + self.width])))
    }
    fn object_field(
        &mut self,
        id: u64,
        parent: Node,
        key: &Value,
        unique: bool,
    ) -> Result<(u64, u64)> {
        let text = key
            .as_str()
            .filter(|_| parent.kind == 1)
            .ok_or_else(|| NativeError::localized("Node not found", "节点不存在"))?;
        let mut position = 0;
        let mut base = None;
        let mut hash = 0;
        let mut small = Vec::new();
        if parent.children != 0 {
            let offset = self
                .branch(id)?
                .keys
                .checked_sub(1)
                .ok_or_else(|| NativeError::localized("Missing key index", "键名索引缺失"))?;
            hash = self.key_state.hash_one(text);
            let (mut left, mut right) = (0, parent.count);
            while left < right {
                let mid = left + (right - left) / 2;
                if self.key_pair(offset, mid)?.0 < hash {
                    left = mid + 1;
                } else {
                    right = mid;
                }
            }
            position = left;
            base = Some(offset);
        } else {
            small = self.child_ids(id, parent, 0, parent.count.min(MAX_PAGE_ITEMS))?;
        }
        let mut found = None;
        while position < parent.count {
            let (ordinal, child) = if let Some(offset) = base {
                let (candidate, ordinal) = self.key_pair(offset, position)?;
                if candidate != hash {
                    break;
                }
                if ordinal >= parent.count {
                    return Err(NativeError::localized("Invalid key index", "键名索引无效"));
                }
                (ordinal, self.child_ids(id, parent, ordinal, 1)?[0])
            } else {
                let slot = position % MAX_PAGE_ITEMS;
                if slot == 0 && position > 0 {
                    small = self.child_ids(
                        id,
                        parent,
                        position,
                        (parent.count - position).min(MAX_PAGE_ITEMS),
                    )?;
                }
                (position, small[slot as usize])
            };
            let node = self.node(child)?;
            // Hashes narrow candidates only. Decoded key equality is authoritative.
            if self.key(node)? == *key {
                if found.is_some() {
                    return Err(NativeError::localized("The object has duplicate fields. Indexed mode cannot uniquely identify this path", "对象包含重复字段，索引模式无法唯一定位该路径"));
                }
                found = Some((ordinal, child));
                if !unique {
                    break;
                }
            }
            position += 1;
        }
        found.ok_or_else(|| NativeError::localized("Node not found", "节点不存在"))
    }
    fn resolve(&mut self, path: &[Value], wrap: bool) -> Result<u64> {
        let mut id = self.root_id(wrap);
        for key in path {
            let parent = self.node(id)?;
            if parent.kind == 2 {
                let offset = key
                    .as_u64()
                    .filter(|i| *i < parent.count)
                    .ok_or_else(|| NativeError::localized("Node not found", "节点不存在"))?;
                id = self.child_ids(id, parent, offset, 1)?[0];
                continue;
            }
            id = self.object_field(id, parent, key, true)?.1;
        }
        Ok(id)
    }
    fn describe(&mut self, id: u64, path: &[Value]) -> Result<Value> {
        let n = self.node(id)?;
        self.describe_node(n, path)
    }
    fn describe_node(&mut self, n: Node, path: &[Value]) -> Result<Value> {
        let kind = match n.kind {
            1 => "object",
            2 => "array",
            3 => "string",
            4 => "boolean",
            5 => "null",
            _ => "number",
        };
        let mut d = json!({"path":path,"type":kind,"childCount":n.count});
        if n.kind >= 3 {
            let truncated = n.end - n.start > PREVIEW;
            let value: Value = if truncated && n.kind == 3 {
                let mut b = self.bytes(n.start, n.start + PREVIEW, PREVIEW)?;
                // Trim a partial UTF-8 character or escape at the preview boundary.
                loop {
                    let mut candidate = b.clone();
                    candidate.push(b'"');
                    if let Ok(Value::String(mut text)) = serde_json::from_slice::<Value>(&candidate)
                    {
                        text.push('…');
                        break Value::String(text);
                    }
                    if b.len() <= 1 {
                        return Err(NativeError::localized(
                            "Could not read the string preview",
                            "无法读取字符串预览",
                        ));
                    }
                    b.pop();
                }
            } else {
                serde_json::from_slice(&self.bytes(n.start, n.end, PREVIEW)?).map_err(err)?
            };
            d["value"] = value;
            d["truncated"] = json!(truncated);
        }
        Ok(d)
    }
    fn index_file_bytes(&self) -> Option<u64> {
        let files = [&self.index, &self.children, &self.branches, &self.keys];
        let bytes = files.into_iter().flatten().try_fold(0u64, |total, file| {
            Some(total.saturating_add(file.metadata().ok()?.len()))
        })?;
        let bytes = bytes + self.lazy.as_ref().map_or(0, |_| self.records * 8);
        let long = self.jsonl.as_ref().and_then(|lines| lines.long.as_ref());
        Some(bytes.saturating_add(match long {
            Some(index) => index.index_file_bytes()?,
            None => 0,
        }))
    }

    pub fn info(&mut self, wrap: bool, strict: bool) -> Result<Value> {
        self.check()?;
        if self.kind == "jsonl"
            && self.bad + self.comments > 0
            && self
                .source_path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            return Err(NativeError::localized(
                "This file is neither a complete JSON document nor JSONL with every record valid. If you intend to skip invalid lines, verify the contents and open it with a .jsonl extension.",
                "此文件既不是完整的 JSON，也不是每行均有效的 JSONL。若需要跳过坏行，请确认内容后使用 .jsonl 后缀打开。",
            ));
        }
        if strict && self.kind == "jsonl" && self.bad + self.comments > 0 {
            let invalid_lines = self.bad + self.comments;
            return Err(NativeError::localized(
                format!("Strict mode rejected the file: {invalid_lines} invalid or comment lines"),
                format!("严格模式下拒绝加载：{invalid_lines} 行不合规（含注释行）"),
            ));
        }
        let root = if let Some(lines) = self.jsonl.as_mut() {
            lines.root(wrap)?
        } else {
            self.describe(self.root_id(wrap), &[])?
        };
        let mut info = json!({"root":root,"kind":self.kind,"records":self.records,"badCount":self.bad,"commentCount":self.comments,"indexBytes":self.index_file_bytes(),"searchBatch":true,"nativeSearch":self.lazy.is_none()});
        if let Some(cursor) = &self.lazy {
            let mut kind = cursor.kind;
            let mut count = self.records;
            let stack = cursor.stack.clone();
            info["lazy"] = json!({"bytes":cursor.pos,"complete":cursor.done});
            let mut path = Vec::new();
            for (_, node) in stack {
                path.push(if kind == 2 {
                    json!(count - 1)
                } else {
                    self.key(node)?
                });
                kind = node.kind;
                count = node.count;
            }
            if !path.is_empty() {
                info["lazy"]["pending"] = json!({"path":path,"count":count});
            }
        }
        Ok(info)
    }
    pub fn search_pages(&mut self, paths: &[Vec<Value>], wrap: bool) -> Result<Value> {
        if paths.is_empty() || paths.len() > 8 {
            return Err(NativeError::localized(
                "Invalid search batch",
                "无效的搜索批次",
            ));
        }
        self.check()?;
        let mut pages = Vec::with_capacity(paths.len());
        let (mut items, mut bytes) = (0, 0);
        for path in paths {
            let page = self.page(path, 0, None, 16, false, wrap)?;
            if page["total"].as_u64().unwrap_or(0) > 16 {
                return Err(NativeError::localized(
                    "Search batches support only small branches",
                    "搜索批次只支持小分支",
                ));
            }
            items += page["items"]
                .as_array()
                .ok_or_else(|| NativeError::localized("Invalid search page", "搜索分页无效"))?
                .len();
            bytes += serde_json::to_vec(&page).map_err(err)?.len();
            if items > 64 || bytes > 1024 * 1024 {
                return Err(NativeError::localized(
                    "The search batch is too large",
                    "搜索批次过大",
                ));
            }
            pages.push(page);
        }
        self.check()?;
        Ok(json!(pages))
    }
    pub fn page(
        &mut self,
        path: &[Value],
        offset: u64,
        key: Option<&Value>,
        limit: u64,
        first: bool,
        wrap: bool,
    ) -> Result<Value> {
        self.check()?;
        if !(1..=MAX_PAGE_ITEMS).contains(&limit) {
            return Err(NativeError::localized(
                "Invalid pagination parameters",
                "无效的分页参数",
            ));
        }
        if let Some(lines) = self.jsonl.as_mut() {
            let page = lines.page(path, offset, key, limit, first, wrap)?;
            self.check()?;
            return Ok(page);
        }
        let id = self.resolve(path, wrap)?;
        let parent = self.node(id)?;
        let total = if first && parent.kind == 2 {
            parent.count.min(1)
        } else {
            parent.count
        };
        let mut selected = offset;
        if let Some(key) = key {
            if parent.kind == 2 {
                selected = key
                    .as_u64()
                    .filter(|i| *i < total)
                    .ok_or_else(|| NativeError::localized("Node not found", "节点不存在"))?;
            } else {
                selected = self.object_field(id, parent, key, false)?.0;
            }
        }
        let start = selected.min(total.saturating_sub(1)) / limit * limit;
        let end = (start + limit).min(total);
        let mut items = Vec::new();
        for (j, child) in self
            .child_ids(id, parent, start, end - start)?
            .into_iter()
            .enumerate()
        {
            let i = start + j as u64;
            let n = self.node(child)?;
            let k = if parent.kind == 2 {
                json!(i)
            } else {
                self.key(n)?
            };
            let mut child_path = path.to_vec();
            child_path.push(k.clone());
            let mut d = self.describe_node(n, &child_path)?;
            d["key"] = k;
            d["arrayItem"] = json!(parent.kind == 2);
            items.push(d);
        }
        self.check()?;
        Ok(json!({"start":start,"end":end,"total":total,"items":items}))
    }
    pub fn text(&mut self, path: &[Value], wrap: bool) -> Result<String> {
        self.check()?;
        if path.is_empty() && self.lazy.as_ref().is_some_and(|c| !c.done) {
            return Err(NativeError::localized(
                "Finish indexing before copying the root",
                "请完成索引后再复制根节点",
            ));
        }
        if let Some(lines) = self.jsonl.as_mut() {
            let text = lines.text(path, wrap)?;
            self.check()?;
            return Ok(text);
        }
        let id = self.resolve(path, wrap)?;
        let n = self.node(id)?;
        if self
            .lazy
            .as_ref()
            .is_some_and(|c| c.stack.iter().any(|(open, _)| *open == id))
        {
            return Err(NativeError::localized(
                "Finish indexing this branch before copying it",
                "请完成此分支的索引后再复制",
            ));
        }
        if self.kind == "jsonl" && id == 0 {
            let mut text = String::from("[");
            let mut child = 1;
            for i in 0..n.count {
                let c = self.node(child)?;
                if text.len() as u64 + c.end - c.start + 2 > TEXT_LIMIT {
                    return Err(NativeError::localized(
                        "The value is too large to read or copy in full (limit: 8 MiB)",
                        "内容过大，暂不支持全文读取或复制（上限 8 MiB）",
                    ));
                }
                if i > 0 {
                    text.push(',');
                }
                text.push_str(
                    &String::from_utf8(self.bytes(c.start, c.end, TEXT_LIMIT)?).map_err(err)?,
                );
                child = c.next;
            }
            text.push(']');
            self.check()?;
            return Ok(text);
        }
        let bytes = self.bytes(n.start, n.end, TEXT_LIMIT)?;
        let text = if n.kind == 3 {
            serde_json::from_slice::<String>(&bytes).map_err(err)?
        } else {
            String::from_utf8(bytes).map_err(err)?
        };
        self.check()?;
        Ok(text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64;
    static SERIAL: AtomicU64 = AtomicU64::new(0);
    fn fixture(bytes: &[u8], ext: &str) -> (PathBuf, PathBuf) {
        let base = std::env::temp_dir().join(format!(
            "atlas-index-test-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        let path = base.with_extension(ext);
        std::fs::write(&path, bytes).unwrap();
        (path, base.with_extension("idx"))
    }
    fn run(bytes: &[u8], ext: &str, f: impl FnOnce(&mut Indexed)) {
        let (p, i) = fixture(bytes, ext);
        let mut d = Indexed::open(
            p.to_str().unwrap(),
            i.clone(),
            &AtomicBool::new(false),
            &|_| {},
        )
        .unwrap();
        f(&mut d);
        drop(d);
        assert!(!i.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn lazy_first_page_does_not_parse_a_large_unread_tail() {
        let prefix = format!(
            "[{},",
            (0..100)
                .map(|n| n.to_string())
                .collect::<Vec<_>>()
                .join(",")
        );
        let (p, i) = fixture(prefix.as_bytes(), "json");
        let mut tail = OpenOptions::new().append(true).open(&p).unwrap();
        let block = b"100,".repeat(256 * 1024);
        for _ in 0..128 {
            tail.write_all(&block).unwrap();
        }
        tail.write_all(b"101]").unwrap();
        drop(tail);
        let cancel = AtomicBool::new(false);
        let (mut d, info) =
            Indexed::open_lazy(p.to_str().unwrap(), i, 100, false, &cancel).unwrap();
        assert_eq!(info["lazy"]["bytes"], prefix.len());
        assert_eq!(info["records"], 100);
        assert!(d.index_file_bytes().unwrap() < 8192);
        let second = d.extend_lazy(100, false, &cancel).unwrap();
        assert_eq!(second["lazy"]["bytes"], prefix.len() + 400);
        assert_eq!(second["records"], 200);
        assert_eq!(d.text(&[json!(99)], true).unwrap(), "99");
        drop(d);
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn lazy_pages_stop_resume_and_keep_prior_records() {
        let cancel = AtomicBool::new(false);
        for (text, ext) in [
            (r#"[{"a":1},{"b":2},{"c":3}]"#, "json"),
            ("{\"a\":1}\nbad\n{\"b\":2}\n{\"c\":3}", "jsonl"),
        ] {
            let (p, i) = fixture(text.as_bytes(), ext);
            let (mut d, info) =
                Indexed::open_lazy(p.to_str().unwrap(), i.clone(), 1, false, &cancel).unwrap();
            assert_eq!(info["records"], 1);
            assert_eq!(info["lazy"]["complete"], false);
            assert_eq!(d.text(&[json!(0), json!("a")], true).unwrap(), "1");
            cancel.store(true, Ordering::Relaxed);
            assert!(d.extend_lazy(1, false, &cancel).is_err());
            cancel.store(false, Ordering::Relaxed);
            let info = d.extend_lazy(2, false, &cancel).unwrap();
            assert_eq!(info["records"], 3);
            assert_eq!(info["lazy"]["complete"], true);
            assert_eq!(d.text(&[json!(0), json!("a")], true).unwrap(), "1");
            assert_eq!(d.text(&[json!(2), json!("c")], true).unwrap(), "3");
            drop(d);
            assert!(!i.with_extension("nodes").exists());
            std::fs::remove_file(p).unwrap();
        }
        let (p, i) = fixture(b"[1,2,invalid]", "json");
        let (mut d, _) = Indexed::open_lazy(p.to_str().unwrap(), i, 2, false, &cancel).unwrap();
        assert!(d.extend_lazy(1, false, &cancel).is_err());
        assert_eq!(d.text(&[json!(1)], true).unwrap(), "2");
        drop(d);
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn custom_page_sizes_cover_json_and_lines() {
        let rows = (0..1003)
            .map(|i| format!(r#"{{"n":{i}}}"#))
            .collect::<Vec<_>>();
        for (ext, text) in [
            ("json", format!("[{}]", rows.join(","))),
            ("jsonl", rows.join("\n")),
        ] {
            run(text.as_bytes(), ext, |d| {
                let first = d.page(&[], 0, None, 1000, false, true).unwrap();
                assert_eq!(first["items"].as_array().unwrap().len(), 1000);
                let last = d
                    .page(&[], 0, Some(&json!(1002)), 1000, false, true)
                    .unwrap();
                assert_eq!(last["start"], 1000);
                assert_eq!(last["items"].as_array().unwrap().len(), 3);
                assert_eq!(
                    d.page(&[], 817, None, 1, false, true).unwrap()["start"],
                    817
                );
                assert!(d.page(&[], 0, None, 1001, false, true).is_err());
            });
        }
    }
    #[test]
    fn nested_pages_and_text() {
        let text = format!(
            r#"{{"a.b":{{"items":[{}]}},"空":"你好"}}"#,
            (0..205)
                .map(|i| format!(r#"{{"v":{i}}}"#))
                .collect::<Vec<_>>()
                .join(",")
        );
        run(text.as_bytes(), "json", |d| {
            assert_eq!(d.info(true, false).unwrap()["root"]["childCount"], 2);
            let page = d
                .page(&[json!("a.b"), json!("items")], 100, None, 100, false, true)
                .unwrap();
            assert_eq!(page["items"].as_array().unwrap().len(), 100);
            assert_eq!(page["items"][0]["childCount"], 1);
            assert_eq!(
                d.text(
                    &[json!("a.b"), json!("items"), json!(204), json!("v")],
                    true
                )
                .unwrap(),
                "204"
            );
            assert_eq!(d.text(&[json!("空")], true).unwrap(), "你好");
        });
    }
    #[test]
    fn string_scanner_matches_json_validation_across_small_buffers() {
        let mut cases = [
            "".into(),
            "short".into(),
            "abcdef".repeat(50),
            "中文😀".repeat(50),
            "\\\n\"".repeat(50),
        ]
        .into_iter()
        .map(|s: String| serde_json::to_vec(&s).unwrap())
        .collect::<Vec<_>>();
        cases.push(br#""\uD83D\uDE00\u4e2d""#.to_vec());
        for bad in [
            b"\"abc\n\"".as_slice(),
            b"\"\xF0\x80\x80\x80\"",
            b"\"\xED\xA0\x80\"",
            b"\"\xE4\xB8\"",
            b"\"\x80\"",
            br#""\uD800""#,
            br#""\uDC00""#,
            br#""\q""#,
            b"\"abc\\",
        ] {
            cases.push(bad.to_vec());
            let mut bulk = vec![b'"'];
            bulk.extend_from_slice(&[b'a'; 64]);
            bulk.extend_from_slice(&bad[1..]);
            cases.push(bulk);
        }
        for bytes in cases {
            let valid = serde_json::from_slice::<String>(&bytes).is_ok();
            let (p, index) = fixture(&bytes, "json");
            let mut file = File::create(&index).unwrap();
            for capacity in [1, 2, 3, 7, 16, 31, 32, 33, 127] {
                let mut scanner = Scanner {
                    input: BufReader::with_capacity(capacity, File::open(&p).unwrap()),
                    index: &mut file,
                    buffer: NodeBuffer::new(4),
                    pos: 0,
                    nodes: 0,
                    cancel: &AtomicBool::new(false),
                    progress: &|_| {},
                    next_progress: 0,
                    line_mode: false,
                    io_failed: false,
                };
                let parsed = scanner.string().and_then(|_| {
                    if scanner.peek()?.is_none() {
                        Ok(())
                    } else {
                        Err(NativeError::from_display("trailing"))
                    }
                });
                assert_eq!(parsed.is_ok(), valid, "capacity={capacity} bytes={bytes:?}");
            }
            drop(file);
            std::fs::remove_file(index).unwrap();
            std::fs::remove_file(p).unwrap();
        }
    }
    #[test]
    fn bulk_strings_preserve_utf8_escapes_and_cancellation_at_real_buffer_edges() {
        for offset in 0..5 {
            let value = format!("{}😀中文\\\n\"tail", "a".repeat(256 * 1024 - 4 + offset));
            run(&serde_json::to_vec(&value).unwrap(), "json", |doc| {
                assert_eq!(doc.text(&[], true).unwrap(), value)
            });
        }
        let text = serde_json::to_vec(&"a".repeat(2 * 1024 * 1024)).unwrap();
        let (p, index) = fixture(&text, "json");
        let cancel = AtomicBool::new(false);
        assert!(Indexed::open(
            p.to_str().unwrap(),
            index.clone(),
            &cancel,
            &|bytes| if bytes >= 256 * 1024 {
                cancel.store(true, Ordering::Relaxed);
            }
        )
        .is_err());
        assert!(!index.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn search_batches_enforce_page_item_and_byte_limits() {
        let value = (0..8)
            .map(|_| (0..16).collect::<Vec<_>>())
            .collect::<Vec<_>>();
        run(&serde_json::to_vec(&value).unwrap(), "json", |doc| {
            assert_eq!(doc.info(true, false).unwrap()["searchBatch"], true);
            let paths = (0..4).map(|i| vec![json!(i)]).collect::<Vec<_>>();
            assert_eq!(
                doc.search_pages(&paths, true).unwrap()[3]["items"][15]["value"],
                15
            );
            assert!(doc.search_pages(&[], true).is_err());
            assert!(doc.search_pages(&vec![vec![json!(0)]; 9], true).is_err());
            assert!(doc
                .search_pages(&(0..5).map(|i| vec![json!(i)]).collect::<Vec<_>>(), true)
                .is_err());
        });
        run(
            &serde_json::to_vec(&(0..17).collect::<Vec<_>>()).unwrap(),
            "json",
            |doc| assert!(doc.search_pages(&[vec![]], true).is_err()),
        );
        let object = (0..8)
            .map(|i| (format!("{i}{}", "x".repeat(16384)), json!(i)))
            .collect::<serde_json::Map<_, _>>();
        let text = serde_json::to_vec(&vec![Value::Object(object); 8]).unwrap();
        run(&text, "json", |doc| {
            assert!(doc
                .search_pages(&(0..8).map(|i| vec![json!(i)]).collect::<Vec<_>>(), true)
                .is_err())
        });
        run(b"{\"text\":1}\n{\"text\":2}", "jsonl", |doc| {
            assert_eq!(
                doc.search_pages(&[vec![json!(0)], vec![json!(1)]], true)
                    .unwrap()[1]["items"][0]["value"],
                2
            );
            assert_eq!(
                doc.search_pages(&[vec![]], false).unwrap()[0]["items"][0]["value"],
                1
            );
        });
    }
    #[test]
    fn compact_and_wide_node_codecs_round_trip_and_reject_truncation() {
        assert_eq!(index_width(u32::MAX as u64 - 1), 4);
        assert_eq!(index_width(u32::MAX as u64), 8);
        for (width, start, next) in [(4, u32::MAX as u64 - 64, 9000), (8, 1u64 << 40, 1u64 << 33)] {
            let (p, index) = fixture(b"0", "json");
            let mut file = OpenOptions::new()
                .create_new(true)
                .read(true)
                .write(true)
                .open(&index)
                .unwrap();
            let node = Node {
                start,
                end: start + if width == 4 { 32 } else { 1u64 << 34 },
                next,
                count: next - 1,
                ks: if width == 4 { start - 65536 } else { 4096 },
                ke: if width == 4 { start } else { 4096 + 65536 },
                kind: 1,
                children: 0,
            };
            let mut buffer = NodeBuffer::new(width);
            node.write(&mut file, &mut buffer, 0).unwrap();
            buffer.flush(&mut file).unwrap();
            assert_eq!(file.metadata().unwrap().len(), (6 * width) as u64);
            assert_eq!(
                Node::read(&mut file, &mut NodeBuffer::new(width), 0).unwrap(),
                node
            );
            assert!(Node::read(&mut file, &mut NodeBuffer::new(width), 1).is_err());
            if width == 4 {
                let too_large = Node {
                    start: 1u64 << 32,
                    end: (1u64 << 32) + 1,
                    ..node
                };
                assert!(too_large
                    .write(&mut file, &mut NodeBuffer::new(width), 1)
                    .is_err());
            }
            drop(file);
            std::fs::remove_file(index).unwrap();
            std::fs::remove_file(p).unwrap();
        }
    }
    #[test]
    fn sparse_branch_directory_pages_both_formats_and_bounds_its_cache() {
        let value = (0..150u64)
            .map(|i| (0..120).map(|j| i * 1000 + j).collect::<Vec<_>>())
            .collect::<Vec<_>>();
        let text = serde_json::to_vec(&value).unwrap();
        for width in [4, 8] {
            let (p, index) = fixture(&text, "json");
            let mut doc = Indexed::empty(p.to_str().unwrap(), index.clone()).unwrap();
            // Exercise the 64-bit path without creating a 4 GiB source fixture.
            doc.width = width;
            doc.node_buffer = NodeBuffer::new(width);
            doc.scan(false, &AtomicBool::new(false), &|_| {}).unwrap();
            assert_eq!(doc.branch_count, 151);
            assert_eq!(
                doc.branches.as_ref().unwrap().metadata().unwrap().len(),
                151 * 24
            );
            assert_eq!(
                doc.children.as_ref().unwrap().metadata().unwrap().len(),
                (150 + 150 * 120) * width as u64
            );
            for i in (0..150usize).rev() {
                let page = doc.page(&[json!(i)], 100, None, 100, false, true).unwrap();
                assert_eq!(page["items"][19]["value"], value[i][119]);
                assert_eq!(
                    doc.text(&[json!(i), json!(119)], true).unwrap(),
                    value[i][119].to_string()
                );
                assert!(doc.branch_cache.len() <= 64);
            }
            assert_eq!(
                doc.page(&[], 100, None, 100, false, true).unwrap()["items"]
                    .as_array()
                    .unwrap()
                    .len(),
                50
            );
            let children = doc.children_path.clone();
            let branches = doc.branches_path.clone();
            drop(doc);
            assert!(!index.exists());
            assert!(!children.exists());
            assert!(!branches.exists());
            std::fs::remove_file(p).unwrap();
        }
    }
    #[test]
    fn wide_containers_survive_block_backpatches_and_keep_field_order() {
        let mut fields = (0..5005)
            .map(|i| format!(r#""字段.{i}":{{"v":[{i},null]}}"#))
            .collect::<Vec<_>>();
        fields.push(r#""empty":[]"#.into());
        fields.push(r#""dup":1"#.into());
        fields.push(r#""du\u0070":2"#.into());
        let text = format!("{{{}}}", fields.join(","));
        let mut child_path = None;
        run(text.as_bytes(), "json", |d| {
            assert!(d.index.as_ref().unwrap().metadata().unwrap().len() > INDEX_BLOCK as u64);
            assert!(d.children.is_some());
            child_path = Some(d.children_path.clone());
            let page = d.page(&[], u64::MAX, None, 100, false, true).unwrap();
            assert_eq!(page["start"], 5000);
            assert_eq!(page["total"], 5008);
            assert_eq!(page["items"][4]["key"], "字段.5004");
            assert_eq!(
                d.text(&[json!("字段.5004"), json!("v"), json!(0)], true)
                    .unwrap(),
                "5004"
            );
            let selected = d
                .page(&[], 0, Some(&json!("字段.5004")), 100, false, true)
                .unwrap();
            assert_eq!(selected["start"], 5000);
            assert!(d
                .text(&[json!("dup")], true)
                .unwrap_err()
                .message
                .contains("duplicate fields"));
            assert_eq!(
                d.page(&[json!("empty")], 0, None, 100, false, true)
                    .unwrap()["items"],
                json!([])
            );
        });
        assert!(!child_path.unwrap().exists());
    }
    #[test]
    fn wide_arrays_address_late_nested_values_and_reject_invalid_indices() {
        let text = format!(
            "[{}]",
            (0..9001)
                .map(|i| format!("[{i}]"))
                .collect::<Vec<_>>()
                .join(",")
        );
        run(text.as_bytes(), "json", |d| {
            let page = d
                .page(&[], 0, Some(&json!(9000)), 100, false, true)
                .unwrap();
            assert_eq!(page["start"], 9000);
            assert_eq!(page["items"][0]["path"], json!([9000]));
            assert_eq!(d.text(&[json!(9000), json!(0)], true).unwrap(), "9000");
            for key in [json!(9001), json!(-1), json!("0"), json!(0.5)] {
                assert!(d.text(&[key.clone()], true).is_err());
                assert!(d.page(&[], 0, Some(&key), 100, false, true).is_err());
            }
            assert_eq!(d.page(&[], 0, None, 100, true, true).unwrap()["total"], 1);
        });
    }
    #[test]
    fn wide_key_lookup_preserves_escaped_keys_duplicates_and_both_formats() {
        let mut fields = (0..220)
            .map(|i| format!(r#""k{i}":{i}"#))
            .collect::<Vec<_>>();
        fields.extend([
            r#""a":1"#.into(),
            r#""\u0061":2"#.into(),
            r#""\uD83D\uDE00":3"#.into(),
            r#""":4"#.into(),
            r#""a.b[0]":5"#.into(),
            r#""123":6"#.into(),
        ]);
        let long_key = "x".repeat(65534);
        fields.push(format!("{}:7", serde_json::to_string(&long_key).unwrap()));
        let nested = (0..150)
            .map(|i| format!(r#""n{i}":{i}"#))
            .collect::<Vec<_>>()
            .join(",");
        fields.push(format!(r#""nested":{{{nested}}}"#));
        let count = fields.len() as u64;
        let text = format!("{{{}}}", fields.join(","));
        for width in [4, 8] {
            let (p, index) = fixture(text.as_bytes(), "json");
            let mut doc = Indexed::empty(p.to_str().unwrap(), index.clone()).unwrap();
            doc.width = width;
            doc.node_buffer = NodeBuffer::new(width);
            doc.scan(false, &AtomicBool::new(false), &|_| {}).unwrap();
            assert_eq!(
                doc.keys.as_ref().unwrap().metadata().unwrap().len(),
                (count + 150) * (8 + width) as u64
            );
            assert!(doc
                .text(&[json!("a")], true)
                .unwrap_err()
                .message
                .contains("duplicate fields"));
            let selected = doc
                .page(&[], 0, Some(&json!("a")), 100, false, true)
                .unwrap();
            assert_eq!(selected["items"][20]["value"], 1);
            for (key, value) in [
                ("😀", 3),
                ("", 4),
                ("a.b[0]", 5),
                ("123", 6),
                (long_key.as_str(), 7),
            ] {
                assert_eq!(doc.text(&[json!(key)], true).unwrap(), value.to_string());
            }
            assert_eq!(
                doc.text(&[json!("nested"), json!("n149")], true).unwrap(),
                "149"
            );
            assert!(doc.text(&[json!(123)], true).is_err());
            assert!(doc.text(&[json!("K219")], true).is_err());
            let keys = doc.keys_path.clone();
            let children = doc.children_path.clone();
            let branches = doc.branches_path.clone();
            drop(doc);
            for path in [index, keys, children, branches] {
                assert!(!path.exists());
            }
            std::fs::remove_file(p).unwrap();
        }
    }
    #[test]
    fn key_hash_collisions_always_verify_the_decoded_key() {
        let text = format!(
            "{{{}}}",
            (0..205)
                .map(|i| format!(r#""k{i}":{i}"#))
                .collect::<Vec<_>>()
                .join(",")
        );
        run(text.as_bytes(), "json", |doc| {
            for key in ["missing", "k204"] {
                let hash = doc.key_state.hash_one(key);
                let file = doc.keys.as_mut().unwrap();
                file.rewind().unwrap();
                for i in 0..205u64 {
                    file.write_all(&hash.to_le_bytes()).unwrap();
                    let mut bytes = [0; 8];
                    write_word(&mut bytes[..doc.width], i).unwrap();
                    file.write_all(&bytes[..doc.width]).unwrap();
                }
                if key == "missing" {
                    assert!(doc
                        .text(&[json!(key)], true)
                        .unwrap_err()
                        .message
                        .contains("Node not found"));
                } else {
                    assert_eq!(doc.text(&[json!(key)], true).unwrap(), "204");
                    assert_eq!(
                        doc.page(&[], 0, Some(&json!(key)), 100, false, true)
                            .unwrap()["start"],
                        200
                    );
                }
            }
        });
    }
    #[test]
    fn existing_key_index_is_preserved_when_open_fails() {
        let text = format!(
            "{{{}}}",
            (0..101)
                .map(|i| format!(r#""k{i}":{i}"#))
                .collect::<Vec<_>>()
                .join(",")
        );
        let (p, index) = fixture(text.as_bytes(), "json");
        let keys = sidecar(&index, ".keys");
        std::fs::write(&keys, b"existing").unwrap();
        assert!(Indexed::open(
            p.to_str().unwrap(),
            index.clone(),
            &AtomicBool::new(false),
            &|_| {}
        )
        .is_err());
        assert_eq!(std::fs::read(&keys).unwrap(), b"existing");
        for path in [
            &index,
            &sidecar(&index, ".children"),
            &sidecar(&index, ".branches"),
        ] {
            assert!(!path.exists());
        }
        std::fs::remove_file(keys).unwrap();
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn jsonl_long_wide_objects_keep_key_indexes_across_bad_row_rollback() {
        let fields = (0..5005)
            .map(|i| format!(r#""k{i}":{{"v":{i}}}"#))
            .collect::<Vec<_>>()
            .join(",");
        let row = format!("{{{fields}}}");
        assert!(row.len() > 64 * 1024);
        let text = format!("{row}\n{{{fields},\"broken\":\n{row}");
        let mut paths = Vec::new();
        run(text.as_bytes(), "jsonl", |doc| {
            assert_eq!(doc.info(true, false).unwrap()["records"], 2);
            assert_eq!(doc.info(true, false).unwrap()["badCount"], 1);
            for row in 0..2 {
                assert_eq!(
                    doc.text(&[json!(row), json!("k5004"), json!("v")], true)
                        .unwrap(),
                    "5004"
                );
                assert_eq!(
                    doc.page(&[json!(row)], 0, Some(&json!("k5004")), 100, false, true)
                        .unwrap()["start"],
                    5000
                );
            }
            let nodes = doc.index_path.with_extension("nodes");
            for suffix in [".keys", ".branches", ".children"] {
                paths.push(sidecar(&nodes, suffix));
            }
            assert_eq!(paths[0].metadata().unwrap().len(), 2 * 5005 * 12);
            assert!(!sidecar(&nodes, ".keysort-a").exists());
            assert!(!sidecar(&nodes, ".keysort-b").exists());
        });
        for path in paths {
            assert!(!path.exists());
        }
    }
    #[test]
    fn small_objects_do_not_create_key_index_files() {
        let text = format!(
            "{{{}}}",
            (0..100)
                .map(|i| format!(r#""k{i}":{i}"#))
                .collect::<Vec<_>>()
                .join(",")
        );
        run(text.as_bytes(), "json", |doc| {
            assert!(doc.keys.is_none());
            assert!(!doc.keys_path.exists());
            assert_eq!(doc.text(&[json!("k99")], true).unwrap(), "99");
        });
    }
    #[test]
    fn child_table_failures_are_fatal_and_existing_files_are_preserved() {
        let text = format!(
            "[{}]",
            (0..101)
                .map(|i| i.to_string())
                .collect::<Vec<_>>()
                .join(",")
        );
        for suffix in [".children", ".branches"] {
            let (p, i) = fixture(text.as_bytes(), "json");
            let existing = sidecar(&i, suffix);
            std::fs::write(&existing, b"existing").unwrap();
            assert!(Indexed::open(
                p.to_str().unwrap(),
                i.clone(),
                &AtomicBool::new(false),
                &|_| {}
            )
            .is_err());
            assert!(!i.exists());
            assert_eq!(std::fs::read(&existing).unwrap(), b"existing");
            if suffix == ".branches" {
                assert!(!sidecar(&i, ".children").exists());
            }
            std::fs::remove_file(existing).unwrap();
            std::fs::remove_file(p).unwrap();
        }
    }
    #[test]
    fn jsonl_long_wide_rows_keep_tables_after_bad_row_rollback() {
        let row = format!(
            "[{}]",
            (0..7000)
                .map(|i| format!("{{\"v\":{i}}}"))
                .collect::<Vec<_>>()
                .join(",")
        );
        assert!(row.len() > 64 * 1024);
        let text = format!("{row}\n{}\n{row}", format!("[{}", "0,".repeat(40000)));
        let mut children = None;
        let mut branches = None;
        run(text.as_bytes(), "jsonl", |d| {
            assert_eq!(d.info(true, false).unwrap()["records"], 2);
            assert_eq!(d.info(true, false).unwrap()["badCount"], 1);
            for record in 0..2 {
                assert_eq!(
                    d.text(&[json!(record), json!(6999), json!("v")], true)
                        .unwrap(),
                    "6999"
                );
                assert_eq!(
                    d.page(&[json!(record)], 6900, None, 100, false, true)
                        .unwrap()["items"][99]["key"],
                    6999
                );
            }
            let nodes = d.index_path.with_extension("nodes");
            children = Some(sidecar(&nodes, ".children"));
            branches = Some(sidecar(&nodes, ".branches"));
        });
        assert!(!children.unwrap().exists());
        assert!(!branches.unwrap().exists());
    }
    #[test]
    fn duplicate_object_keys_never_silently_read_another_value() {
        run(br#"{"x":1,"x":2}"#, "json", |d| {
            let page = d.page(&[], 0, None, 100, false, true).unwrap();
            assert_eq!(page["items"][0]["value"], 1);
            assert_eq!(page["items"][1]["value"], 2);
            assert!(d
                .text(&[json!("x")], true)
                .unwrap_err()
                .message
                .contains("duplicate fields"));
        });
    }
    #[test]
    fn jsonl_skips_bad_lines_and_preserves_strict_and_wrap() {
        run(
            b"\xEF\xBB\xBF{\"v\":1}\r\n#comment\n{bad}\n\n[2,3]\n",
            "jsonl",
            |d| {
                assert_eq!(d.info(true, false).unwrap()["records"], 2);
                assert!(d.info(true, true).is_err());
                assert_eq!(d.info(false, false).unwrap()["root"]["type"], "object");
                assert_eq!(d.text(&[], true).unwrap(), "[{\"v\":1},[2,3]]");
            },
        );
    }
    #[test]
    fn file_open_rejects_binary_prefixes_and_partial_json_fallback() {
        for bytes in [
            b"%PDF-1.7\n42".as_slice(),
            b"PK\x03\x04\n42",
            b"\x00\x00\x00\x18ftyp",
            b"\xff\xfe4\0",
        ] {
            let (p, i) = fixture(bytes, "jsonl");
            assert!(Indexed::open(
                p.to_str().unwrap(),
                i.clone(),
                &AtomicBool::new(false),
                &|_| panic!("binary file should be rejected before scanning"),
            )
            .is_err());
            assert!(!i.exists());
            std::fs::remove_file(p).unwrap();
        }
        run(b"# Markdown heading\n42", "json", |doc| {
            assert!(doc.info(true, false).is_err());
        });
        run(b"# JSONL comment\n42", "jsonl", |doc| {
            assert_eq!(doc.info(true, false).unwrap()["records"], 1);
        });
        run(b"42\n43", "json", |doc| {
            assert_eq!(doc.info(true, false).unwrap()["records"], 2);
        });
    }

    #[test]
    fn invalid_utf8_escapes_grammar_and_cancel_cleanup() {
        for bytes in [
            b"{\"x\":\"\xFF\"}".as_slice(),
            b"[1,]",
            b"\"\\uD800\"",
            b"[01]",
            b"{\"x\":true false}",
        ] {
            let (p, i) = fixture(bytes, "json");
            assert!(Indexed::open(
                p.to_str().unwrap(),
                i.clone(),
                &AtomicBool::new(false),
                &|_| {}
            )
            .is_err());
            assert!(!i.exists());
            std::fs::remove_file(p).unwrap();
        }
        let (p, i) = fixture(b"[]", "json");
        assert!(Indexed::open(
            p.to_str().unwrap(),
            i.clone(),
            &AtomicBool::new(true),
            &|_| {}
        )
        .is_err());
        assert!(!i.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn preview_and_file_changes() {
        let value = "中文\\\"".repeat(6000);
        let text = serde_json::to_vec(&value).unwrap();
        run(&text, "json", |d| {
            let root = d.info(true, false).unwrap();
            assert_eq!(root["root"]["truncated"], true);
            assert_eq!(d.text(&[], true).unwrap(), value);
        });
        let (p, i) = fixture(b"[1]", "json");
        let mut d =
            Indexed::open(p.to_str().unwrap(), i, &AtomicBool::new(false), &|_| {}).unwrap();
        std::fs::write(&p, b"[12]").unwrap();
        assert!(d.page(&[], 0, None, 100, false, true).is_err());
        drop(d);
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn malformed_jsonl_never_consumes_the_following_record() {
        for broken in ["{\"x\":\"bad", "[1,", "\"\\u12", "\"\\", "{\"x\":"] {
            run(
                format!("{broken}\n{{\"ok\":true}}\n").as_bytes(),
                "jsonl",
                |d| {
                    assert_eq!(d.info(true, false).unwrap()["records"], 1);
                    assert_eq!(d.info(true, false).unwrap()["badCount"], 1);
                    assert_eq!(d.text(&[json!("ok")], true).unwrap(), "true");
                },
            );
        }
    }
    #[test]
    fn jsonl_offsets_are_compact_and_last_record_is_directly_addressable() {
        let text = (0..2005)
            .map(|i| format!(r#"{{"id":{i},"z":true,"a.b":[null,{{"x":"你好"}}]}}"#))
            .collect::<Vec<_>>()
            .join("\n");
        run(text.as_bytes(), "jsonl", |d| {
            assert_eq!(
                d.index.as_ref().unwrap().metadata().unwrap().len(),
                2005 * 4
            );
            let page = d
                .page(&[], 0, Some(&json!(2004)), 100, false, true)
                .unwrap();
            assert_eq!(page["start"], 2000);
            assert_eq!(page["items"][4]["key"], 2004);
            assert_eq!(page["items"][4]["path"], json!([2004]));
            assert_eq!(
                d.text(&[json!(2004), json!("a.b"), json!(1), json!("x")], true)
                    .unwrap(),
                "你好"
            );
            let fields = d.page(&[json!(2004)], 0, None, 100, false, true).unwrap();
            assert_eq!(fields["items"][0]["key"], "id");
            assert_eq!(fields["items"][1]["key"], "z");
            assert_eq!(d.page(&[], 0, None, 100, true, true).unwrap()["total"], 1);
            assert_eq!(d.text(&[json!("id")], false).unwrap(), "0");
        });
    }
    #[test]
    fn jsonl_mixed_long_records_keep_nested_paths_and_cleanup_both_files() {
        let long = json!({"text":"中文".repeat(20000),"nested":[{"ok":true}]}).to_string();
        let (p, i) = fixture(
            format!("{{\"small\":1}}\n{long}\nfalse").as_bytes(),
            "jsonl",
        );
        let nodes = i.with_extension("nodes");
        let mut d = Indexed::open(
            p.to_str().unwrap(),
            i.clone(),
            &AtomicBool::new(false),
            &|_| {},
        )
        .unwrap();
        assert_eq!(i.metadata().unwrap().len(), 12);
        assert!(nodes.exists());
        let info = d.info(true, false).unwrap();
        assert_eq!(info["root"]["childCount"], 3);
        let expected_bytes: u64 = [&i, &nodes]
            .into_iter()
            .flat_map(|base| {
                ["", ".children", ".branches", ".keys"].map(|part| sidecar(base, part))
            })
            .filter_map(|path| path.metadata().ok())
            .map(|metadata| metadata.len())
            .sum();
        assert_eq!(info["indexBytes"], expected_bytes);
        assert_eq!(
            d.text(&[json!(1), json!("nested"), json!(0), json!("ok")], true)
                .unwrap(),
            "true"
        );
        let page = d.page(&[json!(1)], 0, None, 100, false, true).unwrap();
        assert_eq!(page["items"][0]["path"], json!([1, "text"]));
        assert_eq!(page["items"][0]["truncated"], true);
        let root: Value = serde_json::from_str(&d.text(&[], true).unwrap()).unwrap();
        assert_eq!(root.as_array().unwrap().len(), 3);
        drop(d);
        assert!(!i.exists());
        assert!(!nodes.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn jsonl_long_bad_and_blank_lines_do_not_drop_following_records() {
        let text = format!(
            "{{\"ok\":1}}\n{}\n#{}\n\"{}\n{{\"ok\":2}}",
            " ".repeat(70000),
            "comment".repeat(12000),
            "bad".repeat(30000)
        );
        run(text.as_bytes(), "jsonl", |d| {
            let info = d.info(true, false).unwrap();
            assert_eq!(info["records"], 2);
            assert_eq!(info["badCount"], 1);
            assert_eq!(info["commentCount"], 1);
            assert_eq!(d.text(&[json!(1), json!("ok")], true).unwrap(), "2");
            assert!(d.info(true, true).is_err());
        });
    }
    #[test]
    fn jsonl_fast_boundary_and_large_strings_preserve_utf8_preview() {
        let small = serde_json::to_string(&"x".repeat(65534)).unwrap();
        let large = serde_json::to_string(&"x".repeat(65535)).unwrap();
        assert_eq!(small.len(), 65536);
        assert_eq!(large.len(), 65537);
        run(
            format!("{small}\n{large}\n\"\\uD800\"\n{{\"tail\":true}}").as_bytes(),
            "jsonl",
            |d| {
                assert_eq!(d.info(true, false).unwrap()["records"], 3);
                assert_eq!(d.info(true, false).unwrap()["badCount"], 1);
                assert_eq!(d.text(&[json!(0)], true).unwrap().len(), 65534);
                assert_eq!(d.text(&[json!(1)], true).unwrap().len(), 65535);
                assert_eq!(d.text(&[json!(2), json!("tail")], true).unwrap(), "true");
            },
        );
    }
    #[test]
    fn jsonl_single_roots_fallback_and_duplicate_fields_match_memory_semantics() {
        for (input, kind, text) in [
            ("false", "boolean", "false"),
            ("null", "null", "null"),
            ("\"hello\\nworld\"", "string", "hello\nworld"),
            ("1e+4", "number", "1e+4"),
        ] {
            run(input.as_bytes(), "jsonl", |d| {
                assert_eq!(d.info(true, false).unwrap()["root"]["type"], kind);
                assert_eq!(d.text(&[], true).unwrap(), text);
            });
        }
        run(b"{\"x\":1,\"x\":2}\n{\"x\":3}", "txt", |d| {
            assert_eq!(d.info(true, false).unwrap()["kind"], "jsonl");
            assert_eq!(d.index.as_ref().unwrap().metadata().unwrap().len(), 8);
            assert_eq!(d.text(&[json!(0), json!("x")], true).unwrap(), "2");
        });
    }
    #[test]
    fn jsonl_cancellation_and_file_changes_reject_stale_reads() {
        let text = "{\"x\":1}\n".repeat(100000);
        let (p, i) = fixture(text.as_bytes(), "jsonl");
        let cancel = AtomicBool::new(false);
        assert!(
            Indexed::open(p.to_str().unwrap(), i.clone(), &cancel, &|bytes| {
                if bytes > 256 * 1024 {
                    cancel.store(true, Ordering::Relaxed);
                }
            })
            .is_err()
        );
        assert!(!i.exists());
        assert!(!i.with_extension("nodes").exists());
        let mut d = Indexed::open(
            p.to_str().unwrap(),
            i.clone(),
            &AtomicBool::new(false),
            &|_| {},
        )
        .unwrap();
        d.text(&[json!(0), json!("x")], true).unwrap();
        std::fs::write(&p, b"null").unwrap();
        assert!(d.text(&[json!(0), json!("x")], true).is_err());
        drop(d);
        assert!(!i.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    fn cancellation_during_scanning_removes_partial_index() {
        let (p, i) = fixture(
            format!("\"{}\"", "x".repeat(1024 * 1024)).as_bytes(),
            "json",
        );
        let cancel = AtomicBool::new(false);
        let result = Indexed::open(p.to_str().unwrap(), i.clone(), &cancel, &|bytes| {
            if bytes > 256 * 1024 {
                cancel.store(true, Ordering::Relaxed);
            }
        });
        assert!(result.is_err());
        assert!(!i.exists());
        std::fs::remove_file(p).unwrap();
    }
    #[test]
    #[ignore = "32 MiB+ disk integration test; run explicitly"]
    fn large_document_disk_integration() {
        for ext in ["json", "jsonl"] {
            let (p, i) = fixture(b"", ext);
            let mut file = File::create(&p).unwrap();
            if ext == "json" {
                file.write_all(b"[").unwrap();
            }
            let record = serde_json::to_vec(&json!({"text":"中文".repeat(6000)})).unwrap();
            for n in 0..1000 {
                if ext == "json" && n > 0 {
                    file.write_all(b",").unwrap();
                }
                file.write_all(&record).unwrap();
                if ext == "jsonl" {
                    file.write_all(b"\n").unwrap();
                }
            }
            if ext == "json" {
                file.write_all(b"]").unwrap();
            }
            drop(file);
            assert!(p.metadata().unwrap().len() > 32 * 1024 * 1024);
            let start = std::time::Instant::now();
            let mut d = Indexed::open(
                p.to_str().unwrap(),
                i.clone(),
                &AtomicBool::new(false),
                &|_| {},
            )
            .unwrap();
            assert_eq!(d.info(true, false).unwrap()["root"]["childCount"], 1000);
            let page = d.page(&[], 900, None, 100, false, true).unwrap();
            assert_eq!(page["items"].as_array().unwrap().len(), 100);
            assert_eq!(
                d.page(&[json!(999)], 0, None, 100, false, true).unwrap()["items"][0]["truncated"],
                true
            );
            eprintln!(
                "{ext}: {} bytes, index {} bytes, elapsed {:?}",
                p.metadata().unwrap().len(),
                i.metadata().unwrap().len(),
                start.elapsed()
            );
            drop(d);
            assert!(!i.exists());
            std::fs::remove_file(p).unwrap();
        }
    }
}
