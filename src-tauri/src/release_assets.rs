pub(crate) fn linux_asset_names(version: &str, extension: &str) -> Vec<String> {
    let mut segments = version.split('.');
    let valid = (&mut segments)
        .take(3)
        .filter(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit()))
        .count()
        == 3
        && segments.next().is_none();
    if !valid {
        return Vec::new();
    }

    let previous = match extension {
        "deb" | "AppImage" => format!("json-atlas_{version}_amd64.{extension}"),
        "rpm" => format!("json-atlas-{version}-1.x86_64.rpm"),
        _ => return Vec::new(),
    };
    vec![format!("linux-x64-{version}.{extension}"), previous]
}

#[cfg(test)]
mod tests {
    use super::linux_asset_names;

    #[test]
    fn matches_current_and_historical_downloads_for_each_package_type() {
        for (extension, previous) in [
            ("deb", "json-atlas_0.6.0_amd64.deb"),
            ("rpm", "json-atlas-0.6.0-1.x86_64.rpm"),
            ("AppImage", "json-atlas_0.6.0_amd64.AppImage"),
        ] {
            assert_eq!(
                linux_asset_names("0.6.0", extension),
                [format!("linux-x64-0.6.0.{extension}"), previous.into()]
            );
        }
        assert!(linux_asset_names("0.6.0/other", "deb").is_empty());
        assert!(linux_asset_names("0.6.0-beta.2", "deb").is_empty());
        assert!(linux_asset_names("0.6.0", "zip").is_empty());
    }
}
