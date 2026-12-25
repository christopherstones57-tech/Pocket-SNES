// Player page: loads one game from the library and boots EmulatorJS in this
// document. EmulatorJS takes over #game and draws its own start screen there;
// the Library and Controls pills sit above it as fixed overlays.

import { getGame, markPlayed } from "./db.js";
import { toast, openSheet, closeSheet, h, buildControlsSheet } from "./ui.js";

const EJS_DATA_PATH = "https://cdn.emulatorjs.org/stable/data/";

const gameId = Number(new URLSearchParams(location.search).get("id"));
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
  if (!gameId) return fail("No game was chosen.");
  let game;
  try {
    game = await getGame(gameId);
  } catch (err) {
    console.error(err);
    return fail("Could not open the library on this device.");
  }
  if (!game || !game.data) return fail("That game is no longer in your library.");

  document.title = `${game.title} — Pocket SNES`;
  loadingText.textContent = `Loading ${game.title}…`;
  markPlayed(game.id).catch(() => {});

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
