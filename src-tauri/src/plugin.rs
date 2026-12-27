//! Plugin / Driver SDK foundation (v3.74.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Added: stricter validation, capability enumeration, sample manifest helper, list command support,
//! and basic definition pack validation stub.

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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefinitionPack {
    pub family: String,
    pub maps: serde_json::Value,
    #[serde(default)]
    pub notes: Option<String>,
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn load_definition_pack(json: &str) -> Result<DefinitionPack, String> {
    serde_json::from_str(json).map_err(|e| format!("Definition pack parse error: {}", e))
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

pub fn validate_definition_pack(pack: &DefinitionPack) -> Result<(), String> {
    if pack.family.trim().is_empty() {
        return Err("Definition pack family is required".into());
    }
    // Maps must be an object or array; refuse anything that could enable write.
    if !pack.maps.is_object() && !pack.maps.is_array() {
        return Err("maps must be object or array of hints only".into());
    }
    Ok(())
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
        let caps = vec!["identify".into(), "map_hints".into(), "live_data_hint".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn list_allowed() {
        assert!(list_allowed_capabilities().contains(&"identify"));
        assert!(list_allowed_capabilities().contains(&"live_data_hint"));
    }

    #[test]
    fn sample_is_valid() {
        let m = sample_manifest();
        assert!(validate_plugin_capabilities(&m.capabilities).is_ok());
        assert_eq!(m.id, "example-med17-hints");
    }

    #[test]
    fn capabilities_strings() {
        let caps = capabilities_as_strings();
        assert!(caps.contains(&"checksum_report".to_string()));
    }

    #[test]
    fn definition_pack_validates() {
        let pack = DefinitionPack {
            family: "MED17_COMMON".into(),
            maps: serde_json::json!([{"name": "example", "addr": "0x1000"}]),
            notes: Some("hints only".into()),
        };
        assert!(validate_definition_pack(&pack).is_ok());
    }

    #[test]
    fn definition_pack_rejects_empty_family() {
        let pack = DefinitionPack {
            family: "".into(),
            maps: serde_json::json!({}),
            notes: None,
        };
        assert!(validate_definition_pack(&pack).is_err());
    }
}
