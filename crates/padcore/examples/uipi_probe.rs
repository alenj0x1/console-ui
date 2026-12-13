//! UIPI lab: for the seconds given (default 10), moves the cursor 40 px the
//! way the engine does and prints whether it moved and which window was in
//! front. Run it non-elevated with an elevated window in front to see what
//! Windows lets through.
use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};

fn front() -> String {
    let mut buf = [0u16; 120];
    let n = unsafe { GetWindowTextW(GetForegroundWindow(), buf.as_mut_ptr(), buf.len() as i32) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn main() {
    let secs: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(10);
    for _ in 0..secs {
        let (x, y) = padcore::inject::cursor_pos();
        padcore::inject::move_to(x + 40, y);
        std::thread::sleep(std::time::Duration::from_millis(100));
        let (nx, _) = padcore::inject::cursor_pos();
        println!("moved: {:5} front: {}", nx != x, front());
        padcore::inject::move_to(x, y);
        std::thread::sleep(std::time::Duration::from_millis(900));
    }
}
