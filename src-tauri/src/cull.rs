//! Culling decisions not applied yet (bursts, blurry shots, the pass after an import), so closing the app loses nothing.

use crate::util::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::{Path, PathBuf};

/// Shots are library-relative paths.
#[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
#[serde(default)]
pub struct Cull {
    /// Shots of bursts the user has looked at: "keep", "out", or "done" once the burst was applied.
    pub dupes: BTreeMap<String, String>,
    /// Blurry pass: "keep" or "out", waiting to be applied.
    pub blurry: BTreeMap<String, String>,
    /// Blurry shots kept for good.
    pub kept: BTreeSet<String>,
    /// Shots of the pass after an import, in order, each with "keep", "out" or "" while undecided.
    pub mindful: Vec<(String, String)>,
}

fn file(lib: &Path) -> PathBuf {
    state_dir(lib).join("cull.json")
}

/// Shots of the import pass that are gone from disk are left out.
pub fn load(lib: &Path) -> Cull {
    let mut c: Cull = read_json(&file(lib));
    c.mindful.retain(|(p, _)| lib.join(p).exists());
    c
}

pub fn save(lib: &Path, c: &Cull) -> Result<(), String> {
    write_json(&file(lib), c)
}

pub fn rekey(lib: &Path, map: &HashMap<String, String>) {
    let mut c: Cull = read_json(&file(lib));
    let mut hit = false;
    let mut new = |k: String| match map.get(&k) {
        Some(n) => { hit = true; n.clone() }
        None => k,
    };
    c.dupes = std::mem::take(&mut c.dupes).into_iter().map(|(k, v)| (new(k), v)).collect();
    c.blurry = std::mem::take(&mut c.blurry).into_iter().map(|(k, v)| (new(k), v)).collect();
    c.kept = std::mem::take(&mut c.kept).into_iter().map(&mut new).collect();
    c.mindful = std::mem::take(&mut c.mindful).into_iter().map(|(k, v)| (new(k), v)).collect();
    if hit {
        let _ = save(lib, &c);
    }
}
