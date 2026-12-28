//! Print albums: a name, the folders to take from, what was picked and skipped, and the copies made for the lab.

use crate::emit;
use crate::util::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

pub const FORMATS: &[&str] = &["10x15", "13x18", "20x30"];

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Pick {
    pub format: String,
    pub copies: u32,
    /// Already copied to the album's folder.
    #[serde(default)]
    pub done: bool,
    /// The copies made, relative to the album's folder.
    #[serde(default)]
    pub files: Vec<String>,
}

/// Shots are keyed by library-relative path.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Album {
    pub id: String,
    pub name: String,
    pub folders: Vec<String>,
    /// "manual" (swiping) or "filter" (everything that matched when the album was made)
    pub mode: String,
    /// Leave out shots already printed for any album.
    pub hide_printed: bool,
    /// Folder of the album inside `_print`, set by the first export.
    pub dir: String,
    pub picks: BTreeMap<String, Pick>,
    pub skipped: BTreeSet<String>,
}

#[derive(Serialize, Deserialize, Default, Debug)]
#[serde(default)]
pub struct Store {
    pub albums: Vec<Album>,
    /// path -> day it was last copied for printing
    pub printed: BTreeMap<String, String>,
}

fn file(lib: &Path) -> PathBuf {
    state_dir(lib).join("print.json")
}

pub fn load(lib: &Path) -> Store {
    let mut s: Store = read_json(&file(lib));
    // Albums exported by 0.5.0 did not note their folder.
    for a in s.albums.iter_mut().filter(|a| a.dir.is_empty() && a.picks.values().any(|p| p.done)) {
        a.dir = dir_name(&a.name);
    }
    s
}

fn save(lib: &Path, s: &Store) -> Result<(), String> {
    write_json(&file(lib), s)
}

/// Add an album or replace the one with the same id; the history of printed shots is only ever changed by `export`.
pub fn save_album(lib: &Path, album: Album) -> Result<(), String> {
    let mut s = load(lib);
    match s.albums.iter_mut().find(|a| a.id == album.id) {
        Some(a) => *a = album,
        None => s.albums.push(album),
    }
    save(lib, &s)
}

/// Forget an album. Copies already made stay on disk.
pub fn delete_album(lib: &Path, id: &str) -> Result<(), String> {
    let mut s = load(lib);
    s.albums.retain(|a| a.id != id);
    save(lib, &s)
}

/// Files moved inside the library: their print state follows them.
pub fn rekey(lib: &Path, map: &HashMap<String, String>) {
    let mut s = load(lib);
    let mut hit = false;
    let mut new = |k: String| match map.get(&k) {
        Some(n) => { hit = true; n.clone() }
        None => k,
    };
    for a in &mut s.albums {
        a.picks = std::mem::take(&mut a.picks).into_iter().map(|(k, v)| (new(k), v)).collect();
        a.skipped = std::mem::take(&mut a.skipped).into_iter().map(&mut new).collect();
    }
    s.printed = std::mem::take(&mut s.printed).into_iter().map(|(k, v)| (new(k), v)).collect();
    if hit {
        let _ = save(lib, &s);
    }
}

/// Photo folders renamed outside the app: albums keep taking shots from them.
pub fn rename_folders(lib: &Path, map: &HashMap<String, String>) {
    let mut s = load(lib);
    let mut hit = false;
    for f in s.albums.iter_mut().flat_map(|a| &mut a.folders) {
        if let Some(n) = map.get(f) {
            *f = n.clone();
            hit = true;
        }
    }
    if hit {
        let _ = save(lib, &s);
    }
}

/// Open copied shots for changes again. Copies already made move to `_print/_old/<album>/`, so the album's folder
/// never holds outdated or extra prints.
pub fn reopen(lib: &Path, id: &str, keys: &[String]) -> Result<(), String> {
    let mut s = load(lib);
    let a = s.albums.iter_mut().find(|a| a.id == id).ok_or("no album")?;
    let root = lib.join(PRINT_DIR);
    for k in keys {
        let Some(p) = a.picks.get_mut(k) else { continue };
        for f in &p.files {
            let from = root.join(&a.dir).join(f);
            if from.exists() {
                let to = root.join("_old").join(&a.dir).join(f);
                let dir = to.parent().unwrap();
                fs::create_dir_all(dir).map_err(err)?;
                fs::rename(&from, free_path(dir, &to.file_name().unwrap().to_string_lossy())).map_err(err)?;
            }
        }
        p.files.clear();
        p.done = false;
    }
    save(lib, &s)
}

/// Folder name for an album: its name without characters some file system refuses.
fn dir_name(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let s = s.trim_matches(|c: char| c == '.' || c == ' ');
    if s.is_empty() { "album".into() } else { s.chars().take(80).collect::<String>().trim_end().into() }
}

#[derive(Deserialize)]
pub struct Item {
    pub path: String,
    /// Shooting day, "2026-12-06"; starts the name of the copy.
    pub date: Option<String>,
    pub format: String,
    pub copies: u32,
}

#[derive(Serialize, Default, Debug)]
pub struct Report {
    pub dir: String,
    /// Shots, and the files made for them.
    pub copied: usize,
    pub files: usize,
    pub bytes: u64,
    pub failed: Vec<String>,
}

/// Labs print each file once, so every copy is its own file: "2026-12-06_DSCF3053_1of2.jpg".
fn copy_name(src: &Path, date: Option<&str>, i: u32, copies: u32) -> String {
    let stem = src.file_stem().unwrap_or_default().to_string_lossy();
    let date = date.filter(|d| chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok()).map(|d| format!("{d}_")).unwrap_or_default();
    let n = if copies > 1 { format!("_{i}of{copies}") } else { String::new() };
    format!("{date}{stem}{n}.jpg")
}

/// Copy the shots to `_print/<album>/<format>/`, verifying each copy. JPEGs are copied byte for byte; RAW-only and
/// HEIF shots give a full-size JPEG. Originals are only read.
pub fn export<R: tauri::Runtime>(app: &AppHandle<R>, cache: &Path, lib: &str, id: &str, items: Vec<Item>) -> Result<Report, String> {
    let lib = Path::new(lib);
    let today = day_folder(chrono::Local::now().date_naive());
    let mut s = load(lib);
    let a = s.albums.iter_mut().find(|a| a.id == id).ok_or("no album")?;
    if a.dir.is_empty() {
        // Never mix with a folder left by a deleted album of the same name.
        let name = dir_name(&a.name);
        a.dir = std::iter::once(name.clone())
            .chain((2..).map(|i| format!("{name} {i}")))
            .find(|n| !lib.join(PRINT_DIR).join(n).exists())
            .unwrap();
    }
    let root = lib.join(PRINT_DIR).join(&a.dir);
    fs::create_dir_all(&root).map_err(err)?;
    save(lib, &s)?;
    let mut rep = Report { dir: root.to_string_lossy().into(), ..Default::default() };
    let size = |p: &str| fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let total: u64 = items.iter().map(|i| size(&i.path)).sum();
    let mut done = 0;
    let mut ok = vec![];
    for it in &items {
        let src = Path::new(&it.path);
        emit(app, "print", done, total, &src.file_name().unwrap_or_default().to_string_lossy());
        match copy_one(cache, &root, src, it) {
            Ok((n, files)) => {
                rep.copied += 1;
                rep.files += files.len();
                rep.bytes += n;
                ok.push((crate::meta::rel(lib, src), files));
            }
            Err(e) => rep.failed.push(format!("{}: {e}", crate::meta::rel(lib, src))),
        }
        done += size(&it.path);
    }
    let mut s = load(lib);
    for (k, files) in ok {
        if let Some(p) = s.albums.iter_mut().find(|a| a.id == id).and_then(|a| a.picks.get_mut(&k)) {
            p.done = true;
            p.files = files;
        }
        s.printed.insert(k, today.clone());
    }
    save(lib, &s)?;
    emit(app, "print", total, total, "@done");
    Ok(rep)
}

fn copy_one(cache: &Path, root: &Path, src: &Path, it: &Item) -> Result<(u64, Vec<String>), String> {
    if !FORMATS.contains(&it.format.as_str()) {
        return Err(format!("unknown format {}", it.format));
    }
    fs::metadata(src).map_err(err)?;
    let jpg = crate::preview::jpeg_for(cache, src).ok_or("no JPEG")?;
    let dir = root.join(&it.format);
    fs::create_dir_all(&dir).map_err(err)?;
    let (mut made, mut bytes) = (vec![], 0);
    for i in 1..=it.copies.max(1) {
        let dst = free_path(&dir, &copy_name(src, it.date.as_deref(), i, it.copies));
        if let Err(e) = crate::import::copy_verified(&jpg, &dst) {
            // All copies or none: a partial set would print the wrong number.
            made.iter().for_each(|f: &String| { let _ = fs::remove_file(root.join(f)); });
            return Err(e);
        }
        bytes += fs::metadata(&dst).map_err(err)?.len();
        made.push(format!("{}/{}", it.format, dst.file_name().unwrap().to_string_lossy()));
    }
    Ok((bytes, made))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        let p = Path::new("/l/2026-12-06/DSCF3053.JPG");
        assert_eq!(copy_name(p, Some("2026-12-06"), 2, 3), "2026-12-06_DSCF3053_2of3.jpg");
        assert_eq!(copy_name(p, Some("2026-12-06"), 1, 1), "2026-12-06_DSCF3053.jpg");
        assert_eq!(copy_name(p, Some("../../x"), 1, 1), "DSCF3053.jpg");
        assert_eq!(copy_name(p, None, 1, 1), "DSCF3053.jpg");
    }

    #[test]
    fn album_folders() {
        assert_eq!(dir_name("../..\\x"), "x");
        assert_eq!(dir_name(" ... "), "album");
        assert_eq!(dir_name("Лето 2026"), "Лето 2026");
    }

    #[test]
    fn export_copies_and_remembers() {
        let lib = test_dir("print");
        let day = lib.join("2026-12-06");
        fs::create_dir_all(&day).unwrap();
        let (a, b) = (day.join("A.JPG"), day.join("B.JPG"));
        fs::write(&a, b"aaaa").unwrap();
        fs::write(&b, b"bb").unwrap();
        let key = |n: &str| Path::new("2026-12-06").join(n).to_string_lossy().to_string();
        let pick = |f: &str, n| Pick { format: f.into(), copies: n, done: false, files: vec![] };
        let picks: BTreeMap<_, _> = [(key("A.JPG"), pick("10x15", 2)), (key("gone.JPG"), pick("10x15", 1))].into();
        let al = Album { id: "1".into(), name: " Лето: море/2026 ".into(), picks, skipped: [key("B.JPG")].into(), ..Default::default() };
        save_album(&lib, al.clone()).unwrap();
        save_album(&lib, Album { id: "2".into(), ..Default::default() }).unwrap();

        let app = tauri::test::mock_app();
        let item = |p: PathBuf, copies| Item { path: p.to_string_lossy().into(), date: Some("2026-12-06".into()), format: "10x15".into(), copies };
        let l = lib.to_string_lossy();
        let rep = export(app.handle(), &lib.join(".c"), &l, "1", vec![item(a.clone(), 2), item(day.join("gone.JPG"), 1)]).unwrap();
        assert_eq!((rep.copied, rep.failed.len()), (1, 1));
        let copy = lib.join("_print/Лето море 2026/10x15").join("2026-12-06_A_1of2.jpg");
        assert_eq!(fs::read(&copy).unwrap(), b"aaaa");
        assert!(a.exists() && copy.with_file_name("2026-12-06_A_2of2.jpg").exists() && rep.files == 2);
        // Opened again, the old copies leave the album's folder; the next export makes the new number.
        reopen(&lib, "1", &[key("A.JPG")]).unwrap();
        assert!(!copy.exists() && lib.join("_print/_old/Лето море 2026/10x15/2026-12-06_A_1of2.jpg").exists());
        assert!(!load(&lib).albums[0].picks[&key("A.JPG")].done);
        export(app.handle(), &lib.join(".c"), &l, "1", vec![item(a.clone(), 1)]).unwrap();
        assert_eq!(fs::read_dir(copy.parent().unwrap()).unwrap().count(), 1);
        // An album with the same folder name gets its own folder.
        save_album(&lib, Album { id: "3".into(), name: "Лето море 2026".into(), ..Default::default() }).unwrap();
        let other = export(app.handle(), &lib.join(".c"), &l, "3", vec![item(a.clone(), 1)]).unwrap();
        assert!(other.dir.ends_with("Лето море 2026 2"));

        let s = load(&lib);
        assert!(s.printed.contains_key(&key("A.JPG")) && s.albums[0].picks[&key("A.JPG")].done);
        assert!(!s.albums[0].picks[&key("gone.JPG")].done, "a failed copy can be tried again");
        assert!(s.albums[0].skipped.contains(&key("B.JPG")));

        // The copies are invisible to the library: gallery, analysis, duplicates, card verification.
        for review in [false, true] {
            let mut seen = walk_media(&lib, review);
            seen.sort();
            assert_eq!(seen, vec![a.clone(), b.clone()]);
        }
        // Print state follows a moved file, and saving picks keeps the history.
        rekey(&lib, &HashMap::from([(key("A.JPG"), "x/A.JPG".to_string())]));
        assert!(load(&lib).albums[0].picks.contains_key("x/A.JPG"));
        save_album(&lib, Album { picks: BTreeMap::new(), ..al }).unwrap();
        delete_album(&lib, "2").unwrap();
        let s = load(&lib);
        assert!(s.albums.len() == 2 && s.albums[0].picks.is_empty() && s.printed.contains_key("x/A.JPG"));
        assert!(copy.with_file_name("2026-12-06_A.jpg").exists());
    }
}
