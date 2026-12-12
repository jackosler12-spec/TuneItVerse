//! Plugin / Driver SDK foundation (v3.70.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.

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
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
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
        let caps = vec!["identify".into(), "map_hints".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }
}

/// Scan a directory for plugin JSON manifests. Only loads those with allowed capabilities.
pub fn scan_plugin_dir(dir: &std::path::Path) -> Result<Vec<PluginManifest>, String> {
    let mut manifests = Vec::new();
    if !dir.exists() {
        return Ok(manifests);
    }
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().map_or(false, |ext| ext == "json") {
            if let Ok(json) = std::fs::read_to_string(&path) {
                if let Ok(m) = load_plugin_manifest(&json) {
                    if validate_plugin_capabilities(&m.capabilities).is_ok() {
                        manifests.push(m);
                    }
                }
            }
        }
    }
    Ok(manifests)
}
