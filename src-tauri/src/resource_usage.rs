use serde::Serialize;
use std::{fs, io, path::Path};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResourceUsage {
    index_directory: String,
    native_resident_bytes: Option<u64>,
    index_cache_bytes: Option<u64>,
}

pub(crate) fn snapshot(index_dir: &Path) -> ResourceUsage {
    ResourceUsage {
        index_directory: crate::documents::display_path(index_dir),
        native_resident_bytes: native_resident_bytes(),
        // indexes/reopen-v1/<source-key> also holds generations being written.
        index_cache_bytes: directory_bytes(index_dir, 2).ok(),
    }
}

fn directory_bytes(path: &Path, depth: usize) -> io::Result<u64> {
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(error),
    };
    let mut bytes = 0u64;
    for entry in entries {
        let entry = entry?;
        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            // Index cleanup can remove a generation during this snapshot.
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        if metadata.is_file() {
            bytes = bytes.saturating_add(metadata.len());
        } else if depth > 0 && metadata.is_dir() {
            bytes = bytes.saturating_add(directory_bytes(&entry.path(), depth - 1)?);
        }
    }
    Ok(bytes)
}

#[cfg(windows)]
fn native_resident_bytes() -> Option<u64> {
    use std::{ffi::c_void, mem::size_of};

    #[repr(C)]
    #[derive(Default)]
    struct ProcessMemoryCounters {
        size: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn K32GetProcessMemoryInfo(
            process: *mut c_void,
            counters: *mut ProcessMemoryCounters,
            size: u32,
        ) -> i32;
    }

    let size = size_of::<ProcessMemoryCounters>() as u32;
    let mut counters = ProcessMemoryCounters {
        size,
        ..Default::default()
    };
    // GetCurrentProcess returns a pseudo-handle. The API writes the C-layout counters.
    let ok = unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters, size) };
    (ok != 0).then_some(counters.working_set_size as u64)
}

#[cfg(target_os = "linux")]
fn native_resident_bytes() -> Option<u64> {
    let status = fs::read_to_string("/proc/self/status").ok()?;
    let rss = status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))?;
    rss.split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()?
        .checked_mul(1024)
}

#[cfg(target_os = "macos")]
fn native_resident_bytes() -> Option<u64> {
    let mut info = std::mem::MaybeUninit::<libc::proc_taskinfo>::uninit();
    let size = std::mem::size_of::<libc::proc_taskinfo>() as libc::c_int;
    // proc_pidinfo returns the number of bytes written to the structure.
    let written = unsafe {
        libc::proc_pidinfo(
            libc::getpid(),
            libc::PROC_PIDTASKINFO,
            0,
            info.as_mut_ptr().cast(),
            size,
        )
    };
    if written != size {
        return None;
    }
    Some(unsafe { info.assume_init() }.pti_resident_size)
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn native_resident_bytes() -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_counts_cache_generations_and_temporary_indexes_by_file_length() {
        let directory = std::env::temp_dir().join(format!("atlas-usage-{}", std::process::id()));
        assert_eq!(
            snapshot(&directory.join("missing")).index_cache_bytes,
            Some(0)
        );
        let generation = directory.join("reopen-v1").join("source");
        fs::create_dir_all(&generation).unwrap();
        fs::write(directory.join("temporary.idx"), [0; 5]).unwrap();
        fs::write(generation.join("reader.idx"), [0; 12]).unwrap();
        fs::write(generation.join("reader.idx.children"), [0; 9]).unwrap();
        let usage = snapshot(&directory);
        fs::remove_dir_all(directory).unwrap();
        assert_eq!(usage.index_cache_bytes, Some(26));
        #[cfg(any(windows, target_os = "linux", target_os = "macos"))]
        assert!(usage.native_resident_bytes.is_some_and(|bytes| bytes > 0));
    }
}
