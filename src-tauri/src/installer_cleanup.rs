//! Installer and command-line cleanup before WebView/single-instance startup.
use crate::{cache_directory, documents};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

const APP_ID: &str = "io.hopecat.jsonatlas";

fn data_directory(base: &Path) -> Result<PathBuf, String> {
    if !base.is_absolute() || base.parent().is_none() {
        return Err("无法确定当前用户的应用数据目录".into());
    }
    Ok(base.join(APP_ID))
}

fn app_directory_exists(path: &Path) -> Result<bool, String> {
    // Do not traverse a redirected app directory or delete arbitrary locations.
    if path.file_name() != Some(std::ffi::OsStr::new(APP_ID)) {
        return Err("拒绝清理非应用目录".into());
    }
    match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(e) => return Err(e.to_string()),
        Ok(metadata) => {
            if !metadata.is_dir() || cache_directory::is_redirected(&metadata) {
                return Err("应用数据目录不是普通目录".into());
            }
        }
    }
    Ok(true)
}

fn remove_data(path: &Path) -> Result<(), String> {
    if app_directory_exists(path)? {
        fs::remove_dir_all(path).map_err(|e| format!("无法清理 {}：{e}", path.display()))?;
    }
    Ok(())
}

fn clear_index_root(root: &Path) -> Result<(), String> {
    match fs::symlink_metadata(root) {
        Ok(metadata) if metadata.is_dir() && !cache_directory::is_redirected(&metadata) => {}
        Ok(_) => return Err("拒绝清理不是普通目录的索引缓存".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.to_string()),
    }
    cache_directory::clean(root, &[], &[]).map_err(|error| error.to_string())?;
    match fs::remove_dir(root) {
        Ok(()) => Ok(()),
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::DirectoryNotEmpty
            ) =>
        {
            Ok(())
        }
        Err(error) => Err(format!("无法清理 {}：{error}", root.display())),
    }
}

fn clear_index_caches(local: &Path, roaming: &Path) -> Result<(), String> {
    app_directory_exists(local)?;
    app_directory_exists(roaming)?;
    let default = local.join("indexes");
    let config = roaming.join(cache_directory::CONFIG_NAME);
    match fs::symlink_metadata(&config) {
        Ok(metadata) if metadata.is_file() && !cache_directory::is_redirected(&metadata) => {}
        Ok(_) => return Err("拒绝读取链接形式的索引缓存设置".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => return clear_index_root(&default),
        Err(error) => return Err(error.to_string()),
    }

    // The path was persisted by the app before the installer touched AppData.
    // Treat it as configuration, never as permission to recursively delete a path.
    let custom = cache_directory::location(&config, &default).map_err(|error| error.to_string())?;
    documents::validate_local_path(&custom.to_string_lossy()).map_err(|error| error.to_string())?;
    if !custom.is_absolute()
        || custom.file_name() != Some(std::ffi::OsStr::new(cache_directory::CUSTOM_DIRECTORY_NAME))
        || custom
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
    {
        return Err("拒绝清理非 JSON Atlas 自定义索引目录".into());
    }
    for directory in custom.ancestors().filter(|path| path.has_root()) {
        match fs::symlink_metadata(directory) {
            Ok(metadata) if metadata.is_dir() && !cache_directory::is_redirected(&metadata) => {}
            Ok(_) => return Err(format!("缓存路径包含链接或非目录：{}", directory.display())),
            Err(error)
                if error.kind() == io::ErrorKind::NotFound
                    && directory.parent().is_some_and(Path::has_root) => {}
            Err(error) => return Err(format!("无法访问缓存路径 {}：{error}", directory.display())),
        }
    }
    clear_index_root(&custom)?;
    clear_index_root(&default)
}

pub fn run() -> Option<i32> {
    let mut args = std::env::args_os().skip(1);
    let command = args.next()?;
    #[cfg(target_os = "linux")]
    if command == "--clean-index-cache" {
        return Some(exit_status(if args.next().is_none() {
            linux_cleanup()
        } else {
            Err("Usage: json-atlas --clean-index-cache".into())
        }));
    }
    if command != "--msi-cleanup" {
        return None;
    }
    let mode = args.next();
    if args.next().is_some() {
        return Some(1);
    }
    let mode = mode.as_deref().and_then(|v| v.to_str()).unwrap_or("");
    if mode != "clear" && mode != "cache-only" {
        return Some(1);
    }
    let result = (|| {
        // Resolve both before removing anything; never enumerate other users.
        let app_data = |key| {
            let base = std::env::var_os(key).ok_or_else(|| format!("缺少 {key}"))?;
            data_directory(Path::new(&base))
        };
        let local = app_data("LOCALAPPDATA")?;
        let roaming = app_data("APPDATA")?;
        clear_index_caches(&local, &roaming)?;
        if mode == "clear" {
            remove_data(&local)?;
            remove_data(&roaming)?;
        }
        Ok::<_, String>(())
    })();
    Some(exit_status(result))
}

#[cfg(target_os = "linux")]
fn linux_cleanup() -> Result<(), String> {
    // Do not run from a root package-manager hook or operate on other accounts.
    if unsafe { libc::geteuid() } == 0 {
        return Err("Run this command as the desktop user without sudo.".into());
    }
    let cache = dirs::cache_dir().ok_or("Could not resolve the user cache directory.")?;
    let config = dirs::config_dir().ok_or("Could not resolve the user config directory.")?;
    clear_index_caches(&data_directory(&cache)?, &data_directory(&config)?)
}

fn exit_status(result: Result<(), String>) -> i32 {
    match result {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("{error}");
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleanup_only_removes_the_scoped_app_directory() {
        let base = std::env::temp_dir().join(format!("atlas-cleanup-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        let app = data_directory(&base).unwrap();
        std::fs::create_dir_all(app.join("EBWebView")).unwrap();
        std::fs::write(app.join("EBWebView/cache"), "test").unwrap();
        let original = base.join("document.json");
        std::fs::write(&original, "{}").unwrap();
        assert!(remove_data(&base).is_err());
        assert!(data_directory(Path::new("relative")).is_err());
        remove_data(&app).unwrap();
        remove_data(&app).unwrap();
        assert_eq!(std::fs::read_to_string(&original).unwrap(), "{}");
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn uninstall_cleans_custom_and_default_indexes_without_deleting_other_files() {
        let base =
            std::env::temp_dir().join(format!("atlas-uninstall-index-{}", std::process::id()));
        let local = data_directory(&base.join("local")).unwrap();
        let roaming = data_directory(&base.join("roaming")).unwrap();
        let custom = base
            .join("elsewhere")
            .join(cache_directory::CUSTOM_DIRECTORY_NAME);
        let entry = custom.join("reopen-v1").join("a".repeat(64));
        let default = local.join("indexes");
        for dir in [&entry, &default, &roaming] {
            fs::create_dir_all(dir).unwrap();
        }
        let custom = fs::canonicalize(custom).unwrap();
        let config = roaming.join(cache_directory::CONFIG_NAME);
        fs::write(&config, serde_json::to_vec(&custom).unwrap()).unwrap();
        fs::write(default.join("12-34-open.idx"), b"temporary index").unwrap();
        fs::write(entry.join("12-34-saved.idx"), b"cached index").unwrap();
        fs::write(entry.join("12-34-saved.idx.children"), b"index sidecar").unwrap();
        fs::write(entry.join("12-34-saved.lease"), b"").unwrap();
        fs::write(entry.join("current.json"), b"cache manifest").unwrap();
        fs::write(custom.join("original.json"), b"{}").unwrap();
        fs::write(roaming.join("preferences.json"), b"{}").unwrap();
        assert!(clear_index_caches(&local, &roaming).is_ok());
        assert!(clear_index_caches(&local, &roaming).is_ok());
        assert!(!default.exists());
        assert!(!entry.exists());
        assert!(config.exists());
        assert!(roaming.join("preferences.json").exists());
        assert_eq!(fs::read(custom.join("original.json")).unwrap(), b"{}");

        // Even a cache-shaped file outside the managed root must be preserved.
        let unsafe_root = base.join("elsewhere");
        let protected = unsafe_root.join("12-34-keep.idx");
        fs::write(&protected, b"keep").unwrap();
        fs::write(&config, serde_json::to_vec(&unsafe_root).unwrap()).unwrap();
        assert!(clear_index_caches(&local, &roaming).is_err());
        assert!(protected.exists());
        fs::remove_dir_all(base).unwrap();
    }
}
