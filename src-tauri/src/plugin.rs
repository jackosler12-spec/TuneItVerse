//! Plugin / Driver SDK foundation (v3.71.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Expanded with more safe capabilities and a simple manifest builder.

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
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "logging", "dtc_explain", "bin_inspect"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Create a minimal safe plugin manifest for testing or examples.
pub fn example_manifest() -> PluginManifest {
    PluginManifest {
        id: "example-pack".into(),
        name: "Example Definition Pack".into(),
        version: "1.0.0".into(),
        description: "Safe example plugin - identify and map hints only".into(),
        ecu_families: vec!["P01_0411".into()],
        capabilities: vec!["identify".into(), "map_hints".into()],
    }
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
        let caps = vec!["identify".into(), "map_hints".into(), "logging".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn example_manifest_valid() {
        let m = example_manifest();
        assert!(validate_plugin_capabilities(&m.capabilities).is_ok());
        assert_eq!(m.id, "example-pack");
    }
}
