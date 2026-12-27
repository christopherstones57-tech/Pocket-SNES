# Pocket SNES

A Super Nintendo emulator you can carry around. Import your own ROM files, pick one and play — with touch controls, a keyboard, or any connected gamepad. Everything stays on the device: ROMs, saves and save states are kept in the browser's IndexedDB and never leave it.

## What it does

- **Import your own ROMs.** Tap *Import ROMs* (or drop files onto the page) for one or many files at once, or *Import a folder* to pull in every ROM in a folder and its subfolders in one go. Accepts `.sfc`, `.smc`, `.swc`, `.fig`, `.bin` and `.zip` / `.7z` / `.rar` archives. The cartridge title is read from the SNES header when it's valid, otherwise from the file name; you can rename anything in your library.
- **Play.** Snes9x (via [EmulatorJS](https://emulatorjs.org)) runs in WebAssembly. Start with the big *Play* button, then use the menu inside the game for save states, fast-forward, rewind, shaders, screenshots and full controller remapping.
- **Controllers and touch.** On a phone or tablet the SNES pad is drawn on screen (d-pad, X/Y/A/B, L/R, Start/Select). A Bluetooth/USB gamepad is picked up automatically the moment it is connected and a button is pressed — no setup needed. Both the d-pad and the left stick steer the game. Keyboard works too.
- **Battery saves.** In-game SRAM saves are written to the emulator's file system (IndexedDB) and come back the next time you play a game.

## Controls

| System | D-pad | Face buttons | Shoulders | Start / Select |
| --- | --- | --- | --- | --- |
| Touch | on-screen d-pad | X Y / A B | L R | centre buttons |
| Keyboard | arrow keys | Z = A, X = B, A = X, S = Y | Q, E | Enter, V |
| Gamepad | d-pad or left stick | face buttons | LB, RB | Start, Back |

## Files

- `index.html` — the library
- `player.html` — the player; EmulatorJS is loaded from its CDN and takes over the game area
- `js/` — library storage (IndexedDB), ROM header reader, UI helpers, player glue, and a tiny built-in demo cartridge
- `css/app.css` — all styles
- `windows/` — the tiny Go launcher that embeds the app and opens it in its own window on Windows
- `.github/workflows/windows-build.yml` — builds the Windows `.exe` and the browser `.zip` on GitHub Actions
- `.github/workflows/pages.yml` — publishes the browser app to GitHub Pages

## Running

Any static file server pointed at the repo root works (for example `python3 -m http.server`). The emulator core itself is fetched from the EmulatorJS CDN on first play and cached by the browser afterwards.

## Where to play

- Browser app: https://christopherstones57-tech.github.io/Pocket-SNES/
- GameJolt: https://gamejolt.com/games/pocket-snes/1136967
- Windows `.exe` and browser `.zip`: attached to the `windows-latest` release and published on the `downloads` branch

### Windows build

The launcher in `windows/` embeds `index.html`, `player.html`, `css/` and `js/`, serves them on `http://127.0.0.1:17830` and opens that in an Edge app window (or your default browser). The exe is a few megabytes, since it uses the browser that is already on the PC. To build it by hand:

```
mkdir -p windows/web && cp -r index.html player.html css js windows/web/
cd windows && go build -ldflags "-H=windowsgui -s -w" -o Pocket-SNES-windows-x64.exe .
```

The GitHub Actions workflow does the same and attaches the exe to the `windows-latest` release.

## Credits and licence

- [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) (GPL-3.0) and the Snes9x libretro core do the emulation; they are loaded from the EmulatorJS CDN at runtime.
- No games are included. Use ROMs you own. The “demo cartridge” is a small program assembled by `js/demo-rom.js`.
