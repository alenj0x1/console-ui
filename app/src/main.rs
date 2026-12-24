//! Console UI desktop app: hosts the input engine, the on-screen keyboard and
//! the home screen.
//! Opening the app shows the home screen; `--background` starts it quietly
//! in the tray (e.g. with Windows). `--lab` opens the typing lab instead.
//! The tray icon opens the home screen on click and has a small menu.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod admin;
mod audio;
mod events;
mod guard;
mod home;
mod i18n;
mod library;
mod media;
mod moved;
mod overlay;
mod sources;
mod startup;
mod store;
mod guide;
mod prefs;
mod radial;
mod songinfo;
mod switcher;
mod tv;
mod welcome;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use padcore::{Engine, EngineConfig, Event, Hover, Mode, hover, inject};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use serde::Serialize;
use store::Store;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

const ACTIVE_TICK: Duration = Duration::from_millis(4);
const IDLE_TICK: Duration = Duration::from_millis(16);
const IDLE_AFTER: Duration = Duration::from_secs(3);
const NO_PAD_TICK: Duration = Duration::from_millis(500);
/// Longest text one keyboard action may type (a key or a suggestion).
const MAX_TYPED: usize = 32;
/// Learned words are written to disk at most this often (and on exit).
const SAVE_EVERY: Duration = Duration::from_secs(15);
/// How often cursor mode checks whether an admin window has the focus.
const ADMIN_CHECK_EVERY: Duration = Duration::from_millis(400);
/// After a click, the app needs a moment to move the focus to what was clicked.
const CLICK_SETTLE: Duration = Duration::from_millis(150);
/// Programs whose password prompts look like any other text (sudo, ssh,
/// runas, a remote desktop): nothing typed there is learned.
const UNMARKED_PASSWORDS: [&str; 8] =
    ["conhost.exe", "OpenConsole.exe", "WindowsTerminal.exe", "cmd.exe", "powershell.exe", "pwsh.exe", "mstsc.exe", "msrdc.exe"];
/// How often the controller's battery is read (it changes slowly).
const BATTERY_CHECK_EVERY: Duration = Duration::from_secs(30);
/// A controller found this soon after start was already there: no notice.
const QUIET_START: Duration = Duration::from_secs(5);
const PAD_NOTICE_FOR: Duration = Duration::from_secs(4);
/// The admin-window notice shows for a moment, not for as long as that
/// window is in front (B still hands the focus back after it hides).
const ADMIN_NOTICE_FOR: Duration = Duration::from_secs(5);

enum EngineCmd {
    SetMode(Mode),
    SetRumble(bool),
    SetTuning(padcore::Tuning),
    Stop,
}

struct AppState {
    cmd: Mutex<Sender<EngineCmd>>,
    engine: Mutex<Option<JoinHandle<()>>>,
    /// Labs start from a neutral keyboard: no learned words, nothing learned.
    lab: bool,
    /// Current mode, mirrored for the tray menu.
    mode: AtomicU8,
    /// Mode the guide was opened from (a mode code).
    guide_from: AtomicU8,
    /// A game the user took the controller back from (tray): not handed to
    /// it again automatically while it stays in front.
    declined: std::sync::atomic::AtomicIsize,
    /// The controller's last battery reading, for the guide.
    battery: Mutex<Option<padcore::xinput::Battery>>,
}

impl AppState {
    fn send(&self, m: Mode) {
        if let Ok(tx) = self.cmd.lock() {
            let _ = tx.send(EngineCmd::SetMode(m));
        }
    }

    fn set_tuning(&self, t: padcore::Tuning) {
        if let Ok(tx) = self.cmd.lock() {
            let _ = tx.send(EngineCmd::SetTuning(t));
        }
    }

    fn set_rumble(&self, on: bool) {
        if let Ok(tx) = self.cmd.lock() {
            let _ = tx.send(EngineCmd::SetRumble(on));
        }
    }
}

fn mode_code(m: Mode) -> u8 {
    match m {
        Mode::Off => 0,
        Mode::Cursor => 1,
        Mode::Keyboard => 2,
        Mode::Home => 3,
        Mode::Guide => 4,
    }
}

#[derive(Serialize)]
struct KeyboardConfig {
    languages: Vec<String>,
    available: Vec<&'static str>,
    /// None in the lab, which picks its own.
    layout: Option<String>,
    suggest: bool,
    learn: bool,
    learned: store::Learned,
}

fn mode_name(m: Mode) -> &'static str {
    match m {
        Mode::Off => "off",
        Mode::Cursor => "cursor",
        Mode::Keyboard => "keyboard",
        Mode::Home => "home",
        Mode::Guide => "guide",
    }
}

/// HidHide changes, applied in order by one thread and always for the mode
/// the app is in when they run (a burst of mode changes can't leave the
/// controller hidden from a game).
struct Cloak(Mutex<Sender<bool>>);

impl Cloak {
    /// `register`: add the app to HidHide's allowed list first (on connect).
    fn sync(&self, register: bool) {
        let _ = self.0.lock().unwrap().send(register);
    }
}

fn cloak_worker(app: AppHandle, rx: Receiver<bool>) {
    // Nothing is hidden before HidHide lets this app see the controller.
    let mut register = true;
    // Rounds in a row with no answer.
    let mut busy = 0;
    loop {
        // HidHide's settings app can stay open for long: a game that came to
        // the front meanwhile still has to get the controller.
        let asked = if busy > 0 {
            match rx.recv_timeout(if busy < guard::LONG_BUSY { guard::BUSY_RETRY } else { guard::LONG_BUSY_RETRY }) {
                Err(RecvTimeoutError::Disconnected) => return,
                asked => asked.unwrap_or(false),
            }
        } else {
            let Ok(asked) = rx.recv() else { return };
            asked
        };
        register |= asked;
        while let Ok(r) = rx.try_recv() {
            register |= r;
        }
        let g = app.state::<guard::Guard>();
        register = register && !g.register();
        let hide = app.state::<AppState>().mode.load(Ordering::Relaxed) != mode_code(Mode::Off);
        let done = if hide && register { Err(guard::Blocked::Busy) } else { g.set_hidden(hide) };
        let was_busy = busy > 0;
        busy = if done == Err(guard::Blocked::Busy) { busy + 1 } else { 0 };
        match done {
            Err(guard::Blocked::Busy) if !was_busy => app.state::<events::Events>().log("HidHide ocupado: se vuelve a intentar"),
            Err(guard::Blocked::NoEntry) => app
                .state::<events::Events>()
                .log("HidHide: el control no se oculta, porque no se pudo dejar la orden que lo muestra al iniciar sesión"),
            Ok(()) if was_busy => app.state::<events::Events>().log("HidHide respondió"),
            _ => {}
        }
    }
}

fn apply_mode(app: &AppHandle, m: Mode) {
    let before = app.state::<AppState>().mode.swap(mode_code(m), Ordering::Relaxed);
    if m == Mode::Guide && before != mode_code(Mode::Guide) {
        app.state::<AppState>().guide_from.store(before, Ordering::Relaxed);
    }
    app.state::<events::Events>().log(&format!("modo {}", mode_name(m)));
    if !app.state::<AppState>().lab {
        // Games get the controller only in game mode; otherwise only we see it.
        app.state::<Cloak>().sync(false);
    }
    overlay::set_visible(app, m == Mode::Keyboard);
    home::set_visible(app, m == Mode::Home);
    guide::set_visible(app, m == Mode::Guide);
    let _ = app.emit("mode", mode_name(m));
}

/// Game mode follows the games: a game coming to the front (from anywhere,
/// not only the home screen) gets the controller, and when the game it was
/// handed to closes, the cursor comes back.
fn follow_games(app: &AppHandle, engine: &mut Engine, playing: &mut Option<isize>) {
    let state = app.state::<AppState>();
    let dirs = app.state::<guide::GuideState>().game_dirs.lock().unwrap().clone();
    let auto = app.state::<Store>().settings.lock().unwrap().auto_game;
    match engine.mode() {
        Mode::Cursor if auto => {
            let Some((hwnd, program, why)) = switcher::foreground_game(&dirs) else {
                state.declined.store(0, Ordering::Relaxed);
                return;
            };
            if state.declined.load(Ordering::Relaxed) == hwnd as isize {
                return;
            }
            app.state::<events::Events>().log(&format!("juego al frente: {program} ({why}); el control pasa al juego"));
            *playing = Some(hwnd as isize);
            if let Some(path) = switcher::program_of(hwnd) {
                home::game_started(app, hwnd as isize, &path);
            }
            engine.set_mode(Mode::Off);
            apply_mode(app, Mode::Off);
            overlay::flash_notice(app, "game", "", Duration::from_secs(4));
        }
        Mode::Off => match *playing {
            Some(g) if !switcher::alive(g as _) => {
                app.state::<events::Events>().log("el juego se cerró; vuelve el cursor");
                *playing = None;
                engine.set_mode(Mode::Cursor);
                apply_mode(app, Mode::Cursor);
            }
            // Game mode from the home screen, the tray or the guide: follow
            // the game in front once it shows up, also when another game
            // was followed before.
            _ => {
                if let Some((h, _, _)) = switcher::foreground_game(&dirs).filter(|(h, _, _)| Some(*h as isize) != *playing) {
                    *playing = Some(h as isize);
                    if let Some(path) = switcher::program_of(h) {
                        home::game_started(app, h as isize, &path);
                    }
                }
            }
        },
        _ => {}
    }
}

fn engine_loop(app: AppHandle, rx: Receiver<EngineCmd>, lab: bool, open_home: bool) {
    let profile = padcore::profile("asistido").expect("built-in profile");
    let mut cfg = EngineConfig::with_profile(profile);
    cfg.keyboard_enabled = true;
    cfg.keyboard_locked = lab;
    cfg.guide_enabled = !lab;
    cfg.radial_slots = if lab { 0 } else { radial::SLOT_COUNT };
    let stop = Arc::new(AtomicBool::new(false));
    let hover_state = Hover::new();
    let probe = hover::spawn_probe(hover_state.clone(), stop.clone());
    let mut engine = Engine::new(cfg).with_hover(hover_state);
    {
        let settings = app.state::<Store>().settings.lock().unwrap().clone();
        engine.set_rumble(settings.rumble);
        // The lab measures the plain profile.
        if !lab {
            engine.set_tuning(prefs::tuning(&settings));
        }
    }
    let mut events = Vec::new();
    // LT + D-pad: the accessibility tree is read on its own thread, in order,
    // each jump from where the last one left the cursor.
    let (jump_tx, jump_rx) = mpsc::channel::<hover::Toward>();
    std::thread::Builder::new()
        .name("jump".into())
        .spawn(move || {
            while let Ok(mut toward) = jump_rx.recv() {
                // Presses that piled up while the last search ran: only the
                // latest counts, so the cursor never keeps jumping after you let go.
                while let Ok(t) = jump_rx.try_recv() {
                    toward = t;
                }
                if let Some((x, y)) = hover::nearest_clickable(inject::cursor_pos(), toward) {
                    inject::move_to(x, y);
                }
            }
        })
        .expect("spawn jump thread");
    // Admin window in front: its handle (as a number) and title, shown in the notice.
    let mut blocked_by: Option<isize> = None;
    let mut blocked_title = String::new();
    let mut last_admin_check = std::time::Instant::now();
    // The game that has the controller (game mode): when it closes, the
    // cursor comes back.
    let mut playing: Option<isize> = None;
    let started = std::time::Instant::now();
    let mut last_battery_check = started;
    if open_home {
        engine.set_mode(Mode::Home);
        apply_mode(&app, Mode::Home);
    }
    loop {
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                EngineCmd::SetMode(m) => {
                    engine.set_mode(m);
                    apply_mode(&app, m);
                }
                EngineCmd::SetRumble(on) => engine.set_rumble(on),
                EngineCmd::SetTuning(t) => engine.set_tuning(t),
                EngineCmd::Stop => {
                    stop.store(true, Ordering::Relaxed);
                    let _ = probe.join();
                    return; // dropping the engine releases held buttons
                }
            }
        }
        if last_admin_check.elapsed() >= ADMIN_CHECK_EVERY {
            last_admin_check = std::time::Instant::now();
            let now = if engine.mode() == Mode::Cursor && !lab { admin::elevated_foreground() } else { None };
            let key = now.as_ref().map(|f| f.hwnd as isize);
            if key != blocked_by {
                blocked_by = key;
                engine.set_blocked(now.is_some());
                if let Some(f) = &now {
                    let left = padcore::inject::button_is_down(padcore::inject::MouseButton::Left);
                    app.state::<events::Events>().log(&format!("ventana de administrador al frente (izquierdo presionado: {left})"));
                    blocked_title = f.title.clone();
                    overlay::flash_notice(&app, "admin", &blocked_title, ADMIN_NOTICE_FOR);
                } else {
                    overlay::hide_notice(&app, "admin");
                }
            }
            if !lab {
                follow_games(&app, &mut engine, &mut playing);
            }
        }
        if engine.connected() && last_battery_check.elapsed() >= BATTERY_CHECK_EVERY {
            last_battery_check = std::time::Instant::now();
            update_battery(&app, &engine, !lab);
        }
        engine.step(&mut events);
        for e in events.drain(..) {
            match e {
                Event::ModeChanged(m) => apply_mode(&app, m),
                Event::Rescue => {
                    if let Some(from) = blocked_by.take() {
                        app.state::<events::Events>().log("B: devolver el foco");
                        engine.set_blocked(false);
                        overlay::rescue(&app, from);
                        let h = app.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(500));
                            let left = padcore::inject::button_is_down(padcore::inject::MouseButton::Left);
                            h.state::<events::Events>().log(&format!("tras B (izquierdo presionado: {left})"));
                        });
                    }
                }
                Event::Click if !lab => {
                    // A click into a text field opens the keyboard there.
                    let h = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(CLICK_SETTLE);
                        let state = h.state::<AppState>();
                        if state.mode.load(Ordering::Relaxed) != mode_code(Mode::Cursor) {
                            return;
                        }
                        let at = inject::cursor_pos();
                        if hover::focused_text_field().is_some_and(|f| f.contains(at)) {
                            h.state::<events::Events>().log("clic en un campo de texto: teclado");
                            state.send(Mode::Keyboard);
                        }
                    });
                }
                Event::Click => {}
                Event::Jump(toward) => {
                    let _ = jump_tx.send(toward);
                }
                Event::Radial(r) => radial::handle(&app, r),
                Event::Ui(u) => {
                    let target = match engine.mode() {
                        Mode::Home => home::LABEL,
                        Mode::Guide => guide::LABEL,
                        _ => overlay::LABEL,
                    };
                    let _ = app.emit_to(target, "pad", u);
                }
                Event::Connected(slot) => {
                    let _ = app.emit("pad-connected", true);
                    // Already low when it connects: say so too (not in the lab).
                    let battery = update_battery(&app, &engine, !lab);
                    last_battery_check = std::time::Instant::now();
                    if !lab {
                        app.state::<events::Events>().log(&format!("control conectado (ranura {slot})"));
                        app.state::<Cloak>().sync(true);
                        if blocked_by.is_some() {
                            // It is back, but Windows won't let it move the
                            // cursor over that window: say why, and that B helps.
                            overlay::flash_notice(&app, "admin", &blocked_title, ADMIN_NOTICE_FOR);
                        } else if started.elapsed() > QUIET_START {
                            overlay::flash_notice(&app, "connected", battery_words(battery), PAD_NOTICE_FOR);
                        }
                    }
                }
                Event::Disconnected => {
                    let _ = app.emit("pad-connected", false);
                    *app.state::<AppState>().battery.lock().unwrap() = None;
                    let _ = app.emit("battery", None::<padcore::xinput::Battery>);
                    if !lab {
                        app.state::<events::Events>().log("control desconectado");
                        overlay::flash_notice(&app, "disconnected", "", PAD_NOTICE_FOR);
                    }
                }
            }
        }
        let tick = if !engine.connected() {
            NO_PAD_TICK
        } else if matches!(engine.mode(), Mode::Keyboard | Mode::Home | Mode::Guide) || engine.idle_for() <= IDLE_AFTER {
            ACTIVE_TICK
        } else {
            IDLE_TICK
        };
        std::thread::sleep(tick);
    }
}

/// Reads the battery, tells the pages and, when `warn`, shows a notice the
/// moment it drops to low.
fn update_battery(app: &AppHandle, engine: &Engine, warn: bool) -> Option<padcore::xinput::Battery> {
    let now = engine.battery();
    let before = std::mem::replace(&mut *app.state::<AppState>().battery.lock().unwrap(), now);
    if now != before {
        let _ = app.emit("battery", now);
    }
    let low = |b: Option<padcore::xinput::Battery>| b.is_some_and(|b| !b.wired && b.level <= 1);
    if warn && low(now) && !low(before) {
        app.state::<events::Events>().log("batería baja del control");
        overlay::flash_notice(app, "battery", "", PAD_NOTICE_FOR);
    }
    now
}

/// The tray menu's items, relabelled when the language changes.
struct Tray([MenuItem<tauri::Wry>; 4]);

/// Puts the interface language from the settings in use: the tray menu and
/// the window titles follow at once (the pages follow "preferences").
pub(crate) fn apply_language(app: &AppHandle) {
    i18n::set(i18n::chosen(&app.state::<Store>().settings.lock().unwrap()));
    let titles = [
        (home::LABEL, "title.home"),
        (guide::LABEL, "title.guide"),
        (overlay::LABEL, "title.keyboard"),
        (overlay::NOTICE, "title.notice"),
        (radial::LABEL, "title.radial"),
        (welcome::LABEL, "title.welcome"),
    ];
    for (label, key) in titles {
        if let Some(w) = app.get_webview_window(label) {
            let _ = w.set_title(i18n::t(key));
        }
    }
    if let Some(tray) = app.try_state::<Tray>() {
        // The games item says what it does now (see the tray's menu events).
        let off = app.state::<AppState>().mode.load(Ordering::Relaxed) == mode_code(Mode::Off);
        let keys = ["tray.home", "tray.keyboard", if off { "tray.windows" } else { "tray.games" }, "tray.quit"];
        for (item, key) in tray.0.iter().zip(keys) {
            let _ = item.set_text(i18n::t(key));
        }
    }
}

fn battery_words(b: Option<padcore::xinput::Battery>) -> &'static str {
    match b {
        Some(b) if b.wired => i18n::t("battery.wired"),
        Some(b) => i18n::t(["battery.0", "battery.1", "battery.2", "battery.3"][b.level as usize]),
        None => "",
    }
}

#[tauri::command]
fn pad_battery(state: State<AppState>) -> Option<padcore::xinput::Battery> {
    *state.battery.lock().unwrap()
}

/// Commands that type, launch, read learned words or power off answer only
/// the windows that use them: a bug in another page can't reach them.
pub(crate) fn only_from(webview: &tauri::Webview, labels: &[&str]) -> Result<(), String> {
    if labels.contains(&webview.label()) { Ok(()) } else { Err(i18n::t("err.not_allowed").into()) }
}

#[tauri::command]
fn current_mode(state: State<AppState>) -> &'static str {
    match state.mode.load(Ordering::Relaxed) {
        0 => "off",
        2 => "keyboard",
        3 => "home",
        4 => "guide",
        _ => "cursor",
    }
}

/// Logs where the keyboard is typing (the program, never the text), at most
/// once per foreground program change.
#[tauri::command]
fn note_typing(webview: tauri::Webview, events: State<events::Events>, last: State<Mutex<String>>) {
    if crate::only_from(&webview, &[overlay::LABEL, "lab"]).is_err() {
        return;
    }
    let now = events::foreground_program();
    if let Ok(mut l) = last.lock() {
        if *l != now {
            *l = now;
            events.log("teclado: escribiendo");
        }
    }
}

#[tauri::command]
fn type_text(webview: tauri::Webview, app: AppHandle, text: String) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    if !valid_typed(&text) {
        return Err("texto no permitido".into());
    }
    inject::type_text(&text);
    overlay::follow_caret(&app);
    Ok(())
}

fn valid_typed(text: &str) -> bool {
    !text.is_empty() && text.chars().count() <= MAX_TYPED && !text.chars().any(char::is_control)
}

/// Swaps the word being typed for a suggestion.
#[tauri::command]
fn replace_word(webview: tauri::Webview, app: AppHandle, delete: usize, text: String) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    if delete > MAX_TYPED || !valid_typed(&text) {
        return Err("reemplazo no permitido".into());
    }
    inject::replace_text(delete, &text);
    overlay::follow_caret(&app);
    Ok(())
}

#[tauri::command]
fn press_key(webview: tauri::Webview, app: AppHandle, events: State<events::Events>, key: String) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    if key == "enter" {
        events.log("teclado: intro");
    }
    if !inject::key_named(&key) {
        return Err(format!("tecla desconocida: {key}"));
    }
    overlay::follow_caret(&app);
    Ok(())
}

#[tauri::command]
fn set_mode(webview: tauri::Webview, state: State<AppState>, mode: String) -> Result<(), String> {
    crate::only_from(&webview, &[home::LABEL, "lab"])?;
    let m = match mode.as_str() {
        "off" => Mode::Off,
        "cursor" => Mode::Cursor,
        "keyboard" => Mode::Keyboard,
        "home" => Mode::Home,
        _ => return Err(format!("modo desconocido: {mode}")),
    };
    state.cmd.lock().map_err(|e| e.to_string())?.send(EngineCmd::SetMode(m)).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_layout(webview: tauri::Webview, app: AppHandle, layout: String) -> Result<(), String> {
    crate::only_from(&webview, &["lab"])?;
    if !matches!(layout.as_str(), "grid" | "split") {
        return Err(format!("diseño desconocido: {layout}"));
    }
    app.emit_to(overlay::LABEL, "layout", layout).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_suggest(webview: tauri::Webview, app: AppHandle, on: bool) -> Result<(), String> {
    crate::only_from(&webview, &["lab"])?;
    app.emit_to(overlay::LABEL, "suggest", on).map_err(|e| e.to_string())
}

#[tauri::command]
fn keyboard_config(webview: tauri::Webview, state: State<AppState>, store: State<Store>) -> Result<KeyboardConfig, String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    let settings = store.settings.lock().map_err(|e| e.to_string())?.clone();
    Ok(KeyboardConfig {
        languages: settings.languages,
        available: store::LANGUAGES.to_vec(),
        layout: if state.lab { None } else { Some(settings.keyboard_layout) },
        suggest: settings.suggestions || state.lab,
        learn: !state.lab && settings.learn,
        learned: if state.lab { store::Learned::default() } else { store.learned.lock().map_err(|e| e.to_string())?.clone() },
    })
}

#[tauri::command]
fn set_languages(webview: tauri::Webview, store: State<Store>, languages: Vec<String>) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    store.set_languages(languages)
}

#[tauri::command]
async fn learn_word(webview: tauri::Webview, app: AppHandle, prev: String, word: String) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab"])?;
    // Checked again here, as the page may not know yet that the focus moved
    // to a password (sign-ins that ask for it on a second page).
    let password = tauri::async_runtime::spawn_blocking(padcore::hover::focused_is_password).await.unwrap_or(true);
    // Consoles and remote desktops never mark their password prompts.
    let program = events::foreground_program();
    let unmarked = UNMARKED_PASSWORDS.iter().any(|p| program.eq_ignore_ascii_case(p));
    if app.state::<AppState>().lab || password || unmarked {
        return Ok(());
    }
    app.state::<Store>().learn(&prev, &word)
}

#[tauri::command]
fn forget_learned(webview: tauri::Webview, store: State<Store>) -> Result<(), String> {
    crate::only_from(&webview, &[overlay::LABEL, "lab", home::LABEL])?;
    store.forget()
}

/// Suggestions and learning stay off in password fields.
#[tauri::command]
async fn focus_is_password(webview: tauri::Webview) -> bool {
    if crate::only_from(&webview, &[overlay::LABEL, "lab"]).is_err() {
        return true;
    }
    tauri::async_runtime::spawn_blocking(padcore::hover::focused_is_password).await.unwrap_or(true)
}

/// Where the lab's results go: next to its notes when the app runs from the
/// repository, or in the app's own data.
fn lab_results(exe: &Path, data: PathBuf) -> PathBuf {
    let lab = exe.ancestors().map(|d| d.join("labs").join("keyboard-lab")).find(|d| d.is_dir());
    lab.map_or_else(|| data.join("lab"), |d| d.join("results"))
}

/// Saves a lab result. Returns the file path.
#[tauri::command]
fn lab_save(webview: tauri::Webview, json: String) -> Result<String, String> {
    crate::only_from(&webview, &["lab"])?;
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| e.to_string())?;
    let data = webview.app_handle().path().app_data_dir().map_err(|e| e.to_string())?;
    let dir = lab_results(&std::env::current_exe().map_err(|e| e.to_string())?, data);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let path = dir.join(format!("{stamp}.json"));
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(path.canonicalize().unwrap_or(path).display().to_string())
}

fn main() {
    // `--guard <pid>`: the watchdog started by `guard::spawn_watchdog`.
    let args: Vec<String> = std::env::args().collect();
    if let Some(pid) = args.iter().position(|a| a == "--guard").and_then(|i| args.get(i + 1)?.parse().ok()) {
        guard::watchdog(pid);
        return;
    }
    // Windows runs this once at sign-in when the last session ended with the
    // controller hidden.
    if args.iter().any(|a| a == guard::SHOW_ARG) {
        guard::show_at_sign_in();
        return;
    }
    moved::bring_folders(guard::APP_DATA);
    let lab = std::env::args().any(|a| a == "--lab");
    let open_home = !lab && !std::env::args().any(|a| a == "--background");
    // Which comparison the lab runs: "layouts" (default) or "suggest".
    let experiment = std::env::args()
        .find_map(|a| a.strip_prefix("--exp=").map(str::to_owned))
        .filter(|e| e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "layouts".into());
    let (tx, rx) = mpsc::channel();
    let rx = Mutex::new(Some(rx));

    // A second launch (Start menu, shortcut) opens the home screen of the
    // running one; a second `--background` start (sign-in) does nothing.
    let builder = tauri::Builder::default();
    let builder = if lab {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !args.iter().any(|a| a == "--background") {
                app.state::<AppState>().send(Mode::Home);
            }
        }))
    };
    let app = builder
        .manage(AppState {
            cmd: Mutex::new(tx),
            engine: Mutex::new(None),
            lab,
            mode: AtomicU8::new(1),
            guide_from: AtomicU8::new(1),
            declined: Default::default(),
            battery: Mutex::new(None),
        })
        .manage(guide::GuideState::default())
        .manage(home::HomeState::default())
        .manage(guard::Guard::default())
        .manage(events::Events::default())
        .manage(tv::Tv::default())
        .manage(Mutex::new(String::new()))
        .register_asynchronous_uri_scheme_protocol("cui", home::protocol)
        .invoke_handler(tauri::generate_handler![
            type_text,
            note_typing,
            current_mode,
            pad_battery,
            replace_word,
            press_key,
            set_mode,
            set_layout,
            set_suggest,
            keyboard_config,
            set_languages,
            learn_word,
            forget_learned,
            focus_is_password,
            home::home_data,
            home::set_pinned,
            home::launch,
            home::media_control,
            home::media_now,
            home::lyrics,
            home::open_games,
            home::volume_get,
            home::volume_step,
            home::volume_mute,
            home::wallpapers,
            home::set_wallpaper,
            home::set_game_art,
            home::open_workshop,
            home::open_service,
            home::set_media,
            prefs::preferences,
            prefs::set_preference,
            prefs::reset_preferences,
            guide::guide_windows,
            guide::guide_ready,
            guide::guide_switch,
            guide::guide_home,
            guide::guide_back,
            guide::guide_close_window,
            guide::guide_power,
            tv::tv_state,
            tv::tv_choose,
            tv::tv_set,
            tv::tv_confirm,
            welcome::welcome_open,
            welcome::welcome_done,
            home::game_trailer,
            home::browse_folders,
            home::add_wallpaper_folder,
            home::remove_wallpaper_folder,
            lab_save
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            app.manage(Store::load(app.path().app_data_dir()?));
            i18n::set(i18n::chosen(&app.state::<Store>().settings.lock().unwrap()));
            if !lab {
                guard::Guard::claim();
            }
            let (cloak_tx, cloak_rx) = mpsc::channel();
            app.manage(Cloak(Mutex::new(cloak_tx)));
            let worker = app.handle().clone();
            std::thread::spawn(move || cloak_worker(worker, cloak_rx));
            app.state::<events::Events>().open(app.path().app_data_dir()?);
            app.state::<events::Events>().log(&format!("inicio {}{}", env!("CARGO_PKG_VERSION"), if admin::self_elevated() { " (administrador)" } else { "" }));
            {
                let h = handle.clone();
                std::thread::Builder::new().name("store".into()).spawn(move || loop {
                    std::thread::sleep(SAVE_EVERY);
                    let _ = h.state::<Store>().flush();
                })?;
            }
            overlay::create(&handle)?;
            overlay::create_notice(&handle)?;
            if !lab {
                home::create(&handle)?;
                guide::create(&handle)?;
                radial::create(&handle)?;
                tv::recover(&handle);
                media::Media::start(handle.clone());
            }

            let items = [
                MenuItem::with_id(app, "home", i18n::t("tray.home"), !lab, None::<&str>)?,
                MenuItem::with_id(app, "keyboard", i18n::t("tray.keyboard"), true, None::<&str>)?,
                MenuItem::with_id(app, "games", i18n::t("tray.games"), true, None::<&str>)?,
                MenuItem::with_id(app, "quit", i18n::t("tray.quit"), true, None::<&str>)?,
            ];
            app.manage(Tray(items.clone()));
            let refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = items.iter().map(|i| i as _).collect();
            let games_item = items[2].clone();
            TrayIconBuilder::new()
                .icon(app.default_window_icon().cloned().expect("app icon"))
                .tooltip("Console UI")
                .menu(&Menu::with_items(app, &refs)?)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, e| {
                    let state = app.state::<AppState>();
                    match e.id().as_ref() {
                        "home" => state.send(Mode::Home),
                        "keyboard" => state.send(Mode::Keyboard),
                        "games" => {
                            // Toggles: games get the controller, or it comes back as the cursor.
                            let off = state.mode.load(Ordering::Relaxed) == mode_code(Mode::Off);
                            if off {
                                // Taken back from the game in front: don't hand it over again.
                                state.declined.store(switcher::foreground() as isize, Ordering::Relaxed);
                            }
                            state.send(if off { Mode::Cursor } else { Mode::Off });
                            let _ = games_item.set_text(i18n::t(if off { "tray.games" } else { "tray.windows" }));
                        }
                        "quit" => app.exit(0),
                        _ => {}
                    }
                })
                .on_tray_icon_event(move |tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        if !lab {
                            tray.app_handle().state::<AppState>().send(Mode::Home);
                        }
                    }
                })
                .build(app)?;

            if lab {
                WebviewWindowBuilder::new(app, "lab", WebviewUrl::App(format!("lab.html?exp={experiment}").into()))
                    .title("Laboratorio del teclado")
                    .maximized(true)
                    .build()?;
            }

            if !lab {
                guard::spawn_watchdog();
            }
            // The first time, the welcome comes before Inicio.
            let show_welcome = open_home && welcome::needed(&handle);
            if show_welcome {
                welcome::open(&handle)?;
            }
            let rx = rx.lock().ok().and_then(|mut r| r.take()).expect("engine channel");
            let h = handle.clone();
            let join = std::thread::Builder::new()
                .name("engine".into())
                .spawn(move || engine_loop(h, rx, lab, open_home && !show_welcome))?;
            *app.state::<AppState>().engine.lock().expect("state") = Some(join);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("build app");

    app.run(|app, event| match event {
        RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == "lab" => app.exit(0),
        RunEvent::Exit => {
            let state = app.state::<AppState>();
            if let Ok(tx) = state.cmd.lock() {
                let _ = tx.send(EngineCmd::Stop);
            }
            if let Some(join) = state.engine.lock().ok().and_then(|mut j| j.take()) {
                let _ = join.join();
            }
            if let Some(store) = app.try_state::<Store>() {
                let _ = store.flush();
            }
            // Screens and sound back as they were.
            tv::turn_off(app);
            // Never leave the controller hidden from games after we are gone
            // (the lab never hides it, and Console UI may be running too). With
            // the mode off, the worker doesn't hide it again meanwhile.
            state.mode.store(mode_code(Mode::Off), Ordering::Relaxed);
            if let Some(g) = app.try_state::<guard::Guard>().filter(|_| !state.lab)
                && g.set_hidden(false).is_err()
            {
                app.state::<events::Events>().log("HidHide ocupado al salir: lo intenta el vigilante");
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lab_results_stay_with_the_repository_or_the_app() {
        let repo = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
        let data = PathBuf::from("data");
        assert_eq!(lab_results(&repo.join("target/release/console-ui.exe"), data.clone()), repo.join("labs").join("keyboard-lab").join("results"));
        assert_eq!(lab_results(Path::new("Z:/apps/Console UI/console-ui.exe"), data), Path::new("data").join("lab"));
    }
}
