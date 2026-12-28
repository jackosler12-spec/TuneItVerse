//! Plugin / Driver SDK foundation (v3.74.0).
//! Community can drop definition packs or future driver modules.
//! Currently loads JSON definition packs only; write paths remain gated.
//! Enhanced: PluginRegistry for multiple manifests, stricter validation, capability enumeration.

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

#[derive(Debug, Default)]
pub struct PluginRegistry {
    manifests: HashMap<String, PluginManifest>,
}

impl PluginRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register(&mut self, manifest: PluginManifest) -> Result<(), String> {
        validate_plugin_capabilities(&manifest.capabilities)?;
        if self.manifests.contains_key(&manifest.id) {
            return Err(format!("Plugin id '{}' already registered", manifest.id));
        }
        self.manifests.insert(manifest.id.clone(), manifest);
        Ok(())
    }

    pub fn list_ids(&self) -> Vec<String> {
        self.manifests.keys().cloned().collect()
    }

    pub fn get(&self, id: &str) -> Option<&PluginManifest> {
        self.manifests.get(id)
    }

    pub fn capabilities_for_family(&self, family: &str) -> Vec<String> {
        let mut caps = Vec::new();
        for m in self.manifests.values() {
            if m.ecu_families.iter().any(|f| f.eq_ignore_ascii_case(family)) {
                caps.extend(m.capabilities.clone());
            }
        }
        caps.sort();
        caps.dedup();
        caps
    }
}

pub fn load_plugin_manifest(json: &str) -> Result<PluginManifest, String> {
    serde_json::from_str(json).map_err(|e| format!("Plugin manifest parse error: {}", e))
}

pub fn validate_plugin_capabilities(caps: &[String]) -> Result<(), String> {
    let allowed = ["identify", "checksum_report", "map_hints", "seed_key_hint", "live_data_hint", "dtc_explain"];
    for c in caps {
        if !allowed.contains(&c.as_str()) {
            return Err(format!("Capability '{}' not allowed in current SDK (write paths gated)", c));
        }
    }
    Ok(())
}

/// Simple command wrapper for future Tauri exposure.
pub fn list_allowed_capabilities() -> Vec<&'static str> {
    vec!["identify", "checksum_report", "map_hints", "seed_key_hint", "live_data_hint", "dtc_explain"]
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
        let caps = vec!["identify".into(), "map_hints".into(), "live_data_hint".into(), "dtc_explain".into()];
        assert!(validate_plugin_capabilities(&caps).is_ok());
    }

    #[test]
    fn list_allowed() {
        assert!(list_allowed_capabilities().contains(&"identify"));
        assert!(list_allowed_capabilities().contains(&"dtc_explain"));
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
    fn registry_basic() {
        let mut reg = PluginRegistry::new();
        let m = sample_manifest();
        assert!(reg.register(m).is_ok());
        assert_eq!(reg.list_ids().len(), 1);
        let caps = reg.capabilities_for_family("MED17_COMMON");
        assert!(caps.contains(&"map_hints".to_string()));
    }
}
