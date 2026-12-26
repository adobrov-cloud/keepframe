use chrono::{NaiveDate, NaiveDateTime};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, BufReader, Read};
use std::path::{Path, PathBuf};

pub const RAW_EXT: &[&str] = &[
    "raf", "fp2", "dng", "cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "orf", "rw2", "rwl", "raw", "pef", "x3f",
    "3fr", "fff", "iiq", "srw", "mrw", "kdc", "dcr", "erf", "mef", "mos", "gpr",
];
pub const IMG_EXT: &[&str] = &["jpg", "jpeg", "hif", "heic", "heif", "png", "tif", "tiff", "webp"];
pub const VID_EXT: &[&str] = &["mov", "mp4", "m4v", "avi", "mts", "m2ts", "mxf", "3gp", "mkv", "mpg", "wmv", "insv"];

// Card housekeeping that is not the user's content: camera databases, OS folders, thumbnails/proxies the camera
// regenerates. Everything else on the card counts, so "safe to format" really means everything was copied.
const SKIP_DIRS: &[&str] = &["system volume information", "$recycle.bin", "lost.dir", "thmbnl", "avf_info", "misc", "canonmsc"];
const SKIP_EXT: &[&str] = &["ctg", "bdm", "mpl", "cpi", "clpi", "bnp", "inp", "int", "mrk", "dat", "bin", "idx", "db", "tmp", "ind", "thm", "lrv", "lrf"];
const SKIP_NAMES: &[&str] = &["mediapro.xml", "cueup.xml", "status.xml", "index.dat"];

/// Review folders are named "<prefix> (<kind>)"; both UI languages are recognised.
pub const REVIEW_PREFIXES: &[&str] = &["_на проверку", "_review"];
pub const STATE_DIR: &str = ".photo-sorter";
/// Copies made for the photo lab, at the top of the library. They are duplicates by design, so no walk sees them.
pub const PRINT_DIR: &str = "_print";

pub fn ext(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase()
}

pub fn stem(p: &Path) -> String {
    p.file_stem().and_then(|e| e.to_str()).unwrap_or("").to_lowercase()
}

pub fn is_raw(p: &Path) -> bool {
    RAW_EXT.contains(&ext(p).as_str())
}

pub fn is_jpeg(p: &Path) -> bool {
    matches!(ext(p).as_str(), "jpg" | "jpeg")
}

pub fn is_video(p: &Path) -> bool {
    VID_EXT.contains(&ext(p).as_str())
}

pub fn is_media(p: &Path) -> bool {
    let e = ext(p);
    RAW_EXT.contains(&e.as_str()) || IMG_EXT.contains(&e.as_str()) || VID_EXT.contains(&e.as_str())
}

pub fn is_heif(p: &Path) -> bool {
    matches!(ext(p).as_str(), "hif" | "heic" | "heif")
}

/// All files under `root`, skipping hidden entries, copies made for printing and (optionally) review folders.
pub fn walk_files(root: &Path, include_review: bool) -> Vec<PathBuf> {
    walkdir::WalkDir::new(root)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let n = e.file_name().to_string_lossy();
            if n.starts_with('.') || (e.depth() == 1 && n == PRINT_DIR && e.file_type().is_dir()) {
                return false;
            }
            include_review || !(e.file_type().is_dir() && is_review_name(&n))
        })
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .collect()
}

/// All media files under `root`, skipping hidden entries and (optionally) review folders.
pub fn walk_media(root: &Path, include_review: bool) -> Vec<PathBuf> {
    walk_files(root, include_review).into_iter().filter(|p| is_media(p)).collect()
}

/// What on a card has to be imported (and verified before formatting): everything inside DCIM except housekeeping,
/// plus photos and videos the camera keeps elsewhere (Sony/Panasonic/Canon put video under PRIVATE) with the
/// metadata files that sit next to those videos.
pub fn card_files(card: &Path) -> Vec<PathBuf> {
    let files: Vec<PathBuf> = walkdir::WalkDir::new(card)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let n = e.file_name().to_string_lossy().to_lowercase();
            !n.starts_with('.') && !(e.file_type().is_dir() && SKIP_DIRS.contains(&n.as_str()))
        })
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .filter(|p| {
            let n = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            !SKIP_EXT.contains(&ext(p).as_str()) && !SKIP_NAMES.contains(&n.as_str())
        })
        .collect();
    let in_dcim = |p: &Path| {
        p.strip_prefix(card)
            .ok()
            .and_then(|r| r.components().next())
            .is_some_and(|c| c.as_os_str().to_string_lossy().eq_ignore_ascii_case("DCIM"))
    };
    let video_dirs: std::collections::HashSet<PathBuf> =
        files.iter().filter(|p| is_video(p)).filter_map(|p| p.parent().map(Path::to_path_buf)).collect();
    files
        .iter()
        .filter(|p| in_dcim(p) || is_media(p) || p.parent().is_some_and(|d| video_dirs.contains(d)))
        .cloned()
        .collect()
}

pub fn is_review_name(n: &str) -> bool {
    REVIEW_PREFIXES.iter().any(|p| n.starts_with(p))
}

pub fn in_review(p: &Path) -> bool {
    p.components().any(|c| is_review_name(&c.as_os_str().to_string_lossy()))
}

pub fn read_exif(p: &Path) -> Option<exif::Exif> {
    let f = File::open(p).ok()?;
    exif::Reader::new().read_from_container(&mut BufReader::new(f)).ok()
}

pub fn exif_datetime(ex: &exif::Exif) -> Option<NaiveDateTime> {
    let f = ex.get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)?;
    if let exif::Value::Ascii(ref v) = f.value {
        let s = std::str::from_utf8(v.first()?).ok()?;
        NaiveDateTime::parse_from_str(s.trim_end_matches('\0').trim(), "%Y:%m:%d %H:%M:%S").ok()
    } else {
        None
    }
}

pub fn mtime_local(p: &Path) -> Option<NaiveDateTime> {
    let m = fs::metadata(p).ok()?.modified().ok()?;
    Some(chrono::DateTime::<chrono::Local>::from(m).naive_local())
}

pub fn mtime_secs(meta: &fs::Metadata) -> i64 {
    filetime::FileTime::from_last_modification_time(meta).unix_seconds()
}

/// Folder name for a shooting day, e.g. "2026-10-25": the year is kept and folders sort by date.
pub fn day_folder(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

/// Where the RAW files of a photo folder go: a "<folder> RAW" folder inside it, e.g. "2026-12-06/2026-12-06 RAW".
pub fn raw_dir_of(dir: &Path) -> PathBuf {
    dir.join(format!("{} RAW", dir.file_name().map(|n| n.to_string_lossy()).unwrap_or_default()))
}

/// Where RAW files of a photo folder may be: inside it (current layout) or beside it (layout before 0.4.2).
pub fn raw_dirs_of(dir: &Path) -> [PathBuf; 2] {
    let sibling = dir.with_file_name(format!("{} RAW", dir.file_name().map(|n| n.to_string_lossy()).unwrap_or_default()));
    [raw_dir_of(dir), sibling]
}

/// The photo folder a "<folder> RAW" folder belongs to (its parent, or its sibling in the old layout);
/// any other folder is its own photo folder.
pub fn photo_dir_of(dir: &Path) -> PathBuf {
    let name = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let Some(base) = name.strip_suffix(" RAW") else { return dir.to_path_buf() };
    match dir.parent() {
        Some(parent) if parent.file_name().is_some_and(|n| n.to_string_lossy() == base) => parent.to_path_buf(),
        _ => dir.with_file_name(base),
    }
}

/// Whether a folder name is a day folder Keepframe made: "2026-10-25", or the older "25 Oct".
pub fn is_day_folder(name: &str) -> bool {
    if NaiveDate::parse_from_str(name, "%Y-%m-%d").is_ok() && name.len() == 10 {
        return true;
    }
    let mut it = name.split(' ');
    matches!((it.next().and_then(|d| d.parse::<u32>().ok()), it.next(), it.next()),
        (Some(1..=31), Some(m), None) if ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].contains(&m))
}

pub fn hash_file(p: &Path) -> io::Result<String> {
    let mut f = File::open(p)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 8 << 20];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(hex::encode(h.finalize()))
}

pub fn state_dir(lib: &Path) -> PathBuf {
    let d = lib.join(STATE_DIR);
    let _ = fs::create_dir_all(&d);
    d
}

/// A path in `dir` named like `name` that does not exist yet (adds _1, _2… before the extension).
pub fn free_path(dir: &Path, name: &str) -> PathBuf {
    let p = dir.join(name);
    if !p.exists() {
        return p;
    }
    let path = Path::new(name);
    let st = path.file_stem().and_then(|s| s.to_str()).unwrap_or(name);
    let ex = path.extension().and_then(|s| s.to_str()).map(|e| format!(".{e}")).unwrap_or_default();
    (1..)
        .map(|i| dir.join(format!("{st}_{i}{ex}")))
        .find(|p| !p.exists())
        .unwrap()
}

pub fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[cfg(test)]
mod day_folder_tests {
    use super::*;

    #[test]
    fn names_sort_by_date() {
        let d = |y, m, dd| day_folder(NaiveDate::from_ymd_opt(y, m, dd).unwrap());
        assert_eq!(d(2026, 12, 6), "2026-12-06");
        assert!(d(2026, 9, 30) < d(2026, 10, 1));
        assert!(is_day_folder("2026-12-06") && is_day_folder("25 Oct"));
        assert!(!is_day_folder("2026-09-11 More Kemer") && !is_day_folder("2026-12-06 RAW"));
    }
}

#[cfg(test)]
mod raw_dir_tests {
    use super::*;

    #[test]
    fn raw_folder_lives_inside_the_day() {
        let day = Path::new("/lib/2026-12-06");
        assert_eq!(raw_dir_of(day), Path::new("/lib/2026-12-06/2026-12-06 RAW"));
        assert_eq!(raw_dirs_of(day)[1], Path::new("/lib/2026-12-06 RAW"));
        assert_eq!(photo_dir_of(Path::new("/lib/2026-12-06/2026-12-06 RAW")), day);
        assert_eq!(photo_dir_of(Path::new("/lib/2026-12-06 RAW")), day);
        assert_eq!(photo_dir_of(day), day);
    }
}
