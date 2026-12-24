//! Keeps other apps from reading the controller while it drives Windows.
//!
//! UWP/XAML apps (Start menu, Settings, Store…) read the controller themselves
//! and move their own focus, fighting the cursor. When HidHide (Nefarius,
//! MIT) is installed, Console UI registers itself as the only app allowed to
//! see the controller and hides it from everyone else in cursor, keyboard and
//! home modes; game mode shows it again. Without HidHide this does nothing.
//!
//! Uses HidHide's CLI, which needs no elevation (~20 ms per call). HidHide
//! keeps the controller hidden after a restart, so two things show it again
//! when the app can't:
//! - a tiny watchdog process (`--guard <pid>`), if the app dies;
//! - a `RunOnce` entry (`--show-controller`), if the PC shuts down, signs out
//!   or loses power, when no process can be started. It is written before
//!   hiding and removed after showing.

use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use serde::Deserialize;
use windows_sys::Win32::Foundation::{CloseHandle, ERROR_FILE_NOT_FOUND, GetLastError, HANDLE};
use windows_sys::Win32::System::Threading::{
    CreateMutexW, INFINITE, OpenMutexW, OpenProcess, PROCESS_SYNCHRONIZE, ReleaseMutex, SYNCHRONIZATION_SYNCHRONIZE, WaitForSingleObject,
};
use windows_sys::core::{PCWSTR, w};

use crate::startup;

const CLI: &str = r"C:\Program Files\Nefarius Software Solutions\HidHide\x64\HidHideCLI.exe";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const DETACHED_PROCESS: u32 = 0x0000_0008;
/// The app-data folder (the identifier in tauri.conf.json).
pub const APP_DATA: &str = "dev.alenj0x1.consoleui";

/// The argument of the sign-in entry, and the entry's name.
pub const SHOW_ARG: &str = "--show-controller";
const SHOW_ENTRY: &str = "Console UI controller";
/// Held by the Console UI that drives the controller, until it ends.
const OWNER: PCWSTR = w!("dev.alenj0x1.consoleui-controller");
/// Held while deciding and changing what HidHide does.
const TURN: PCWSTR = w!("dev.alenj0x1.consoleui-controller-turn");
const TURN_WAIT_MS: u32 = 5_000;

/// HidHide serves one program at a time (its own settings app included):
/// a call can fail and work a moment later.
const RETRY: Duration = Duration::from_millis(250);
const APP_TRIES: u32 = 4;
/// How often the app tries again after that.
pub const BUSY_RETRY: Duration = Duration::from_secs(2);
/// And after a minute of that: its driver may not be running at all, as before
/// the restart its installer asks for.
pub const LONG_BUSY_RETRY: Duration = Duration::from_secs(15);
pub const LONG_BUSY: u32 = 20;
/// Nobody else will show it: keep trying for half a minute.
const RELEASE_TRIES: u32 = 120;
/// Windows may still be going through its sign-in entries.
const SIGN_IN_SETTLE: Duration = Duration::from_secs(10);
/// The try of `release` that comes after that time.
const SETTLED_TRY: u32 = (SIGN_IN_SETTLE.as_millis() / RETRY.as_millis()) as u32;

/// Why the controller is still as it was.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Blocked {
    /// HidHide didn't answer: worth trying again.
    Busy,
    /// The sign-in entry can't be written, so hiding would not be safe.
    NoEntry,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Device {
    present: bool,
    device_instance_path: String,
    base_container_device_instance_path: String,
}

#[derive(Deserialize)]
struct Group {
    devices: Vec<Device>,
}

#[derive(Default)]
pub struct Guard {
    /// Last state sent, to skip redundant calls.
    hidden: Mutex<Option<bool>>,
}

fn cli() -> Option<PathBuf> {
    let p = PathBuf::from(CLI);
    p.is_file().then_some(p)
}

fn run(args: &[&str]) -> Option<String> {
    let out = Command::new(cli()?).args(args).creation_flags(CREATE_NO_WINDOW).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

impl Guard {
    pub fn available() -> bool {
        cli().is_some()
    }

    /// Allows this exe and hides every connected game controller (each HID
    /// child and its USB container, which is what XInput opens). Safe to
    /// repeat, e.g. when a new controller connects. False when HidHide didn't
    /// take it: hiding then would hide the controller from this app too.
    pub fn register(&self) -> bool {
        if !Self::available() {
            return true;
        }
        let done = (0..APP_TRIES).any(|attempt| {
            if attempt > 0 {
                ThisPc.wait(RETRY);
            }
            let _turn = ThisPc.turn();
            allow_and_list()
        });
        // A new device list must be re-applied with the current cloak state.
        *self.hidden.lock().unwrap() = None;
        done
    }

    /// Tells the sign-in entry and the watchdogs that this process drives the
    /// controller from now on.
    pub fn claim() {
        // Never closed: Windows does it when the process ends, however it ends.
        unsafe { CreateMutexW(std::ptr::null(), 0, OWNER) };
    }

    pub fn set_hidden(&self, hidden: bool) -> Result<(), Blocked> {
        if !Self::available() {
            return Ok(());
        }
        let mut last = self.hidden.lock().unwrap();
        if *last == Some(hidden) {
            return Ok(());
        }
        set_cloak(&ThisPc, hidden)?;
        *last = Some(hidden);
        Ok(())
    }
}

fn allow_and_list() -> bool {
    let Ok(exe) = std::env::current_exe() else { return false };
    let Some(json) = run(&["--dev-gaming"]) else { return false };
    let groups: Vec<Group> = serde_json::from_str(&json).unwrap_or_default();
    let mut args: Vec<String> = vec!["--app-reg".into(), exe.display().to_string()];
    let mut seen = Vec::new();
    for d in groups.iter().flat_map(|g| &g.devices).filter(|d| d.present) {
        for path in [&d.device_instance_path, &d.base_container_device_instance_path] {
            if !path.is_empty() && !seen.contains(path) {
                seen.push(path.clone());
                args.push("--dev-hide".into());
                args.push(path.clone());
            }
        }
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    run(&refs).is_some()
}

/// What hiding and showing the controller needs from the PC.
trait Pc {
    fn installed(&self) -> bool;
    /// A Console UI drives the controller now.
    fn owned(&self) -> bool;
    fn turn(&self) -> Option<Turn>;
    fn cloak(&self, on: bool) -> bool;
    /// Leaves the sign-in entry written.
    fn arm(&self) -> bool;
    fn disarm(&self);
    fn wait(&self, time: Duration);
}

/// Hides or shows the controller for the running app.
fn set_cloak(pc: &impl Pc, hidden: bool) -> Result<(), Blocked> {
    for attempt in 0..APP_TRIES {
        if attempt > 0 {
            pc.wait(RETRY);
        }
        let _turn = pc.turn();
        // Without the entry, a power cut would leave the controller hidden.
        if hidden && !pc.arm() {
            return Err(Blocked::NoEntry);
        }
        if pc.cloak(hidden) {
            if !hidden {
                pc.disarm();
            }
            return Ok(());
        }
    }
    Err(Blocked::Busy)
}

/// Shows the controller when no Console UI is left to do it. False when
/// HidHide never answered and it is left for the next sign-in.
fn release(pc: &impl Pc) -> bool {
    if pc.owned() {
        pc.wait(SIGN_IN_SETTLE);
    }
    for attempt in 0..RELEASE_TRIES {
        if attempt > 0 {
            pc.wait(RETRY);
        }
        let _turn = pc.turn();
        if !pc.installed() {
            pc.disarm();
            return true;
        }
        if pc.owned() {
            // Windows deleted the entry to run us; the app still counts on it.
            pc.arm();
            return true;
        }
        if pc.cloak(false) {
            pc.disarm();
            return true;
        }
        // Still hidden: the entry stays for the next sign-in from here on.
        if attempt == SETTLED_TRY {
            pc.arm();
        }
    }
    false
}

/// `release` in a process of its own, which has no app log open.
fn release_and_log() {
    if !release(&ThisPc)
        && let Some(data) = std::env::var_os("APPDATA")
    {
        let events = crate::events::Events::default();
        events.open(PathBuf::from(data).join(APP_DATA));
        events.log("HidHide ocupado: el control queda oculto hasta el próximo inicio de sesión");
    }
}

struct ThisPc;

impl Pc for ThisPc {
    fn installed(&self) -> bool {
        Guard::available()
    }

    fn owned(&self) -> bool {
        mutex_exists(OWNER)
    }

    fn turn(&self) -> Option<Turn> {
        Turn::take(TURN)
    }

    fn cloak(&self, on: bool) -> bool {
        run(&[if on { "--cloak-on" } else { "--cloak-off" }]).is_some()
    }

    fn arm(&self) -> bool {
        startup::command(SHOW_ARG).is_some_and(|c| {
            startup::read(startup::RUN_ONCE, SHOW_ENTRY).as_ref() == Some(&c) || startup::write(startup::RUN_ONCE, SHOW_ENTRY, &c)
        })
    }

    fn disarm(&self) {
        startup::remove(startup::RUN_ONCE, SHOW_ENTRY);
    }

    fn wait(&self, time: Duration) {
        std::thread::sleep(time);
    }
}

fn mutex_exists(name: PCWSTR) -> bool {
    unsafe {
        let h = OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, 0, name);
        if h.is_null() {
            // Any other error (one started as administrator) means it is there.
            return GetLastError() != ERROR_FILE_NOT_FOUND;
        }
        CloseHandle(h);
        true
    }
}

/// One process at a time; given back on drop, or by Windows if it dies.
struct Turn(HANDLE);

impl Turn {
    /// None when it can't be had: better to go on than to leave the
    /// controller as it is.
    fn take(name: PCWSTR) -> Option<Self> {
        use windows_sys::Win32::Foundation::{WAIT_ABANDONED, WAIT_OBJECT_0};
        unsafe {
            let h = CreateMutexW(std::ptr::null(), 0, name);
            if h.is_null() {
                return None;
            }
            if matches!(WaitForSingleObject(h, TURN_WAIT_MS), WAIT_OBJECT_0 | WAIT_ABANDONED) {
                return Some(Self(h));
            }
            CloseHandle(h);
            None
        }
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        unsafe {
            ReleaseMutex(self.0);
            CloseHandle(self.0);
        }
    }
}

/// Starts the watchdog for this process (only when HidHide is installed).
pub fn spawn_watchdog() {
    if !Guard::available() {
        return;
    }
    if let Ok(exe) = std::env::current_exe() {
        let _ = Command::new(exe)
            .args(["--guard", &std::process::id().to_string()])
            .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
            .spawn();
    }
}

/// Watchdog entry: waits for `pid` to end, then shows the controller.
pub fn watchdog(pid: u32) {
    unsafe {
        let h = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        // Null: it ended already.
        if !h.is_null() {
            WaitForSingleObject(h, INFINITE);
            CloseHandle(h);
        }
    }
    release_and_log();
}

/// Sign-in entry: shows the controller if the last session ended without
/// doing it and no Console UI is running.
pub fn show_at_sign_in() {
    release_and_log();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    /// A PC that remembers what HidHide and the registry would.
    struct FakePc {
        installed: bool,
        owned: Cell<bool>,
        /// A Console UI starts or ends during the first wait.
        owned_after_wait: Option<bool>,
        hidden: Cell<bool>,
        entry: Cell<bool>,
        registry_works: bool,
        /// HidHide calls that fail before one works.
        busy: Cell<u32>,
        waited: Cell<Duration>,
        /// (hidden, entry) after every change: what a power cut would leave.
        states: RefCell<Vec<(bool, bool)>>,
    }

    impl FakePc {
        fn new(hidden: bool, entry: bool) -> Self {
            Self {
                installed: true,
                owned: Cell::new(false),
                owned_after_wait: None,
                hidden: Cell::new(hidden),
                entry: Cell::new(entry),
                registry_works: true,
                busy: Cell::new(0),
                waited: Cell::new(Duration::ZERO),
                states: RefCell::default(),
            }
        }

        fn note(&self) {
            self.states.borrow_mut().push((self.hidden.get(), self.entry.get()));
        }

        fn now(&self) -> (bool, bool) {
            (self.hidden.get(), self.entry.get())
        }

        fn always_recoverable(&self) -> bool {
            self.states.borrow().iter().all(|&(hidden, entry)| !hidden || entry)
        }
    }

    impl Pc for FakePc {
        fn installed(&self) -> bool {
            self.installed
        }
        fn owned(&self) -> bool {
            self.owned.get()
        }
        fn turn(&self) -> Option<Turn> {
            None
        }
        fn cloak(&self, on: bool) -> bool {
            if self.busy.get() > 0 {
                self.busy.set(self.busy.get() - 1);
                return false;
            }
            self.hidden.set(on);
            self.note();
            true
        }
        fn arm(&self) -> bool {
            self.entry.set(self.entry.get() || self.registry_works);
            self.note();
            self.entry.get()
        }
        fn disarm(&self) {
            self.entry.set(false);
            self.note();
        }
        fn wait(&self, time: Duration) {
            self.waited.set(self.waited.get() + time);
            if let Some(owned) = self.owned_after_wait {
                self.owned.set(owned);
            }
        }
    }

    const HIDDEN_WITH_ENTRY: (bool, bool) = (true, true);
    const SHOWN: (bool, bool) = (false, false);

    #[test]
    fn a_power_cut_at_any_step_leaves_the_entry_if_hidden() {
        let pc = FakePc::new(false, false);
        assert_eq!(set_cloak(&pc, true), Ok(()));
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
        assert_eq!(set_cloak(&pc, false), Ok(()));
        assert_eq!(pc.now(), SHOWN);
        assert!(pc.always_recoverable(), "{:?}", pc.states.borrow());
    }

    #[test]
    fn never_hides_without_the_entry() {
        let pc = FakePc { registry_works: false, ..FakePc::new(false, false) };
        assert_eq!(set_cloak(&pc, true), Err(Blocked::NoEntry));
        assert_eq!(pc.now(), SHOWN);
    }

    #[test]
    fn a_failed_show_keeps_the_entry() {
        let pc = FakePc::new(true, true);
        pc.busy.set(u32::MAX);
        assert_eq!(set_cloak(&pc, false), Err(Blocked::Busy));
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
    }

    #[test]
    fn a_busy_hidhide_is_tried_again() {
        let pc = FakePc::new(false, false);
        pc.busy.set(APP_TRIES - 1);
        assert_eq!(set_cloak(&pc, true), Ok(()));
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
    }

    // At sign-in Windows has already deleted the entry: (true, false).

    #[test]
    fn sign_in_without_the_app_shows_the_controller() {
        let pc = FakePc::new(true, false);
        release(&pc);
        assert_eq!(pc.now(), SHOWN);
        assert_eq!(pc.waited.get(), Duration::ZERO);
    }

    #[test]
    fn sign_in_with_the_app_running_only_writes_the_entry_back() {
        let pc = FakePc::new(true, false);
        pc.owned.set(true);
        release(&pc);
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
        assert_eq!(pc.waited.get(), SIGN_IN_SETTLE);
    }

    #[test]
    fn sign_in_when_the_app_starts_while_hidhide_is_busy() {
        let pc = FakePc { owned_after_wait: Some(true), ..FakePc::new(true, false) };
        pc.busy.set(1);
        release(&pc);
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
    }

    #[test]
    fn an_app_that_ends_meanwhile_does_not_leave_it_hidden() {
        let pc = FakePc { owned_after_wait: Some(false), ..FakePc::new(true, false) };
        pc.owned.set(true);
        release(&pc);
        assert_eq!(pc.now(), SHOWN);
    }

    #[test]
    fn a_hidhide_busy_for_too_long_is_left_for_the_next_sign_in() {
        let pc = FakePc::new(true, false);
        pc.busy.set(u32::MAX);
        assert!(!release(&pc));
        assert_eq!(pc.now(), HIDDEN_WITH_ENTRY);
        assert_eq!(pc.waited.get(), RETRY * (RELEASE_TRIES - 1));
    }

    #[test]
    fn a_busy_sign_in_writes_the_entry_back_once_windows_is_done_with_its_own() {
        let pc = FakePc::new(true, false);
        pc.busy.set(SETTLED_TRY + 5);
        assert!(release(&pc));
        assert_eq!(pc.now(), SHOWN);
        assert_eq!(pc.states.borrow().first(), Some(&HIDDEN_WITH_ENTRY));
        assert_eq!(RETRY * SETTLED_TRY, SIGN_IN_SETTLE);
    }

    #[test]
    fn without_hidhide_nothing_stays_behind() {
        let pc = FakePc { installed: false, ..FakePc::new(false, true) };
        release(&pc);
        assert_eq!(pc.now(), SHOWN);
    }

    #[test]
    fn the_watchdog_clears_the_entry_of_a_dead_app() {
        let pc = FakePc::new(true, true);
        release(&pc);
        assert_eq!(pc.now(), SHOWN);
        assert!(pc.always_recoverable());
    }

    #[test]
    fn a_mutex_is_seen_while_held_and_turns_are_taken_one_by_one() {
        let name: Vec<u16> = format!("console-ui-test-{}\0", std::process::id()).encode_utf16().collect();
        assert!(!mutex_exists(name.as_ptr()));
        let turn = Turn::take(name.as_ptr()).expect("free");
        assert!(mutex_exists(name.as_ptr()));
        let other = name.clone();
        let waiting = std::thread::spawn(move || {
            let _turn = Turn::take(other.as_ptr()).expect("given back");
            std::time::Instant::now()
        });
        std::thread::sleep(Duration::from_millis(100));
        let given_back = std::time::Instant::now();
        drop(turn);
        assert!(waiting.join().unwrap() >= given_back);
        assert!(!mutex_exists(name.as_ptr()));
    }
}
