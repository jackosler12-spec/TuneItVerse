//! Plugin / Driver SDK foundation (v3.74.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Added: stricter validation, capability enumeration, sample manifest helper, list command support,
//! and explicit manifest validation command.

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
    #[serde(default)]
    pub min_app_version: Option<String>,
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn validate_plugin_capabilities(caps: &[String]) -> Result<(), String> {
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "live_data_hint"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Full validation of a manifest (parse + capabilities).
pub fn validate_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    let m = load_plugin_manifest(json)?;
    validate_plugin_capabilities(&m.capabilities)?;
    if m.id.trim().is_empty() || m.name.trim().is_empty() {
        return Err("Manifest id and name must be non-empty".into());
    }
    Ok(m)
}

/// Simple command wrapper for future Tauri exposure.
pub fn list_allowed_capabilities() -> Vec<&'static str> {
    vec!["identify", "checksum_report", "map_hints", "seed_key_hint", "live_data_hint"]
}

/// Sample valid manifest for documentation / tests.
pub fn sample_manifest() -> PluginManifest {
    PluginManifest {
        id: "example-med17-hints".into(),
        name: "MED17 map hints (report-only)".into(),
        version: "0.1.0".into(),
        description: "Community map address hints. Cannot enable write.".into(),
        ecu_families: vec!["MED17_COMMON".into()],
        capabilities: vec!["map_hints".into(), "checksum_report".into()],
        author: Some("community".into()),
        min_app_version: Some("3.74.0".into()),
    }
}

/// List all safe capabilities as JSON-friendly strings.
pub fn capabilities_as_strings() -> Vec<String> {
    list_allowed_capabilities().into_iter().map(|s| s.to_string()).collect()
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

    #[test]
    fn validates_sample() {
        let json = serde_json::to_string(&sample_manifest()).unwrap();
        assert!(validate_plugin_manifest(&json).is_ok());
    }

    #[test]
    fn rejects_empty_id() {
        let mut m = sample_manifest();
        m.id = "   ".into();
        let json = serde_json::to_string(&m).unwrap();
        assert!(validate_plugin_manifest(&json).is_err());
    }
}
