English | [Español](CHANGELOG.es.md)

# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

Changes waiting for the next version sit under **Unreleased** at the top (this section only exists while there are some, and the docs site doesn't show it); `scripts/release.py` turns it into the new version.

## [0.3.0] - 2026-12-24

### Added

- Companion for the home screen, off until you choose it in Customize or in Settings › Appearance: a 3D robot, in vinyl or knit, that stands on your cards. Its eyes, lights, knees and shoes follow the main color, it reacts to what you do, and it moves away instead of covering text, covers or lyrics. When you leave the controller alone it plays by itself: it jumps and somersaults between your cards and the name of the game, practices karate, knocks on a card, dances to your music and, after a while, falls asleep. It stops while the home screen is closed and stays still with Windows' animations turned off.
- On the website, companions in several colours float behind the title, and one of them keeps each section company with something to do: it plays, types, paints or guards your PC. They follow the colour you try on the page, stay still with reduced motion and don't load on connections that save data.

### Changed

- Settings, pinned apps and learned words now live in `%APPDATA%\dev.alenj0x1.consoleui`. What you had moves there by itself the first time this version opens.

### Fixed

- With Grid or List as the home layout, the song's lyrics no longer hide behind the cards: they have their own place, and so does the cover in Grid.
- With large text, the player in Media is no longer cut at its button and its hints: it makes room by leaving out its picture first.

## [0.2.1] - 2026-12-22

### Fixed

- With HidHide installed, the controller no longer stays hidden from games and other apps after the PC shuts down, restarts, signs out or loses power while Console UI is running: it shows again at the next sign-in, even if Console UI doesn't start.
- If HidHide is busy (its settings app is open, for example), hiding or showing the controller is tried again until it answers, instead of being given up at the first failure: a game that came to the front meanwhile gets the controller as soon as HidHide is free.
- Updating or uninstalling while HidHide is busy no longer leaves the controller hidden: it shows at the next sign-in.
- The controller is never hidden before HidHide lets Console UI see it, which could leave Console UI without the controller too.

## [0.2.0] - 2026-12-13

### Changed

- Started as administrator, Console UI drives administrator windows with the controller too, and shows no notice about them.
- The notice about an administrator window in front shows for a few seconds instead of staying while that window is there; <kbd>B</kbd> still hands the focus back.

### Fixed

- When the controller is plugged in again while an administrator window is in front, a notice says why the pointer doesn't move there, instead of nothing showing. The disconnection notice also shows while such a window is in front.
- On the home screen, a row of button hints too long for its line (Media in Spanish) wraps a whole hint onto a second line instead of being cut at the edge.

## [0.1.0] - 2026-11-02

### Added

- Website with the home screen, the keyboard and the control center running live on sample data, and documentation in English and Spanish.
- Interface in Spanish and English (Settings › General › Language), starting in Windows' own language. It changes at once in every window, the tray menu included, and is separate from the keyboard's suggestion languages. Each language is one catalogue file, so adding another is one file plus one line.
- Controller input core (XInput, read in the background) with cursor, scroll, clicks, drag, arrow keys, Esc, back/forward, Task view and Start menu.
- Assisted cursor: predictable acceleration, slowdown over clickable elements (UI Automation, only while aiming) and click stabilization.
- Game mode: a game coming to the front (from anywhere) gets the controller, with rumble feedback and a short banner, and the cursor comes back when it closes. Taking the controller back from the tray leaves that game alone.
- Control center (hold View + Menu, even in a game; a View tap in the desktop): a Home card first, which opens the home screen with the game left open behind it, then the open windows with a picture of each, A switches to one (a game gets the controller, anything else the cursor), Y closes one, X / LT / RT control the music, B goes back. It never takes the focus, so the game stays in front.
- Tauri app with tray icon and an on-screen keyboard overlay that never steals focus (Y or a click on a text field opens it, B closes it). It opens on the monitor under the cursor and moves to the top when it would cover the text being typed. Opening the app shows the home screen (`--background` starts it quietly); clicking the tray icon opens it too, and its menu opens the keyboard or hands the controller to games.
- Keyboard layouts: QWERTY grid with ñ, accents on hold, symbols; two-halves layout as an option.
- Word suggestions with accents, previous-word context and next-word prediction; Spanish by default, English from the keyboard's language key (L3).
- Learned words, encrypted with DPAPI, off in password fields; "forget learned words" in the language menu.
- Home screen (hold Menu): installed Steam and Epic games with their official Steam art as the background, pinned Start menu apps with their real icons, and a media tab with the installed media apps (Spotify, VLC…) and whatever else you add from "Edit" (media apps first, every other app under "All apps"), or YouTube, YouTube Music, Netflix, Twitch, Prime Video and Disney+, which open in the default browser where you are signed in. The app that is playing comes first with the song on its card; with the focus on it the background takes the cover's colour and shows the progress, X plays / pauses and LT / RT change the song. Up/down change the system volume and Y mutes (in Games, Y searches). Launching a game hands the controller to it.
- Home screen backgrounds, chosen from Customize (Menu on the home tabs) or Settings with a live preview: five built-in animated backgrounds drawn by the GPU (Diagonal wave by default, Ripples, Rain, Breathing and Line waves), Wallpaper Engine video wallpapers (with a shortcut to its Workshop) and the videos and pictures in Videos, Pictures or any folder added with the controller. The focused game's art covers it on the games tab (can be turned off); the background pauses while it can't be seen.
- Settings tab on the home screen, driven with the controller, with everyday names and a description for every option: Appearance (high contrast, main colour, text size from 100 to 150 %, thicker selection frame, background and game art), Buttons (layout for both hands or one, custom buttons, controller colour, confirm with B, pointer on the right stick, how long buttons are held), Pointer (speed, aiming help, ignoring small movements, scroll speed and direction), Keyboard (layout, word suggestions, remembering your words, languages and erasing them), Games (hand the controller to the game you open) and General (start with Windows in the tray, vibrate on mode changes, and the screen as a list or as tiles). Amounts (pointer and scroll speed, aiming help, ignoring small movements, how long buttons are held, text size) are sliders that rest a moment on the usual levels while held, so they are easy to land on and never stop for good. Changes apply at once in every window.
- Turning on confirm with B, the pointer on the right stick or a one-hand layout asks to keep the change and goes back by itself after 10 seconds without an answer.
- High contrast: plain black behind everything, white text and lines, and a thick yellow frame on the selection; it turns on by itself when Windows uses high contrast. Pictures, covers and tiles keep their size when the text grows, so every tab fits at 150 %.
- One-hand layouts (left or right): the stick on that side moves the pointer, the bumper clicks, the trigger right-clicks and the d-pad or the face buttons scroll and go back or forward, also on the home screen and the keyboard. In a game, holding View (left) or Menu (right) alone opens the control center. Button hints across the app show the button that does each action.
- Custom buttons: a drawing of the controller with every reassignable button around it and what it does; the focused one lights up and a line joins it to its row. Choosing one opens its actions next to the drawing, with the original one marked.
- Controller colour: twelve dark colours, some with a fine regular texture (dots, lines, grid, stripes, honeycomb, carbon fibre, rings), plus a random combination made from a seed, with another combination and the previous one a press away. The drawing keeps its lines, letters and selection readable on every colour.
- "Put everything back as it came" in General puts every option back as it came (pinned apps, the media tab and learned words stay); it asks for a second press first.
- Controller buttons are drawn as on the controller everywhere (A, B, X, Y, L3 and R3 round, bumpers and triggers with their shape, View and Menu with their symbols), also inside the settings' descriptions.
- The Pointer and Buttons options show an animated preview of what they change next to them, built from the same values the controller uses, with the previous value faded in for comparison and a line about the chosen value. The background dims while Settings is open.
- Game trailers: after a few seconds on a Steam game, its trailer plays over the art, silent and looping (the first seconds, downloaded once from the Steam store and kept).
- Media tab: the background blends the cover's two main colours, and covers sent as a card with the player's logo are trimmed to the artwork.
- Home tiles: larger banners, and the focused one grows while the rest stay on the bottom line. App and media cards take their brand's colour (Spotify, YouTube, Netflix…) or their icon's main colour, darkened, and the card of what is playing shows its cover on the right.
- Home layout, in Appearance, with an animated preview of each: Games, Apps and Media as a row of wide banners, a row of box covers, a grid of covers or a list of names. In the grid and the list up and down move through them (RT + d-pad keeps the volume). With big text or a long title the tiles give up some size so the info above is never cut. The info sits right above the tiles, so its button stays at the same height on every tab, a hint shows where the volume is, and tiles beyond the edge fade out instead of showing cut.
- Customize: Menu on Games, Apps or Media opens a panel over the home screen with the background, main colour, darker background, shape, game order (recent or A–Z, open games first), game art, text size and lyrics in place of the cover; every change shows at once behind it.
- Trailer sound: X on a game whose trailer is playing turns its sound on or off, and the choice stays for every trailer after it (also in Settings › Games). The sound is downloaded with the trailer, and trailers saved before get theirs the next time they play.
- Resume: games with a window open come first on the games tab (the last one played before the others, Epic games too) and A says Resume: it brings the game back to the front instead of starting it again. The list follows games opened or closed while Home shows; with none open, the last one played comes first.
- High-resolution covers: the song's cover is looked up on Deezer, then Apple, by title and artist, used only when both match, and saved so each one is downloaded once.
- Lyrics: synced lyrics from LRCLIB for what is playing, with the line being sung lit and centred. R3 on the playing card switches between the lyrics and the cover (which then shows small next to the title); the choice is kept and is also in Settings › Appearance. Lyrics are kept in memory only, and a busy service is tried again a few times.
- "Covers and lyrics from the internet" in Settings › General turns off looking up covers and lyrics, which sends the song's title and artist to Deezer, Apple and LRCLIB.
- View and Menu hints show the symbols printed on those buttons instead of their names.
- A tap on RT presses Enter, in the keyboard too (the first suggestion is on View).
- Volume from anywhere: hold RT and use the d-pad (up/down volume, left/right previous/next track).
- With HidHide installed, other apps stop seeing the controller while it drives Windows (the Start menu and other Store apps no longer move their own focus and jump), and see it again in game mode; a watchdog shows it again if the app ends unexpectedly.
- Admin windows: Windows blocks a normal app's input there, so a banner says why the controller doesn't respond and B hands the focus back to the next normal window (Console UI does not raise its own rights).
- Diagnostic event log in the app-data folder (mode changes, launches, which program the keyboard types into; never the text).
- Welcome: the first time, a short practice finished with the controller itself (point and click, choose the pointer speed and how much movement to ignore, type with the keyboard, open the home screen and the control center) and a few more things worth knowing; it can be skipped and repeated from Settings.
- Search in Games: Y opens a search with letters and numbers picked with the controller; results are in alphabetical order, match the start of each word, and LT / RT jump to the previous or next letter.
- LT + d-pad jumps the pointer to the nearest button or link in that direction (read with UI Automation).
- Quick menu: holding View with the pointer shows a round menu with Keyboard, Snip, Desktop, Close window and Home; the right stick aims and letting go of View picks; with it in the middle, letting go does nothing.
- TV mode, in Settings: leaves only the chosen screen on, as the main one, and sends the sound to the chosen output; it asks whether the TV shows it and, with no answer in 15 s, goes back by itself; turning it off (from the control center too, or opening the app again after it closed abruptly) puts the screens and sound back as they were.
- Control center: the controller's battery next to the clock and a power menu on Menu (sleep, restart, shut down and sign out; the last three need A held for a second).
- Notices when the controller connects (with its battery), disconnects or runs low, and on the home screen when something cannot be opened or saved.
- With Windows' "Show animations" off, backgrounds and previews stay still and trailers don't play.
- Commands that type, open programs, read learned words or power off answer only the window that uses them; network folders are refused as backgrounds, and words typed in consoles or remote desktops are never learned.
- Windows installer (NSIS, per user, Spanish or English): Start menu shortcut, WebView2 downloaded if missing, and an optional HidHide step that downloads the official release, checks its SHA-256 and signature and runs its installer. Uninstalling removes the "start with Windows" entry, shows the controller to games again and deletes settings only when asked. Opening the app while it runs brings up its home screen instead of a second copy.
[0.1.0]: https://github.com/alenj0x1/console-ui/releases/tag/v0.1.0
[0.2.0]: https://github.com/alenj0x1/console-ui/compare/v0.1.0...v0.2.0
[0.2.1]: https://github.com/alenj0x1/console-ui/compare/v0.2.0...v0.2.1
[0.3.0]: https://github.com/alenj0x1/console-ui/compare/v0.2.1...v0.3.0
