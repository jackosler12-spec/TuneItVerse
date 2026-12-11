//! Plugin / Driver SDK foundation (v3.71.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Future: scan a plugins/ directory for manifest.json + optional .so/.dll.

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
    #[serde(default)]
    pub author: Option<String>,
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn validate_plugin_capabilities(caps: &[String]) -> Result<(), String> {
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "log_import"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Stub for future directory scan. Returns empty for now; write stays gated.
pub fn scan_plugin_dir(_path: &str) -> Result<Vec<PluginManifest>, String> {
    // Placeholder: real implementation would read manifest.json files.
    // No dynamic loading yet to keep safety.
    Ok(Vec::new())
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
    fn scan_stub_returns_empty() {
        assert!(scan_plugin_dir("/tmp/plugins").unwrap().is_empty());
    }
}
