use crate::native_error::NativeError;
use std::{
    ffi::OsString,
    fs::File,
    io::{BufRead, BufReader, Read},
    path::Path,
};

pub const MAX_FILE_BYTES: u64 = 256 * 1024 * 1024;
pub(crate) const DOCUMENT_PREFIX_BYTES: usize = 4096;

pub(crate) fn check_document_prefix(bytes: &[u8]) -> Result<(), NativeError> {
    if bytes.starts_with(b"\xff\xfe") || bytes.starts_with(b"\xfe\xff") {
        return Err(NativeError::localized(
            "The file uses UTF-16. Convert it to UTF-8 before opening it.",
            "文件使用 UTF-16 编码，请转换为 UTF-8 后打开",
        ));
    }
    let signatures: &[&[u8]] = &[
        b"\xff\xd8\xff",
        b"\x89PNG",
        b"PK\x03\x04",
        b"PK\x05\x06",
        b"%PDF-",
    ];
    if bytes.contains(&0)
        || signatures
            .iter()
            .any(|signature| bytes.starts_with(signature))
    {
        return Err(NativeError::localized(
            "The file appears to contain binary data and cannot be opened as JSON or JSONL.",
            "文件内容疑似二进制数据，无法作为 JSON 或 JSONL 打开",
        ));
    }
    // A code point may straddle the end of the prefix. Only reject a definite error.
    if std::str::from_utf8(bytes).is_err_and(|error| error.error_len().is_some()) {
        return Err(NativeError::localized(
            "The file is not valid UTF-8",
            "文件不是有效 UTF-8",
        ));
    }
    Ok(())
}

pub fn save_document(path: &str, text: &str, expected: &str) -> Result<(), NativeError> {
    if expected.len() as u64 > MAX_FILE_BYTES {
        return Err(NativeError::localized(
            "Cannot save a file larger than 256 MiB",
            "文件超过 256 MiB，无法保存",
        ));
    }
    write_document(path, text, Some(expected))
}

pub fn save_document_copy(path: &str, text: &str) -> Result<(), NativeError> {
    write_document(path, text, None)
}

fn write_document(path: &str, text: &str, expected: Option<&str>) -> Result<(), NativeError> {
    use std::io::Write;
    if text.len() as u64 > MAX_FILE_BYTES {
        return Err(NativeError::localized(
            "Cannot save a file larger than 256 MiB",
            "文件超过 256 MiB，无法保存",
        ));
    }
    validate_local_path(path)?;
    let requested = Path::new(path);
    let (path, permissions) =
        match requested.canonicalize() {
            Ok(path) => {
                validate_local_path(&path.to_string_lossy())?;
                let metadata = std::fs::metadata(&path).map_err(|e| e.to_string())?;
                if !metadata.is_file() || metadata.permissions().readonly() {
                    return Err(NativeError::localized(
                        "Cannot save: the destination is read-only or is not a regular file",
                        "文件为只读或不是普通文件，无法保存",
                    ));
                }
                (path, Some(metadata.permissions()))
            }
            Err(error) if expected.is_none() && error.kind() == std::io::ErrorKind::NotFound => {
                let parent = requested
                    .parent()
                    .filter(|p| !p.as_os_str().is_empty())
                    .unwrap_or(Path::new("."));
                let parent = parent.canonicalize().map_err(|e| e.to_string())?;
                validate_local_path(&parent.to_string_lossy())?;
                (
                    parent.join(requested.file_name().ok_or_else(|| {
                        NativeError::localized("Invalid file name", "无效的文件名")
                    })?),
                    None,
                )
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(NativeError::file_io(error));
            }
            Err(error) => {
                return Err(NativeError::localized(
                    format!("Could not save the file: {error}"),
                    format!("无法保存文件：{error}"),
                ))
            }
        };
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let temporary = path.with_file_name(format!(
        ".json-atlas-save-{}-{stamp}.tmp",
        std::process::id()
    ));
    let mut output = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|e| {
            NativeError::localized(
                format!("Could not create a temporary file: {e}"),
                format!("无法创建保存临时文件：{e}"),
            )
        })?;
    let result = (|| {
        output
            .write_all(text.as_bytes())
            .map_err(|e| e.to_string())?;
        #[cfg(not(windows))]
        if let Some(permissions) = &permissions {
            output
                .set_permissions(permissions.clone())
                .map_err(|e| e.to_string())?;
        }
        output.sync_all().map_err(|e| e.to_string())?;
        drop(output);
        // Leave only the replacement itself after the content check. The
        // handle denies concurrent writers on Windows and stays open until it completes.
        let _original = expected
            .map(|expected| check_original(&path, expected))
            .transpose()?;
        if permissions.is_some() {
            replace_document(&path, &temporary)
        } else {
            // Publish without replacing a file created after the dialog.
            publish_document(&path, &temporary)
        }
    })();
    if result.is_err() || permissions.is_none() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

fn check_original(path: &Path, expected: &str) -> Result<File, NativeError> {
    let mut options = std::fs::OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(1 | 4);
    }
    let changed = NativeError::localized("Another program modified the file. Reopen it or save a copy to avoid overwriting external changes", "文件已被其他程序修改，请重新打开或另存为，避免覆盖外部修改");
    let mut original = options.open(path).map_err(|e| {
        NativeError::localized(
            format!("Could not verify the original file: {e}"),
            format!("无法核对原文件：{e}"),
        )
    })?;
    if original.metadata().map_err(|e| e.to_string())?.len() != expected.len() as u64 {
        return Err(changed);
    }
    let mut buffer = [0u8; 64 * 1024];
    for chunk in expected.as_bytes().chunks(buffer.len()) {
        original
            .read_exact(&mut buffer[..chunk.len()])
            .map_err(|e| {
                NativeError::localized(
                    format!("Could not verify the original file: {e}"),
                    format!("无法核对原文件：{e}"),
                )
            })?;
        if &buffer[..chunk.len()] != chunk {
            return Err(changed);
        }
    }
    if original.read(&mut buffer[..1]).map_err(|e| e.to_string())? != 0 {
        return Err(changed);
    }
    Ok(original)
}

#[cfg(not(windows))]
fn replace_document(path: &Path, temporary: &Path) -> Result<(), NativeError> {
    std::fs::rename(temporary, path).map_err(NativeError::from_display)
}

#[cfg(windows)]
fn replace_document(path: &Path, temporary: &Path) -> Result<(), NativeError> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn ReplaceFileW(
            replaced: *const u16,
            replacement: *const u16,
            backup: *const u16,
            flags: u32,
            exclude: *mut std::ffi::c_void,
            reserved: *mut std::ffi::c_void,
        ) -> i32;
    }
    let destination: Vec<_> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let replacement: Vec<_> = temporary.as_os_str().encode_wide().chain(Some(0)).collect();
    if unsafe {
        ReplaceFileW(
            destination.as_ptr(),
            replacement.as_ptr(),
            std::ptr::null(),
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } == 0
    {
        return Err({
            let error = std::io::Error::last_os_error();
            NativeError::localized(
                format!("Could not save the file: {error}"),
                format!("保存失败：{error}"),
            )
        });
    }
    Ok(())
}

#[cfg(not(windows))]
fn publish_document(path: &Path, temporary: &Path) -> Result<(), NativeError> {
    std::fs::hard_link(temporary, path).map_err(|e| {
        NativeError::localized(
            format!("Could not create the destination file: {e}"),
            format!("无法创建目标文件：{e}"),
        )
    })
}

#[cfg(windows)]
fn publish_document(path: &Path, temporary: &Path) -> Result<(), NativeError> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileW(existing: *const u16, new: *const u16) -> i32;
    }
    let source: Vec<_> = temporary.as_os_str().encode_wide().chain(Some(0)).collect();
    let destination: Vec<_> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    if unsafe { MoveFileW(source.as_ptr(), destination.as_ptr()) } == 0 {
        return Err({
            let error = std::io::Error::last_os_error();
            NativeError::localized(
                format!("Could not create the destination file: {error}"),
                format!("无法创建目标文件：{error}"),
            )
        });
    }
    Ok(())
}

// Check before canonicalize()/metadata(): resolving a UNC path can itself contact SMB.
pub fn validate_local_path(path: &str) -> Result<(), NativeError> {
    let normalized = path.replace('/', "\\");
    let plain = normalized.strip_prefix(r"\\?\").unwrap_or(&normalized);
    if normalized.starts_with(r"\\") && !normalized.starts_with(r"\\?\")
        || normalized.starts_with(r"\\?\")
            && !(plain
                .as_bytes()
                .first()
                .is_some_and(u8::is_ascii_alphabetic)
                && plain.as_bytes().get(1) == Some(&b':')
                && plain.as_bytes().get(2) == Some(&b'\\'))
        || plain.to_ascii_uppercase().starts_with("UNC\\")
        || plain.starts_with(r"\??\")
    {
        return Err(NativeError::localized(
            "Only local disk files are supported to avoid unexpected network access",
            "为避免意外访问网络，仅支持本地磁盘文件",
        ));
    }
    #[cfg(windows)]
    if plain.as_bytes().get(1) == Some(&b':') {
        // Mapped network drives do not have a UNC prefix.
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn GetDriveTypeW(root: *const u16) -> u32;
        }
        let root: Vec<u16> = format!("{}\\", &plain[..2])
            .encode_utf16()
            .chain(Some(0))
            .collect();
        if unsafe { GetDriveTypeW(root.as_ptr()) } == 4 {
            return Err(NativeError::localized(
                "Mapped network drives are unsupported to avoid unexpected network access",
                "为避免意外访问网络，不支持映射的网络磁盘",
            ));
        }
    }
    Ok(())
}

pub fn copy_name(name: &str) -> String {
    let leaf = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let mut units = 0;
    let clean: String = leaf
        .chars()
        .filter(|c| !c.is_control() && !"<>:\"|?*".contains(*c))
        .take_while(|c| {
            units += c.len_utf16();
            units <= 180
        })
        .collect();
    let clean = clean.trim().trim_matches('.').trim();
    // Windows 的设备名匹配会忽略扩展名前的尾部空格，"CON .json" 仍等价于 CON。
    let stem = clean
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end_matches(' ')
        .to_ascii_uppercase();
    if clean.is_empty()
        || [
            "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
            "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
        ]
        .contains(&stem.as_str())
    {
        "document-edited.json".into()
    } else {
        clean.into()
    }
}

pub fn argument_paths(
    args: impl IntoIterator<Item = impl Into<OsString>>,
    cwd: &Path,
) -> Vec<String> {
    let mut positional = false;
    args.into_iter()
        .filter_map(|arg| {
            let arg: OsString = arg.into();
            if !positional && arg == "--" {
                positional = true;
                return None;
            }
            if !positional && arg.to_string_lossy().starts_with('-') {
                return None;
            }
            let path = cwd.join(arg);
            Some(path.to_string_lossy().into_owned())
        })
        .collect()
}

#[cfg(any(target_os = "macos", test))]
pub fn file_url_paths(urls: impl IntoIterator<Item = tauri::Url>) -> Vec<String> {
    urls.into_iter()
        .filter(|url| url.scheme() == "file" && url.host_str().is_none())
        .filter_map(|url| url.to_file_path().ok())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

// canonicalize() 在 Windows 上返回 \\?\ 逐字路径。它能正常读写，但会出现在
// 界面提示与本地存储里，所以对外只使用去掉前缀的常见写法。
pub fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        text.into_owned()
    }
}

pub fn read_document(path: &str, max_bytes: u64) -> Result<Vec<u8>, NativeError> {
    let max_bytes = max_bytes.min(MAX_FILE_BYTES);
    validate_local_path(path)?;
    let path = std::fs::canonicalize(path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            return NativeError::file_io(e);
        }
        NativeError::localized(
            format!("Could not open the file: {e}"),
            format!("无法打开文件：{e}"),
        )
    })?;
    validate_local_path(&path.to_string_lossy())?;
    let metadata = std::fs::metadata(&path).map_err(NativeError::file_io)?;
    if !metadata.is_file() {
        return Err(NativeError::localized(
            "Choose a file instead of a directory",
            "请选择文件，不能打开目录",
        ));
    }
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !["json", "jsonl", "ndjson", "jsonlines", "txt"].contains(&extension.as_str()) {
        return Err(NativeError::localized(
            "Only JSON, JSONL, NDJSON, JSONLines and TXT files are supported",
            "只支持 JSON / JSONL / NDJSON / JSONLines / TXT 文件",
        ));
    }
    if metadata.len() > max_bytes {
        return Err(NativeError::localized(
            "The file exceeds the memory limit. Reopen it to use disk indexing",
            "文件已超过内存读取阈值，请重新打开以使用磁盘索引",
        ));
    }
    let file = File::open(&path).map_err(NativeError::file_io)?;
    let mut file = BufReader::with_capacity(DOCUMENT_PREFIX_BYTES, file);
    check_document_prefix(file.fill_buf().map_err(NativeError::file_io)?)?;
    // Bound the read even if another process grows the file after metadata().
    let mut bytes = Vec::new();
    file.take(max_bytes + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max_bytes {
        return Err(NativeError::localized(
            "The file exceeded the memory limit while being read. Reopen it to use disk indexing",
            "文件读取期间超过内存读取阈值，请重新打开以使用磁盘索引",
        ));
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saving_replaces_complete_content_and_rejects_external_changes() {
        let directory = std::env::temp_dir().join(format!(
            "json-atlas-save-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&directory).unwrap();
        let path = directory.join("sample.json");
        std::fs::write(&path, "{\"old\":1}").unwrap();
        save_document(path.to_str().unwrap(), "{\"new\":2}", "{\"old\":1}").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"new\":2}");
        assert!(save_document(path.to_str().unwrap(), "{}", "{\"old\":1}")
            .unwrap_err()
            .message
            .contains("Another program"));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{\"new\":2}");
        assert_eq!(std::fs::read_dir(&directory).unwrap().count(), 1);
        save_document(path.to_str().unwrap(), "{}", "{\"new\":2}").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{}");
        let copy = directory.join("copy.json");
        save_document_copy(copy.to_str().unwrap(), "{\"copy\":1}").unwrap();
        assert_eq!(std::fs::read_to_string(&copy).unwrap(), "{\"copy\":1}");
        save_document_copy(copy.to_str().unwrap(), "{}").unwrap();
        assert_eq!(std::fs::read_to_string(&copy).unwrap(), "{}");
        assert_eq!(std::fs::read_dir(&directory).unwrap().count(), 2);
        std::fs::remove_file(&copy).unwrap();
        std::fs::remove_file(&path).unwrap();
        std::fs::remove_dir(&directory).unwrap();
    }

    #[test]
    fn suggested_copy_names_are_basenames_and_arguments_skip_options() {
        assert_eq!(copy_name(r"C:\private\sample.json"), "sample.json");
        assert_eq!(copy_name("../../CON.json"), "document-edited.json");
        assert_eq!(copy_name(&"😀".repeat(180)).encode_utf16().count(), 180);
        assert_eq!(copy_name("CON .json"), "document-edited.json");
        assert_eq!(copy_name("lpt9 .txt"), "document-edited.json");
        assert_eq!(copy_name("CONSOLE .json"), "CONSOLE .json");
        assert_eq!(copy_name("bad\nname?.json"), "badname.json");
        let paths = argument_paths(["--help", "--", "-sample.json"], Path::new("C:\\data"));
        assert_eq!(paths.len(), 1);
        assert!(paths[0].ends_with("-sample.json"));
    }

    #[test]
    fn network_and_device_paths_are_rejected_without_accessing_them() {
        for path in [
            r"\\server\share\a.json",
            "//server/share/a.json",
            r"\\?\UNC\server\share\a.json",
            r"\\.\pipe\a",
            r"\??\UNC\server\a",
        ] {
            assert!(validate_local_path(path).is_err(), "{path}");
        }
        assert!(validate_local_path(r"C:\data\sample.json").is_ok());
        assert!(validate_local_path(r"\\?\C:\data\sample.json").is_ok());
    }

    #[test]
    fn arguments_preserve_spaces_unicode_and_resolve_relative_paths() {
        let cwd = std::env::temp_dir().join("数据目录");
        let absolute = std::env::temp_dir().join("其他").join("样本.json");
        let paths = argument_paths(
            [
                "--".into(),
                "样本 文件.JSON".into(),
                absolute.clone().into_os_string(),
            ],
            &cwd,
        );
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[0], cwd.join("样本 文件.JSON").to_string_lossy());
        assert_eq!(paths[1], absolute.to_string_lossy());
    }

    #[test]
    fn finder_open_paths_decode_names_and_ignore_remote_urls() {
        let directory = std::env::temp_dir();
        let first = directory.join("测试 文件 #1.json");
        let second = directory.join("-sample.jsonl");
        let paths = file_url_paths([
            tauri::Url::from_file_path(&first).unwrap(),
            tauri::Url::parse("https://example.com/test.json").unwrap(),
            tauri::Url::parse("file://example.com/test.json").unwrap(),
            tauri::Url::from_file_path(&second).unwrap(),
        ]);
        assert_eq!(paths, [first.to_string_lossy(), second.to_string_lossy()]);
    }

    #[test]
    fn reads_canonical_path_and_rejects_other_file_types() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/sample.json");
        let doc = read_document(path.to_str().unwrap(), MAX_FILE_BYTES).unwrap();
        let size = doc.len() as u64;
        assert!(read_document(path.to_str().unwrap(), size - 1).is_err());
        assert!(read_document(path.to_str().unwrap(), size).is_ok());
        assert!(String::from_utf8(doc).unwrap().contains("JSON Atlas"));
        let unsupported = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
        assert!(read_document(unsupported.to_str().unwrap(), MAX_FILE_BYTES).is_err());
        assert!(read_document("missing.json", MAX_FILE_BYTES).is_err());
    }

    #[test]
    fn displayed_paths_drop_the_windows_verbatim_prefix() {
        assert_eq!(
            display_path(Path::new(r"\\?\D:\数据 目录\样本.json")),
            r"D:\数据 目录\样本.json"
        );
        assert_eq!(
            display_path(Path::new(r"\\?\UNC\server\share\a.json")),
            r"\\server\share\a.json"
        );
        assert_eq!(
            display_path(Path::new(r"D:\plain\a.json")),
            r"D:\plain\a.json"
        );
    }

    #[test]
    fn directories_are_rejected_before_the_extension_check() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"));
        let error = read_document(dir.to_str().unwrap(), MAX_FILE_BYTES).unwrap_err();
        assert!(error.message.contains("directory"), "{error}");
    }
}
