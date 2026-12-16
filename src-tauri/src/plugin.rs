//! Plugin / Driver SDK foundation (v3.72.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Expanded validation and listing for better operational foundation.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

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
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "log_import", "bin_inspect"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Simple command wrapper for future Tauri exposure.
pub fn list_allowed_capabilities() -> Vec<&'static str> {
    vec!["identify", "checksum_report", "map_hints", "seed_key_hint", "log_import", "bin_inspect"]
}

/// Placeholder for loading multiple manifests from a directory (future).
pub fn scan_plugin_dir(_path: &str) -> Result<Vec<PluginManifest>, String> {
    // Foundation only — no filesystem scan yet to keep offline-safe.
    Ok(vec![])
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
        let caps = vec!["identify".into(), "map_hints".into(), "log_import".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn list_allowed() {
        assert!(list_allowed_capabilities().contains(&"identify"));
        assert!(list_allowed_capabilities().contains(&"bin_inspect"));
    }

    #[test]
    fn scan_returns_empty() {
        assert!(scan_plugin_dir("/tmp").unwrap().is_empty());
    }
}
