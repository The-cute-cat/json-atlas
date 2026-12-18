#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod cache_directory;
mod documents;
mod indexed;
mod installer_cleanup;
mod menu_theme;
mod native_error;
#[cfg(any(target_os = "linux", test))]
mod release_assets;
mod resource_usage;
mod window;

use native_error::NativeError;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

#[derive(Default)]
struct CacheGate(tauri::async_runtime::RwLock<()>);

fn cache_paths(
    app: &tauri::AppHandle,
) -> Result<(std::path::PathBuf, std::path::PathBuf), NativeError> {
    let config = app
        .path()
        .app_config_dir()
        .map_err(NativeError::from_display)?
        .join(cache_directory::CONFIG_NAME);
    let default = app
        .path()
        .app_cache_dir()
        .map_err(NativeError::from_display)?
        .join("indexes");
    Ok((config, default))
}

#[tauri::command]
async fn resource_usage(
    app: tauri::AppHandle,
    gate: tauri::State<'_, CacheGate>,
) -> Result<resource_usage::ResourceUsage, NativeError> {
    let _guard = gate.0.read().await;
    let (config, default) = cache_paths(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        cache_directory::location(&config, &default).map(|dir| resource_usage::snapshot(&dir))
    })
    .await
    .map_err(NativeError::from_display)?
}

#[tauri::command]
async fn maintain_index_cache(
    app: tauri::AppHandle,
    gate: tauri::State<'_, CacheGate>,
    state: tauri::State<'_, indexed::IndexState>,
    action: String,
    paths: Vec<String>,
    destination: Option<String>,
    policy: Option<cache_directory::CleanupPolicy>,
) -> Result<serde_json::Value, NativeError> {
    let _guard = if action == "prune" {
        let Ok(guard) = gate.0.try_write() else {
            return Ok(serde_json::json!({"busy":true}));
        };
        guard
    } else {
        gate.0.write().await
    };
    let (config, default) = cache_paths(&app)?;
    let active = state.open_index_paths()?;
    tauri::async_runtime::spawn_blocking(move || {
        let dir = cache_directory::location(&config, &default)?;
        match action.as_str() {
            "prune" => {
                let mut listed = paths;
                listed.extend(active.iter().map(|(path, _)| path.to_string_lossy().into_owned()));
                let policy = policy.ok_or_else(|| NativeError::localized("Missing cleanup policy", "缺少清理设置"))?;
                let removed = cache_directory::prune(&dir, &listed, policy)?;
                Ok(serde_json::json!({"removed":removed}))
            }
            "clean" => {
                let mut listed = paths;
                listed.extend(active.iter().map(|(path, _)| path.to_string_lossy().into_owned()));
                let indexes: Vec<_> = active.into_iter().map(|(_, path)| path).collect();
                let removed = cache_directory::clean(&dir, &listed, &indexes)?;
                Ok(serde_json::json!({"removed":removed}))
            }
            "move" if active.is_empty() => {
                let destination = destination.ok_or_else(|| NativeError::localized("No destination selected", "未选择目标目录"))?;
                let (target, remaining) = cache_directory::migrate(&dir, &destination, &config)?;
                Ok(serde_json::json!({"path":documents::display_path(&target),"remaining":remaining}))
            }
            _ => Err(NativeError::localized("The index cache is in use", "索引缓存正在使用")),
        }
    }).await.map_err(NativeError::from_display)?
}

#[tauri::command]
async fn select_index_cache_parent(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, NativeError> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .blocking_pick_folder()
            .map(|path| {
                path.into_path()
                    .map(|p| p.to_string_lossy().into_owned())
                    .map_err(NativeError::from_display)
            })
            .transpose()
    })
    .await
    .map_err(NativeError::from_display)?
}

#[tauri::command]
async fn indexed_document(
    app: tauri::AppHandle,
    gate: tauri::State<'_, CacheGate>,
    state: tauri::State<'_, indexed::IndexState>,
    op: String,
    id: String,
    path: Option<String>,
    args: Option<serde_json::Value>,
) -> Result<serde_json::Value, NativeError> {
    use serde_json::json;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };
    if id.is_empty()
        || id.len() > 100
        || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err(NativeError::localized(
            "Invalid document ID",
            "无效的文档标识",
        ));
    }
    let args = args.unwrap_or_else(|| json!({}));
    if op == "stat" {
        let path =
            path.ok_or_else(|| NativeError::localized("Missing file path", "缺少文件路径"))?;
        return tauri::async_runtime::spawn_blocking(move || indexed::stat(&path))
            .await
            .map_err(|e| e.to_string())?;
    }
    let _guard = gate.0.read().await;
    if op == "cancel" || op == "close" {
        let mut jobs = state.jobs.lock().map_err(|e| e.to_string())?;
        if let Some(cancel) = jobs.remove(&id) {
            cancel.store(true, Ordering::Relaxed);
        }
        state.close_session(&id, args["forget"].as_bool().unwrap_or(false))?;
        return Ok(json!(null));
    }
    if op == "searchCancel" {
        state.cancel_search(
            &id,
            args["searchId"]
                .as_str()
                .ok_or_else(|| NativeError::localized("Missing search ID", "缺少搜索标识"))?,
        )?;
        return Ok(json!(null));
    }
    if op == "extend" {
        let job = state.begin_search(&id, "lazy-page")?;
        return tauri::async_runtime::spawn_blocking(move || {
            let mut doc = job.doc.lock().map_err(|e| e.to_string())?;
            doc.extend_lazy(
                args["count"].as_u64().unwrap_or(0),
                args["strict"].as_bool().unwrap_or(false),
                &job.cancel,
            )
        })
        .await
        .map_err(NativeError::from_display)?;
    }
    if op == "search" {
        let options: indexed::native_search::Options =
            serde_json::from_value(args).map_err(|e| e.to_string())?;
        let lease = state.begin_search(&id, &options.search_id)?;
        let original = lease.doc.clone();
        let cancel = lease.cancel.clone();
        let result = tauri::async_runtime::spawn_blocking(move || {
            let mut snapshot = original.lock().map_err(|e| e.to_string())?.search_copy()?;
            let result = snapshot.native_search(&options, &cancel);
            drop(snapshot);
            drop(original);
            result
        })
        .await
        .map_err(|e| e.to_string())?;
        if lease.cancel.load(Ordering::Relaxed) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        return result;
    }
    if op == "open" {
        let path =
            path.ok_or_else(|| NativeError::localized("Missing file path", "缺少文件路径"))?;
        let (config, default) = cache_paths(&app)?;
        let cancel = Arc::new(AtomicBool::new(false));
        {
            let mut jobs = state.jobs.lock().map_err(|e| e.to_string())?;
            if jobs.contains_key(&id)
                || state
                    .sessions
                    .lock()
                    .map_err(|e| e.to_string())?
                    .contains_key(&id)
            {
                return Err(NativeError::localized(
                    "The document ID is already in use",
                    "文档标识已存在",
                ));
            }
            jobs.insert(id.clone(), cancel.clone());
        }
        let id_for_job = id.clone();
        let emitter = app.clone();
        let job_cancel = cancel.clone();
        let wrap = args["wrap"].as_bool().unwrap_or(true);
        let strict = args["strict"].as_bool().unwrap_or(false);
        let reuse = args["reuse"].as_bool().unwrap_or(true);
        let verify_first = args["verifyFirst"].as_bool().unwrap_or(false);
        let result = tauri::async_runtime::spawn_blocking(move || {
            use std::{
                cell::Cell,
                time::{Duration, Instant},
            };
            indexed::stat(&path)?;
            let dir = cache_directory::location(&config, &default)?;
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos();
            let last_progress = Cell::new(None);
            let total_bytes = std::fs::metadata(&path).ok().map(|metadata| metadata.len());
            if let Some(count) = args["lazyPage"].as_u64() {
                let generation = format!("{}-{stamp}-{id_for_job}", std::process::id());
                return indexed::cache::open_lazy(
                    &path,
                    &dir,
                    &generation,
                    count,
                    strict,
                    reuse,
                    &job_cancel,
                );
            }
            indexed::cache::open(
                &path,
                &dir,
                &format!("{}-{stamp}-{id_for_job}", std::process::id()),
                &job_cancel,
                &|bytes| {
                    let Some(bytes) = bytes else {
                        last_progress.set(None);
                        let _ = emitter
                            .emit("index-progress", json!({"id":id_for_job,"phase":"verify"}));
                        return;
                    };
                    let now = Instant::now();
                    if total_bytes != Some(bytes)
                        && last_progress.get().is_some_and(|last| {
                            now.duration_since(last) < Duration::from_millis(125)
                        })
                    {
                        return;
                    }
                    last_progress.set(Some(now));
                    let _ = emitter.emit("index-progress", json!({"id":id_for_job,"bytes":bytes}));
                },
                indexed::cache::Options {
                    wrap,
                    strict,
                    reuse,
                    verify_first,
                },
            )
        })
        .await
        .map_err(NativeError::from_display)
        .and_then(|r| r);
        let mut jobs = state.jobs.lock().map_err(|e| e.to_string())?;
        if !jobs.get(&id).is_some_and(|job| Arc::ptr_eq(job, &cancel)) {
            return Err(NativeError::localized("Cancelled", "已取消"));
        }
        jobs.remove(&id);
        let (doc, info) = result?;
        state
            .sessions
            .lock()
            .map_err(|e| e.to_string())?
            .insert(id, Arc::new(Mutex::new(doc)));
        return Ok(info);
    }
    let doc = state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .get(&id)
        .cloned()
        .ok_or_else(|| {
            NativeError::localized(
                "The index is closed. Reopen the file",
                "索引已关闭，请重新打开文件",
            )
        })?;
    tauri::async_runtime::spawn_blocking(move || {
        if op == "verify" {
            return indexed::cache::verify(&doc).map(|valid| json!(valid));
        }
        let mut doc = doc.lock().map_err(|e| e.to_string())?;
        let wrap = args["wrap"].as_bool().unwrap_or(true);
        let path = args["path"].as_array().cloned().unwrap_or_default();
        match op.as_str() {
            "check" => doc.check().map(|_| json!(null)),
            "info" => doc.info(wrap, args["strict"].as_bool().unwrap_or(false)),
            "searchPages" => {
                let paths: Vec<Vec<serde_json::Value>> =
                    serde_json::from_value(args["paths"].clone()).map_err(|e| e.to_string())?;
                doc.search_pages(&paths, wrap)
            }
            "page" => doc.page(
                &path,
                args["offset"].as_u64().unwrap_or(0),
                args.get("key"),
                args["limit"].as_u64().unwrap_or(100),
                args["firstArrayOnly"].as_bool().unwrap_or(false),
                wrap,
            ),
            "text" => doc.text(&path, wrap).map(|s| json!(s)),
            _ => Err(NativeError::localized(
                "Unknown index operation",
                "未知索引操作",
            )),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Default)]
struct OpenRequests(Mutex<Vec<String>>);

fn enqueue_open_requests(app: &tauri::AppHandle, paths: Vec<String>) {
    app.state::<OpenRequests>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .extend(paths);
    let _ = app.emit("open-files-pending", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn take_open_requests(state: tauri::State<OpenRequests>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap_or_else(|e| e.into_inner()))
}

#[tauri::command]
async fn read_document(path: String, max_bytes: u64) -> Result<tauri::ipc::Response, NativeError> {
    tauri::async_runtime::spawn_blocking(move || documents::read_document(&path, max_bytes))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
}

#[tauri::command]
async fn save_document(
    path: String,
    text: String,
    expected_text: String,
) -> Result<(), NativeError> {
    tauri::async_runtime::spawn_blocking(move || {
        documents::save_document(&path, &text, &expected_text)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_document_copy(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    name: String,
    text: String,
    original_path: Option<String>,
    protected_paths: Vec<String>,
    code_extension: Option<String>,
) -> Result<Option<String>, NativeError> {
    use tauri_plugin_dialog::DialogExt;
    if text.len() as u64 > documents::MAX_FILE_BYTES {
        return Err(NativeError::localized(
            "Cannot save a working copy larger than 256 MiB",
            "工作副本超过 256 MiB，无法保存",
        ));
    }
    let name = documents::copy_name(&name);
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(&name);
        let dialog = match code_extension.as_deref() {
            Some(extension @ ("java" | "kt" | "ts" | "cs" | "py" | "go" | "rs")) => {
                dialog.add_filter("Source code", &[extension])
            }
            _ => dialog.add_filter("JSON / JSONL", &["json", "jsonl", "ndjson", "jsonlines"]),
        };
        let file = dialog.blocking_save_file();
        let Some(file) = file else { return Ok(None) };
        let path = file.into_path().map_err(|e| e.to_string())?;
        documents::validate_local_path(&path.to_string_lossy())?;
        if let Some(original) = original_path {
            if let (Ok(original), Ok(destination)) = (
                std::fs::canonicalize(original),
                std::fs::canonicalize(&path),
            ) {
                if original == destination {
                    return Err(NativeError::localized("Choose a different file name for the working copy to preserve the original", "请为工作副本选择不同的文件名，原文件不会被覆盖"));
                }
            }
        }
        if let Ok(destination) = std::fs::canonicalize(&path) {
            for open in protected_paths {
                if std::fs::canonicalize(open).is_ok_and(|open| open == destination) {
                    return Err(NativeError::localized("A document is open at this location. Choose a different destination", "该位置已有打开的文档，请选择其他位置，避免覆盖工作区文件"));
                }
            }
        }
        documents::save_document_copy(&path.to_string_lossy(), &text)?;
        // Return the actual saved location so a temporary document can become
        // a regular document without reopening and discarding its edit history.
        let canonical = std::fs::canonicalize(&path).map_err(|e| e.to_string())?;
        Ok(Some(documents::display_path(&canonical)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn select_documents(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Vec<String>, NativeError> {
    use tauri_plugin_dialog::DialogExt;
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .add_filter(
                "JSON / JSONL",
                &["json", "jsonl", "ndjson", "jsonlines", "txt"],
            )
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .map(|file| {
                file.into_path()
                    .map(|p| p.to_string_lossy().into_owned())
                    .map_err(NativeError::from_display)
            })
            .collect()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn set_document_title(window: tauri::WebviewWindow, name: Option<String>) -> Result<(), String> {
    let title = name
        .map(|name| format!("{name} — JSON Atlas"))
        .unwrap_or_else(|| "JSON Atlas".into());
    window.set_title(&title).map_err(|e| e.to_string())
}

#[tauri::command]
fn linux_update_assets(version: &str) -> Vec<String> {
    #[cfg(target_os = "linux")]
    {
        use tauri::utils::{config::BundleType, platform::bundle_type};
        if std::env::consts::ARCH == "x86_64" {
            let extension = match bundle_type() {
                Some(BundleType::Deb) => "deb",
                Some(BundleType::Rpm) => "rpm",
                Some(BundleType::AppImage) => "AppImage",
                _ => return Vec::new(),
            };
            return release_assets::linux_asset_names(version, extension);
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = version;
    Vec::new()
}

#[tauri::command]
fn open_release_page(version: Option<String>, asset: Option<String>) -> Result<(), NativeError> {
    const URL: &str = "https://github.com/The-cute-cat/json-atlas/releases/latest";
    let url = match (version, asset) {
        (None, None) => URL.into(),
        (Some(version), Some(asset)) if linux_update_assets(&version).contains(&asset) => {
            format!(
                "https://github.com/The-cute-cat/json-atlas/releases/download/v{version}/{asset}"
            )
        }
        _ => {
            return Err(NativeError::localized(
                "Invalid update package",
                "更新软件包无效",
            ))
        }
    };
    #[cfg(windows)]
    {
        use std::ptr::null;
        #[link(name = "shell32")]
        unsafe extern "system" {
            fn ShellExecuteW(
                hwnd: *mut std::ffi::c_void,
                operation: *const u16,
                file: *const u16,
                parameters: *const u16,
                directory: *const u16,
                show: i32,
            ) -> isize;
        }
        let url: Vec<u16> = url.encode_utf16().chain(Some(0)).collect();
        let result = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                null(),
                url.as_ptr(),
                null(),
                null(),
                1,
            )
        };
        if result <= 32 {
            return Err(NativeError::localized(
                format!("Could not open the releases page ({result})"),
                format!("无法打开发布页（{result}）"),
            ));
        }
    }
    #[cfg(not(windows))]
    {
        let program = if cfg!(target_os = "macos") {
            "/usr/bin/open"
        } else {
            "xdg-open"
        };
        let status = std::process::Command::new(program)
            .arg(url)
            .status()
            .map_err(|error| error.to_string())?;
        if !status.success() {
            return Err(NativeError::localized(
                format!("Could not open the releases page ({status})"),
                format!("无法打开发布页（{status}）"),
            ));
        }
    }
    Ok(())
}

#[tauri::command]
fn restart_application(app: tauri::AppHandle) {
    app.request_restart();
}

fn main() {
    if let Some(code) = installer_cleanup::run() {
        std::process::exit(code);
    }
    let cwd = std::env::current_dir().unwrap_or_default();
    let initial = documents::argument_paths(std::env::args_os().skip(1), &cwd);
    let builder = tauri::Builder::default()
        .manage(OpenRequests(Mutex::new(initial)))
        .manage(CacheGate::default())
        .manage(indexed::IndexState::default());
    // Finder delivers open events to the running application through Launch Services.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        let paths = documents::argument_paths(args.into_iter().skip(1), std::path::Path::new(&cwd));
        enqueue_open_requests(app, paths);
    }));
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            window::create(app)?;
            #[cfg(target_os = "linux")]
            menu_theme::linux::init();
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let gate = handle.state::<CacheGate>();
                let _guard = gate.0.write().await;
                if let Ok((config, default)) = cache_paths(&handle) {
                    let _ = tauri::async_runtime::spawn_blocking(move || {
                        if let Ok(dir) = cache_directory::location(&config, &default) {
                            indexed::cache::clean_interrupted(&dir);
                        }
                    })
                    .await;
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_open_requests,
            read_document,
            indexed_document,
            resource_usage,
            maintain_index_cache,
            select_index_cache_parent,
            select_documents,
            save_document_copy,
            save_document,
            window::sync_document_menu,
            window::use_english_menu,
            menu_theme::sync_menu_theme,
            set_document_title,
            restart_application,
            linux_update_assets,
            open_release_page
        ])
        .build(tauri::generate_context!())
        .expect("failed to build JSON Atlas");
    #[cfg(not(target_os = "macos"))]
    app.run(|_, _| {});
    #[cfg(target_os = "macos")]
    app.run(|app, event| {
        if let tauri::RunEvent::Opened { urls } = event {
            let paths = documents::file_url_paths(urls);
            if !paths.is_empty() {
                enqueue_open_requests(app, paths);
            }
        }
    });
}
