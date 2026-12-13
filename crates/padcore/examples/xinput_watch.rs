//! Polls XInput like the app does and prints every connect/disconnect with
//! a timestamp, for the hot-plug lab. Runs for the seconds given (default 30).
use std::time::{Duration, Instant};

fn main() {
    let secs: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(30);
    let start = Instant::now();
    let mut pad = padcore::xinput::XInput::new();
    let mut was: Option<bool> = None;
    while start.elapsed() < Duration::from_secs(secs) {
        let now = pad.poll().is_some();
        if was != Some(now) {
            println!("{:>6} ms {}", start.elapsed().as_millis(), if now { "connected" } else { "disconnected" });
            was = Some(now);
        }
        std::thread::sleep(Duration::from_millis(if now { 8 } else { 500 }));
    }
}
