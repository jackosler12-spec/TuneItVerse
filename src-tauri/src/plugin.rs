//! Plugin / Driver SDK foundation (v3.72.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Expanded: supports loading multiple packs, capability filtering, and basic driver stub.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub ecu_families: Vec<String>,
    pub capabilities: Vec<String>,
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn validate_plugin_capabilities(caps: &[String]) -> Result<(), String> {
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "live_read_probe"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Load all plugin manifests from a directory (JSON files).
pub fn load_plugins_from_dir(dir: &Path) -> Result<Vec<PluginManifest>, String> {
    let mut plugins = Vec::new();
    if !dir.exists() {
        return Ok(plugins);
    }
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().map_or(false, |e| e == "json") {
            if let Ok(content) = fs::read_to_string(&path) {
                if let Ok(manifest) = load_plugin_manifest(&content) {
                    if validate_plugin_capabilities(&manifest.capabilities).is_ok() {
                        plugins.push(manifest);
                    }
                }
            }
        }
    }
    Ok(plugins)
}

/// Simple command wrapper for future Tauri exposure.
pub fn list_allowed_capabilities() -> Vec<&'static str> {
    vec!["identify", "checksum_report", "map_hints", "seed_key_hint", "live_read_probe"]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_write_capability() {
        let caps = vec!["identify".into(), "write".into()];
        assert!(validate_plugin_capabilities(&caps).is_err());
    }

    #[test]
    fn accepts_safe_capabilities() {
        let caps = vec!["identify".into(), "map_hints".into(), "live_read_probe".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn list_allowed() {
        assert!(list_allowed_capabilities().contains(&"identify"));
        assert!(list_allowed_capabilities().contains(&"live_read_probe"));
    }
}
