//! Plugin / Driver SDK foundation (v3.72.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Safe capabilities only. No write, no flash, no unlock from plugins.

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
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub license: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefinitionPack {
    pub manifest: PluginManifest,
    pub maps: Option<HashMap<String, serde_json::Value>>,
    pub notes: Option<String>,
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn validate_plugin_capabilities(caps: &[String]) -> Result<(), String> {
    let allowed = [
        "identify",
        "checksum_report",
        "map_hints",
        "seed_key_hint",
        "bin_diff",
        "table_export",
        "log_explain",
        "dtc_lookup",
    ];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!(
                "Capability '{}' not allowed in current SDK (write/flash/unlock paths gated)",
                c
            ));
        }
    }
    Ok(())
}

pub fn list_allowed_capabilities() -> Vec<&'static str> {
    vec![
        "identify",
        "checksum_report",
        "map_hints",
        "seed_key_hint",
        "bin_diff",
        "table_export",
        "log_explain",
        "dtc_lookup",
    ]
}

/// Load a definition pack from a JSON file. Validates capabilities.
pub fn load_definition_pack(path: &Path) -> Result<DefinitionPack, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read pack: {}", e))?;
    let pack: DefinitionPack =
        serde_json::from_str(&raw).map_err(|e| format!("Pack parse error: {}", e))?;
    validate_plugin_capabilities(&pack.manifest.capabilities)?;
    Ok(pack)
}

/// Scan a directory for *.json packs and load valid ones.
pub fn load_packs_from_dir(dir: &Path) -> Result<Vec<DefinitionPack>, String> {
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut packs = vec![];
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().map_or(false, |e| e == "json") {
            match load_definition_pack(&path) {
                Ok(p) => packs.push(p),
                Err(e) => {
                    // Skip invalid packs silently for robustness; log in real app
                    let _ = e;
                }
            }
        }
    }
    Ok(packs)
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
        let caps = vec!["identify".into(), "map_hints".into(), "bin_diff".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn list_allowed() {
        let allowed = list_allowed_capabilities();
        assert!(allowed.contains(&"identify"));
        assert!(allowed.contains(&"bin_diff"));
    }

    #[test]
    fn manifest_roundtrip() {
        let m = PluginManifest {
            id: "test".into(),
            name: "Test Pack".into(),
            version: "1.0".into(),
            description: "demo".into(),
            ecu_families: vec!["P01_0411".into()],
            capabilities: vec!["identify".into()],
            author: None,
            license: Some("MIT".into()),
        };
        let json = serde_json::to_string(&m).unwrap();
        let loaded = load_plugin_manifest(&json).unwrap();
        assert_eq!(loaded.id, "test");
    }
}
