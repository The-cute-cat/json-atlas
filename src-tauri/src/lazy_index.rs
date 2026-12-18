use super::*;

// A virtual root keeps the ordinal table independent of the current page size.
// Only publish a new cursor after the whole batch and its wide branches are ready.
pub(super) struct Cursor {
    pub stack: Vec<(u64, Node)>,
    pub digest: sha2::Sha256,
    pub ids: File,
    pub pos: u64,
    pub nodes: u64,
    pub done: bool,
    pub kind: u64,
}

impl Scanner<'_> {
    // Incomplete containers stay in the checkpoint. Their descendants can
    // already be read, but the wide-branch directory is built in preorder
    // only once the top-level item is complete.
    fn lazy_json(
        &mut self,
        root_kind: u64,
        stack: &mut Vec<(u64, Node)>,
        ids: &mut Vec<u64>,
        count: u64,
    ) -> Result<bool> {
        let resuming = !stack.is_empty();
        let mut remaining = count;
        loop {
            if self.cancel.load(Ordering::Relaxed) {
                return Err(NativeError::localized("Cancelled", "已取消"));
            }
            let parent = stack.last().map_or(root_kind, |(_, n)| n.kind);
            self.space()?;
            let (ks, ke) = if parent == 1 {
                let start = self.pos;
                self.string()?;
                let end = self.pos;
                if end - start > 64 * 1024 {
                    return Err(NativeError::localized(
                        "Field name exceeds 64 KiB",
                        "字段名超过 64 KiB",
                    ));
                }
                self.space()?;
                self.expect(b':')?;
                self.space()?;
                (start, end)
            } else {
                (0, 0)
            };
            let id = self.nodes;
            if let Some((_, n)) = stack.last_mut() {
                n.count += 1;
            } else {
                ids.push(id);
            }
            if matches!(self.peek()?, Some(b'[' | b'{')) {
                if stack.len() >= 128 {
                    return Err(NativeError::localized(
                        "JSON nesting exceeds 128 levels",
                        "JSON 嵌套超过 128 层",
                    ));
                }
                let start = self.pos;
                let kind = if self.byte()? == b'[' { 2 } else { 1 };
                self.nodes += 1;
                stack.push((
                    id,
                    Node {
                        start,
                        kind,
                        ks,
                        ke,
                        ..Default::default()
                    },
                ));
                self.space()?;
                if self.peek()? != Some(if kind == 1 { b'}' } else { b']' }) {
                    continue;
                }
            } else {
                self.value(1 + stack.len(), ks, ke)?;
            }
            loop {
                self.space()?;
                let kind = stack.last().map_or(root_kind, |(_, n)| n.kind);
                if self.peek()? == Some(if kind == 1 { b'}' } else { b']' }) {
                    self.byte()?;
                    let Some((id, mut n)) = stack.pop() else {
                        return Ok(true);
                    };
                    n.end = self.pos;
                    n.next = self.nodes;
                    n.write(self.index, &mut self.buffer, id)?;
                    continue;
                }
                self.expect(b',')?;
                if let Some((_, n)) = stack.last() {
                    // Keep ordinary record objects together even at page size 1.
                    let limit = if n.kind == 1 { count.max(100) } else { count };
                    if n.count % limit == 0 {
                        return Ok(false);
                    }
                } else {
                    remaining -= 1;
                    if resuming || remaining == 0 {
                        return Ok(false);
                    }
                }
                break;
            }
        }
    }

    fn lazy_line(&mut self, strict: bool) -> Result<Option<u64>> {
        self.space()?;
        let head = self.peek()?;
        if matches!(head, None | Some(b'\n')) {
            if head.is_some() {
                self.advance(1)?;
            }
            return Ok(None);
        }
        let start = self.nodes;
        let result = self.value(0, 0, 0).and_then(|id| {
            self.space()?;
            if matches!(self.peek()?, None | Some(b'\n')) {
                Ok(id)
            } else {
                Err(NativeError::localized(
                    "Invalid JSONL record",
                    "JSONL 记录无效",
                ))
            }
        });
        match result {
            Ok(id) => {
                if self.peek()?.is_some() {
                    self.advance(1)?;
                }
                Ok(Some(id))
            }
            Err(error) => {
                if strict || self.io_failed || self.cancel.load(Ordering::Relaxed) {
                    return Err(error);
                }
                self.nodes = start;
                while let Some(b) = self.peek()? {
                    self.advance(1)?;
                    if b == b'\n' {
                        break;
                    }
                }
                Ok(None)
            }
        }
    }
}

impl Indexed {
    pub fn open_lazy(
        path: &str,
        index: PathBuf,
        count: u64,
        strict: bool,
        cancel: &AtomicBool,
    ) -> Result<(Self, Value)> {
        let mut doc = Self::empty(path, index)?;
        Self::check_source_prefix(&mut doc.source)?;
        let ext = doc
            .source_path
            .extension()
            .and_then(|x| x.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if matches!(ext.as_str(), "jsonl" | "ndjson" | "jsonlines") {
            doc.kind = "jsonl".into();
        }
        let ids = OpenOptions::new()
            .read(true)
            .write(true)
            .create_new(true)
            .open(doc.index_path.with_extension("nodes"))
            .map_err(err)?;
        doc.lazy = Some(Cursor {
            stack: Vec::new(),
            digest: Default::default(),
            ids,
            pos: 0,
            nodes: 1,
            done: false,
            kind: 2,
        });
        let info = doc.extend_lazy(count, strict, cancel)?;
        Ok((doc, info))
    }

    pub fn extend_lazy(&mut self, count: u64, strict: bool, cancel: &AtomicBool) -> Result<Value> {
        let before = self.lazy.as_ref().map(|c| c.pos);
        let result = self.scan_page(count, strict, cancel);
        if result.is_err() && self.lazy.as_ref().map(|c| c.pos) == before && before.is_some() {
            // A cancelled scan can already have flushed blocks beyond the
            // committed cursor. Keep the previous checkpoint reopenable.
            let cursor = self.lazy.as_ref().unwrap();
            cursor.ids.set_len(self.records * 8).map_err(err)?;
            self.node_buffer = NodeBuffer::new(self.width);
            let index = self.index.as_ref().unwrap();
            let end = cursor.nodes * self.node_buffer.record();
            if index.metadata().map_err(err)?.len() > end {
                index.set_len(end).map_err(err)?;
            }
            let _ = cache::save_lazy(self);
        }
        result
    }

    fn scan_page(&mut self, count: u64, strict: bool, cancel: &AtomicBool) -> Result<Value> {
        self.check()?;
        if !(1..=MAX_PAGE_ITEMS).contains(&count) {
            return Err(NativeError::localized(
                "Invalid page size",
                "无效的分页参数",
            ));
        }
        let lines = self.kind == "jsonl";
        let c = self
            .lazy
            .as_ref()
            .ok_or_else(|| NativeError::localized("Not a lazy index", "当前不是懒加载模式"))?;
        if c.done {
            return self.info(true, strict);
        }
        let mut source = self.source.try_clone().map_err(err)?;
        source.seek(SeekFrom::Start(c.pos)).map_err(err)?;
        let mut s = Scanner {
            input: BufReader::with_capacity(64 * 1024, source),
            index: self.index.as_mut().unwrap(),
            buffer: NodeBuffer::new(self.width),
            pos: c.pos,
            nodes: c.nodes,
            cancel,
            progress: &|_| {},
            next_progress: 0,
            line_mode: lines,
            io_failed: false,
        };
        let mut kind = c.kind;
        let mut done = false;
        if s.pos == 0 {
            if s.peek()? == Some(0xef) {
                for b in [0xef, 0xbb, 0xbf] {
                    s.expect(b)?;
                }
            }
            if !lines {
                s.space()?;
                kind = match s.peek()? {
                    Some(b'[') => 2,
                    Some(b'{') => 1,
                    _ => {
                        return Err(NativeError::localized(
                            "Lazy loading requires a JSON array, object or JSON Lines file",
                            "懒加载需要 JSON 数组、对象或 JSON Lines 文件，请切换至完整索引",
                        ))
                    }
                };
                s.byte()?;
                s.space()?;
                if s.peek()? == Some(if kind == 1 { b'}' } else { b']' }) {
                    s.byte()?;
                    done = true;
                }
            }
        }
        let mut ids = Vec::new();
        let mut bad = 0;
        let mut comments = 0;
        let mut stack = c.stack.clone();
        if !lines && !done {
            done = s.lazy_json(kind, &mut stack, &mut ids, count)?;
        }
        while lines && ids.len() < count as usize {
            if cancel.load(Ordering::Relaxed) {
                return Err(NativeError::localized("Cancelled", "已取消"));
            }
            s.space()?;
            let head = s.peek()?;
            if head.is_none() {
                break;
            }
            if let Some(id) = s.lazy_line(strict)? {
                ids.push(id);
            } else if matches!(head, Some(b'#' | b'/')) {
                comments += 1;
            } else if head != Some(b'\n') {
                bad += 1;
            }
        }
        if lines {
            done = s.peek()?.is_none();
            if self.records == 0 && ids.is_empty() {
                return Err(NativeError::localized(
                    "No valid records",
                    "JSONL 内没有可解析的记录",
                ));
            }
        } else if done {
            s.space()?;
            if s.peek()?.is_some() {
                return Err(NativeError::localized(
                    "Unexpected trailing data",
                    "根节点后存在多余内容",
                ));
            }
        }
        s.buffer.flush(s.index)?;
        let (pos, nodes) = (s.pos, s.nodes);
        let first = c.stack.first().map_or(c.nodes, |(id, _)| *id);
        let end = stack.first().map_or(nodes, |(id, _)| *id);
        for (_, n) in &mut stack {
            n.next = nodes;
            n.end = pos;
        }
        let digest = cache::hash_range(&self.source_path, c.pos, pos, c.digest.clone(), cancel)?;
        self.check()?;
        let c = self.lazy.as_mut().unwrap();
        c.ids.seek(SeekFrom::Start(self.records * 8)).map_err(err)?;
        let mut writer = BufWriter::new(&mut c.ids);
        for id in &ids {
            writer.write_all(&id.to_le_bytes()).map_err(err)?;
        }
        writer.flush().map_err(err)?;
        drop(writer);
        let branches = self.branch_count;
        if let Err(error) = self.build_children(first, end, cancel) {
            self.branch_count = branches;
            if let Some(file) = &self.branches {
                file.set_len(branches * 24).map_err(err)?;
            }
            return Err(error);
        }
        let c = self.lazy.as_mut().unwrap();
        c.stack = stack;
        c.pos = pos;
        c.digest = digest;
        c.nodes = nodes;
        c.kind = kind;
        c.done = done;
        self.records += ids.len() as u64;
        self.bad += bad;
        self.comments += comments;
        let _ = cache::save_lazy(self);
        self.info(true, strict)
    }
}
