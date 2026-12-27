// Player page: loads one game from the library and boots EmulatorJS in this
// document. EmulatorJS takes over #game and draws its own start screen there;
// the Library and Controls pills sit above it as fixed overlays.

import { getGame, markPlayed } from "./db.js";
import { buildDemoRom } from "./demo-rom.js";
import { toast, openSheet, closeSheet, h, buildControlsSheet } from "./ui.js";

const EJS_DATA_PATH = "https://cdn.emulatorjs.org/stable/data/";

const params = new URLSearchParams(location.search);
const gameId = Number(params.get("id"));
const demoMode = params.get("demo") === "1";
const loading = document.getElementById("loading");
const loadingText = document.getElementById("loading-text");

let started = false;

// Web views without working audio reject an audio resume with a NotAllowedError
// that EmulatorJS doesn't catch; it's harmless, so keep the console clean.
window.addEventListener("unhandledrejection", (e) => {
  if (e.reason && e.reason.name === "NotAllowedError") e.preventDefault();
});

document.getElementById("back-btn").addEventListener("click", goBack);
document.getElementById("help-btn").addEventListener("click", () => openSheet(buildControlsSheet()));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
});

init();

async function init() {
  let game;
  if (demoMode) {
    const rom = buildDemoRom();
    game = {
      id: 0,
      title: "Pocket SNES Demo",
      fileName: "pocket-snes-demo.sfc",
      data: rom.buffer
    };
  } else {
    if (!gameId) return fail("No game was chosen.");
    try {
      game = await getGame(gameId);
    } catch (err) {
      console.error(err);
      return fail("Could not open the library on this device.");
    }
    if (!game || !game.data) return fail("That game is no longer in your library.");
  }

  document.title = `${game.title} — Pocket SNES`;
  loadingText.textContent = `Loading ${game.title}…`;
  if (game.id) markPlayed(game.id).catch(() => {});

  bootEmulator(game);
}

function bootEmulator(game) {
  const bytes = game.data instanceof ArrayBuffer ? game.data : new Uint8Array(game.data).buffer;

  // EmulatorJS picks a core path from the ROM's extension, so keep the real one.
  const ext = (game.fileName.split(".").pop() || "sfc").toLowerCase();
  const safeExt = /^[a-z0-9]{1,5}$/.test(ext) ? ext : "sfc";
  const fileName = stripExtension(game.fileName) + "." + safeExt;
  const romFile = new File([bytes], fileName, { type: "application/octet-stream" });

  window.EJS_player = "#game";
  window.EJS_core = "snes";
  window.EJS_gameUrl = romFile;
  window.EJS_gameName = game.title;
  window.EJS_gameID = game.id;
  window.EJS_pathtodata = EJS_DATA_PATH;
  window.EJS_color = "#7c5cff";
  // Not auto-started on purpose: the tap on Play is what unlocks audio on iOS
  // and marks the session as touch-driven, which is what shows the on-screen pad.
  window.EJS_startOnLoaded = false;
  window.EJS_startButtonName = "Play";
  window.EJS_backgroundColor = "#0b0d12";
  window.EJS_volume = 0.8;
  window.EJS_alignStartButton = "center";
  window.EJS_controlScheme = "snes";
  window.EJS_defaultOptions = {
    "save-state-location": "browser",
    "save-save-interval": 30
  };
  window.EJS_Buttons = {
    netplay: false,
    cacheManager: false
  };
  window.EJS_ready = () => {
    loading.classList.add("hidden");
  };
  window.EJS_onGameStart = () => {
    started = true;
    loading.classList.add("hidden");
    watchAudioClock();
  };
  window.requestAnimationFrame(watchLeftStick);

  // Some in-app web views never let a Web Audio context leave "suspended".
  // EmulatorJS drives its frame loop off the audio clock, so it would freeze
  // on a black screen. If the clock hasn't moved a moment after the game
  // starts, give the context a wall-clock time source and let it run.
  function watchAudioClock() {
    let ctx = null;
    try {
      ctx = window.EJS_emulator && window.EJS_emulator.Module && window.EJS_emulator.Module.AL
        && window.EJS_emulator.Module.AL.currentCtx
        && window.EJS_emulator.Module.AL.currentCtx.audioCtx;
    } catch (e) { /* older builds keep the context elsewhere */ }
    if (!ctx) return;

    const before = ctx.currentTime;
    setTimeout(() => {
      if (ctx.currentTime !== before) return; // audio is running normally
      const proto = Object.getPrototypeOf(Object.getPrototypeOf(ctx));
      const origin = performance.now();
      try {
        Object.defineProperty(proto, "currentTime", {
          configurable: true,
          get() { return (performance.now() - origin) / 1000; }
        });
        Object.defineProperty(proto, "state", {
          configurable: true,
          get() { return "running"; }
        });
      } catch (e) { /* the flag below still tells the truth */ }
    }, 600);
  }

  const script = document.createElement("script");
  script.src = EJS_DATA_PATH + "loader.js";
  script.onerror = () => fail("Could not load the emulator — check your connection and try again.");
  document.head.appendChild(script);

  setTimeout(() => {
    if (!started && !window.EJS_emulator) {
      fail("The emulator didn't start. Check your connection and try again.");
    }
  }, 20000);
}

/* ---------- Left stick to D-pad ---------- */

// EmulatorJS sends a controller's D-pad buttons to the console's D-pad, but its
// thumbsticks go to analog axes that the SNES core never reads, so a controller
// could only steer with its D-pad. Drive the SNES D-pad from the left stick too.
const STICK_THRESHOLD = 0.5;
const emulatedDirections = new Map(); // "player:button" -> last value sent

function padButtonHeld(pad, index) {
  const b = pad.buttons && pad.buttons[index];
  return !!(b && (b.pressed || (typeof b.value === "number" && b.value > 0.5)));
}

function playerForGamepad(emulator, pad) {
  const selection = emulator.gamepadSelection;
  if (Array.isArray(selection)) {
    const found = selection.indexOf((pad.id || "") + "_" + pad.index);
    if (found >= 0) return found;
  }
  return -1;
}

function connectedPads() {
  try {
    // Safari can hand back a non-iterable GamepadList; Array.from handles both.
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    return list ? Array.from(list) : [];
  } catch (e) {
    return [];
  }
}

function setEmulatedButton(emulator, player, button, down) {
  const key = player + ":" + button;
  if (!!emulatedDirections.get(key) === !!down) return;
  emulatedDirections.set(key, !!down);
  try {
    emulator.gameManager.simulateInput(player, button, down ? 1 : 0);
  } catch (e) { /* the emulator may be shutting down */ }
}

function watchLeftStick() {
  window.requestAnimationFrame(watchLeftStick);
  const emulator = window.EJS_emulator;
  if (!emulator || !emulator.gameManager || !emulator.started) return;
  const pads = connectedPads();
  const seen = new Set();
  for (const pad of pads) {
    if (!pad || pad.connected === false) continue;
    let player = playerForGamepad(emulator, pad);
    if (player < 0) {
      // EmulatorJS hasn't assigned this pad to a slot yet; give it the first
      // free player slot so the stick still works right away.
      player = 0;
      while (player < 4 && seen.has(player)) player++;
      if (player > 3) continue;
    }
    if (seen.has(player)) continue;
    seen.add(player);
    const x = pad.axes && pad.axes.length ? Number(pad.axes[0]) || 0 : 0;
    const y = pad.axes && pad.axes.length > 1 ? Number(pad.axes[1]) || 0 : 0;
    setEmulatedButton(emulator, player, 4, y <= -STICK_THRESHOLD || padButtonHeld(pad, 12)); // up
    setEmulatedButton(emulator, player, 5, y >= STICK_THRESHOLD || padButtonHeld(pad, 13));  // down
    setEmulatedButton(emulator, player, 6, x <= -STICK_THRESHOLD || padButtonHeld(pad, 14)); // left
    setEmulatedButton(emulator, player, 7, x >= STICK_THRESHOLD || padButtonHeld(pad, 15));  // right
  }
  // Release directions of a controller that went away so nothing stays held.
  for (const key of Array.from(emulatedDirections.keys())) {
    const player = Number(key.split(":")[0]);
    if (seen.has(player) || !emulatedDirections.get(key)) continue;
    setEmulatedButton(emulator, player, Number(key.split(":")[1]), false);
  }
}

function stripExtension(name) {
  return name.replace(/\.[^.]+$/, "") || "game";
}

function goBack() {
  if (document.referrer && new URL(document.referrer).origin === location.origin) {
    history.back();
  } else {
    location.href = "index.html";
  }
}

function fail(message) {
  loading.classList.add("hidden");
  toast(message, true);
  openSheet((body) => {
    body.append(
      h("h3", { id: "sheet-title", text: "Couldn't start this game" }),
      h("p", { class: "sheet-sub", text: message }),
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn filled", text: "Back to library", onclick: () => { closeSheet(); location.href = "index.html"; } })
      )
    );
  });
}
