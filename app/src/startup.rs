//! What Windows runs when the user signs in, written in the user's own
//! registry (no administrator rights): `Run` every time, `RunOnce` only the
//! next time (Windows deletes the entry, then runs it).

use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ, RegCloseKey, RegCreateKeyExW,
    RegDeleteKeyValueW, RegFlushKey, RegGetValueW, RegSetValueExW,
};

pub const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
pub const RUN_ONCE: &str = r"Software\Microsoft\Windows\CurrentVersion\RunOnce";
/// Windows ignores longer commands.
const MAX_COMMAND: usize = 260;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// The command that starts this program with `arg`.
pub fn command(arg: &str) -> Option<String> {
    command_for(&std::env::current_exe().ok()?.display().to_string(), arg)
}

fn command_for(exe: &str, arg: &str) -> Option<String> {
    let command = format!("\"{exe}\" {arg}");
    (command.encode_utf16().count() <= MAX_COMMAND).then_some(command)
}

pub fn read(key: &str, name: &str) -> Option<String> {
    let (key, name) = (wide(key), wide(name));
    let mut buf = [0u16; MAX_COMMAND + 1];
    let mut size = size_of_val(&buf) as u32;
    let r = unsafe {
        RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size)
    };
    // `size` comes back in bytes and counts the final zero.
    (r == ERROR_SUCCESS).then(|| String::from_utf16_lossy(&buf[..(size as usize / 2).saturating_sub(1)]))
}

/// Writes the entry, on disk before returning: it must survive a power cut.
pub fn write(key: &str, name: &str, command: &str) -> bool {
    let (path, name, data) = (wide(key), wide(name), wide(command));
    let mut key: HKEY = std::ptr::null_mut();
    unsafe {
        let opened = RegCreateKeyExW(
            HKEY_CURRENT_USER,
            path.as_ptr(),
            0,
            std::ptr::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE | KEY_QUERY_VALUE,
            std::ptr::null(),
            &mut key,
            std::ptr::null_mut(),
        );
        if opened != ERROR_SUCCESS {
            return false;
        }
        let set = RegSetValueExW(key, name.as_ptr(), 0, REG_SZ, data.as_ptr().cast(), (data.len() * 2) as u32);
        let flushed = RegFlushKey(key);
        RegCloseKey(key);
        set == ERROR_SUCCESS && flushed == ERROR_SUCCESS
    }
}

/// Removes the entry; true when it is gone, also if it was never there.
pub fn remove(key: &str, name: &str) -> bool {
    let (key, name) = (wide(key), wide(name));
    let r = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) };
    matches!(r, ERROR_SUCCESS | ERROR_FILE_NOT_FOUND)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows_sys::Win32::System::Registry::RegDeleteTreeW;

    /// A key of its own, deleted at the end: tests never touch the real ones.
    struct TestKey(String);

    impl TestKey {
        fn new() -> Self {
            Self(format!(r"Software\Console UI test {}", std::process::id()))
        }
    }

    impl Drop for TestKey {
        fn drop(&mut self) {
            unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, wide(&self.0).as_ptr()) };
        }
    }

    #[test]
    fn writes_reads_and_removes_an_entry() {
        let key = TestKey::new();
        let command = command_for(r"C:\Program Files\Console UI\console-ui.exe", "--show-controller").unwrap();
        assert_eq!(read(&key.0, "entry"), None);
        assert!(remove(&key.0, "entry"), "removing what is not there is fine");
        assert!(write(&key.0, "entry", "older"));
        assert!(write(&key.0, "entry", &command));
        assert_eq!(read(&key.0, "entry").as_deref(), Some(command.as_str()));
        assert!(remove(&key.0, "entry"));
        assert_eq!(read(&key.0, "entry"), None);
    }

    #[test]
    fn quotes_the_path_and_refuses_what_windows_would_ignore() {
        assert_eq!(command_for(r"C:\a b\c.exe", "--x").unwrap(), r#""C:\a b\c.exe" --x"#);
        assert!(command_for(&"x".repeat(MAX_COMMAND - 6), "--x").is_some());
        assert!(command_for(&"x".repeat(MAX_COMMAND - 5), "--x").is_none());
    }
}
