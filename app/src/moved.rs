//! The app's folders carry its identifier. When a version changes it, what an
//! earlier one saved comes along: settings, learned words, icons and covers.

use std::path::{Path, PathBuf};
use std::time::Duration;

/// The files that can't be made again.
const KEEP: [&str; 2] = ["settings.json", "learned.bin"];
const TRIES: u32 = 8;
const RETRY: Duration = Duration::from_millis(250);

/// Before anything opens those folders.
pub fn bring_folders(identifier: &str) {
    for root in ["APPDATA", "LOCALAPPDATA"] {
        if let Some(root) = std::env::var_os(root) {
            bring(Path::new(&root), identifier, RETRY);
        }
    }
}

fn bring(root: &Path, identifier: &str, retry: Duration) {
    let new = root.join(identifier);
    if new.exists() {
        return;
    }
    let Some(old) = earlier(root, identifier) else { return };
    for attempt in 0..TRIES {
        if attempt > 0 {
            std::thread::sleep(retry);
        }
        if std::fs::rename(&old, &new).is_ok() {
            return;
        }
    }
    // Something still uses the old folder: a copy of what matters.
    for name in KEEP {
        if old.join(name).is_file() && std::fs::create_dir_all(&new).is_ok() {
            let _ = std::fs::copy(old.join(name), new.join(name));
        }
    }
}

/// The folder of an earlier identifier: the same but for its middle part. The
/// one used last, if there are several.
fn earlier(root: &Path, identifier: &str) -> Option<PathBuf> {
    let (first, last) = (identifier.split('.').next()?, identifier.rsplit('.').next()?);
    std::fs::read_dir(root)
        .ok()?
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| {
            let name = e.file_name();
            let parts: Vec<&str> = name.to_str().unwrap_or_default().split('.').collect();
            parts.len() == 3 && parts[0] == first && parts[2] == last && !parts[1].is_empty()
        })
        .max_by_key(|e| {
            let changed = |p: PathBuf| p.metadata().and_then(|m| m.modified()).ok();
            changed(e.path().join(KEEP[0])).or_else(|| changed(e.path()))
        })
        .map(|e| e.path())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "dev.new.app";

    struct Root(PathBuf);

    impl Root {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("console-ui-moved-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn write(&self, path: &str, text: &str) {
            let path = self.0.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }

        fn read(&self, path: &str) -> Option<String> {
            std::fs::read_to_string(self.0.join(path)).ok()
        }

        fn bring(&self) {
            bring(&self.0, ID, Duration::ZERO);
        }
    }

    impl Drop for Root {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn the_folder_is_the_one_tauri_uses() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["identifier"], crate::guard::APP_DATA);
    }

    #[test]
    fn the_whole_folder_comes_along() {
        let root = Root::new("whole");
        root.write("dev.old.app/settings.json", "mine");
        root.write("dev.old.app/covers/a.jpg", "a");
        root.write("dev.old.other/settings.json", "another app");
        root.write("com.old.app/settings.json", "another app");
        root.bring();
        assert_eq!(root.read("dev.new.app/settings.json").as_deref(), Some("mine"));
        assert_eq!(root.read("dev.new.app/covers/a.jpg").as_deref(), Some("a"));
        assert!(!root.0.join("dev.old.app").exists());
        assert!(root.0.join("dev.old.other").exists() && root.0.join("com.old.app").exists());
    }

    #[test]
    fn a_folder_already_in_use_stays() {
        let root = Root::new("stays");
        root.write("dev.old.app/settings.json", "old");
        root.write("dev.new.app/settings.json", "new");
        root.bring();
        assert_eq!(root.read("dev.new.app/settings.json").as_deref(), Some("new"));
        assert_eq!(root.read("dev.old.app/settings.json").as_deref(), Some("old"));
    }

    #[test]
    fn nothing_to_bring_makes_nothing() {
        let root = Root::new("nothing");
        root.bring();
        assert!(!root.0.join(ID).exists());
    }

    #[test]
    fn a_locked_folder_leaves_a_copy_of_the_settings() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = Root::new("locked");
        root.write("dev.old.app/settings.json", "mine");
        root.write("dev.old.app/learned.bin", "words");
        root.write("dev.old.app/events.log", "");
        let open = std::fs::OpenOptions::new().read(true).share_mode(3).open(root.0.join("dev.old.app/events.log")).unwrap();
        root.bring();
        drop(open);
        assert_eq!(root.read("dev.new.app/settings.json").as_deref(), Some("mine"));
        assert_eq!(root.read("dev.new.app/learned.bin").as_deref(), Some("words"));
    }
}
