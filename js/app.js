// The library page: import ROMs, browse them, launch the player.

import { listGames, addGame, deleteGame, clearGames, renameGame, markPlayed } from "./db.js";
import { parseRomHeader, titleFromFileName } from "./snes-header.js";
import { buildDemoRom } from "./demo-rom.js";
import { toast, openSheet, closeSheet, h, icon, formatSize, timeAgo, buildControlsSheet } from "./ui.js";

const ROM_EXTENSIONS = ["sfc", "smc", "swc", "fig", "bin", "gd3", "gd7", "dx2", "bs", "zip", "7z", "rar"];
const MIN_SIZE = 0x8000;           // smallest real cartridge image is 32 KB
const MAX_SIZE = 64 * 1024 * 1024; // big enough for every SNES board, incl. ROM hacks

const library = document.getElementById("library");
const toolbar = document.getElementById("toolbar");
const footer = document.getElementById("footer");
const searchInput = document.getElementById("search-input");
const fileInput = document.getElementById("file-input");
const folderInput = document.getElementById("folder-input");
const dropTarget = document.getElementById("drop-target");
const countLabel = document.getElementById("library-count");
const storageNote = document.getElementById("storage-note");
const controllerChip = document.getElementById("controller-chip");

let games = [];
let query = "";

init();

async function init() {
  wireEvents();
  await refresh();
  watchControllers();
}

/* ---------- Events ---------- */

function wireEvents() {
  document.getElementById("import-btn").addEventListener("click", () => openPicker(fileInput));
  document.getElementById("import-link").addEventListener("click", () => openPicker(fileInput));
  document.getElementById("import-folder-btn").addEventListener("click", () => openPicker(folderInput));
  document.getElementById("import-folder-link").addEventListener("click", () => openPicker(folderInput));
  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files.length) importFiles(fileInput.files);
    fileInput.value = "";
  });
  folderInput.addEventListener("change", () => {
    if (folderInput.files && folderInput.files.length) importFiles(folderInput.files, { folder: true });
    folderInput.value = "";
  });

  searchInput.addEventListener("input", () => {
    query = searchInput.value.trim().toLowerCase();
    render();
  });

  document.getElementById("help-btn").addEventListener("click", () => openSheet(buildControlsSheet()));
  controllerChip.addEventListener("click", () => openSheet(buildControlsSheet()));
  document.getElementById("windows-link").addEventListener("click", downloadWindowsApp);
  document.getElementById("delete-all-link").addEventListener("click", deleteAllFlow);

  // Drag and drop straight onto the page.
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    dropTarget.classList.add("on");
  });
  window.addEventListener("dragover", (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropTarget.classList.remove("on");
  });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    dropTarget.classList.remove("on");
    if (e.dataTransfer && e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
  });

  // Coming back from a game with the browser's back button.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) refresh();
  });
}

function hasFiles(e) {
  return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
}

function openPicker(input) {
  input.value = "";
  input.click();
}

/* ---------- Import ---------- */

async function importFiles(fileList, opts) {
  const options = opts || {};
  const all = Array.from(fileList).filter((file) => !isJunkFile(file));
  const files = options.folder
    ? all.filter((file) => ROM_EXTENSIONS.includes(extensionOf(file.name)))
    : all;

  if (files.length === 0) {
    toast(options.folder ? "No SNES ROMs found in that folder" : "No ROM files selected", true);
    return;
  }

  let added = 0;
  let skipped = 0;
  let index = 0;

  for (const file of files) {
    index++;
    if (files.length > 1) toast(`Importing ${index} of ${files.length}…`);
    const ext = extensionOf(file.name);
    if (!ROM_EXTENSIONS.includes(ext)) {
      if (!options.folder) toast(`"${file.name}" isn't a ROM file (expected .sfc, .smc or .zip)`, true);
      skipped++;
      continue;
    }
    if (file.size < MIN_SIZE) {
      if (!options.folder) toast(`"${file.name}" looks too small to be a SNES ROM`, true);
      skipped++;
      continue;
    }
    if (file.size > MAX_SIZE) {
      if (!options.folder) toast(`"${file.name}" is larger than any SNES ROM`, true);
      skipped++;
      continue;
    }

    try {
      const data = await file.arrayBuffer();
      const title = await titleFor(file, ext, data);
      const id = await addGame({
        title,
        fileName: file.name,
        size: file.size,
        addedAt: Date.now(),
        lastPlayedAt: 0
      }, data);
      // A placeholder File name so EmulatorJS can pick the right extension
      // for archives, keeping the filename for the ROM itself irrelevant.
      if (!id) throw new Error("could not be saved");
      added++;
    } catch (err) {
      console.error(err);
      if (!options.folder) toast(`Couldn't import "${file.name}"`, true);
      skipped++;
    }
  }

  if (added > 0) await refresh();
  if (added > 0 && skipped === 0) {
    toast(added === 1 ? "Game imported" : `${added} games imported`);
  } else if (options.folder) {
    toast(added > 0 ? `${added} imported, ${skipped} skipped` : "No SNES ROMs found in that folder", added === 0);
  }
}

function extensionOf(name) {
  return (name.split(".").pop() || "").toLowerCase();
}

function isJunkFile(file) {
  const rel = file.webkitRelativePath || file.name || "";
  if (!rel) return true;
  return rel.split("/").some((part) => !part || part.startsWith(".") || part === "__MACOSX");
}

async function titleFor(file, ext, data) {
  const fromName = titleFromFileName(file.name);
  if (ext === "zip" || ext === "7z" || ext === "rar") return fromName;

  // The ROM header carries the cartridge's real title; use it when it's sane.
  const header = parseRomHeader(data.slice(0, 0x10000));
  const looksReal = header.valid && header.title.length >= 3 && /[A-Za-z0-9]{3}/.test(header.title);
  if (!looksReal) return fromName;

  const cleaned = header.title.replace(/\s+/g, " ").trim();
  // "SUPER MARIOWORLD      " -> "SUPER MARIOWORLD" is fine as-is.
  if (!cleaned || cleaned.length > 40) return fromName;
  return cleaned;
}

/* ---------- Rendering ---------- */

async function refresh() {
  games = await listGames();
  render();
  updateStorageNote();
}

function render() {
  const visible = query
    ? games.filter((g) => g.title.toLowerCase().includes(query) || g.fileName.toLowerCase().includes(query))
    : games;

  const hasGames = games.length > 0;
  toolbar.classList.toggle("hidden", !hasGames);
  footer.classList.toggle("hidden", !hasGames);
  countLabel.textContent = hasGames ? `${games.length} ${games.length === 1 ? "game" : "games"}` : "Super Nintendo";

  library.replaceChildren();
  if (!hasGames) {
    library.append(emptyState());
    return;
  }
  if (visible.length === 0) {
    library.append(h("div", { class: "empty" },
      h("h2", { text: "No matches" }),
      h("p", { text: `Nothing here is called "${searchInput.value.trim()}".` })
    ));
    return;
  }

  const grid = h("div", { class: "grid" });
  for (const game of visible) grid.append(card(game));
  library.append(grid);
}

function emptyState() {
  return h("div", { class: "empty" },
    h("div", { class: "empty-art", "aria-hidden": "true" },
      h("div", { class: "empty-cart" }),
      h("div", { class: "empty-slot" }),
      h("div", { class: "empty-buttons" },
        h("span", { class: "dot dot-x" }),
        h("span", { class: "dot dot-y" }),
        h("span", { class: "dot dot-a" }),
        h("span", { class: "dot dot-b" })
      )
    ),
    h("h2", { text: "Your library is empty" }),
    h("p", { text: "Import the SNES ROMs you own — single files, a whole folder of games, or a .zip — and they stay on this device. Nothing is uploaded anywhere." }),
    h("div", { class: "empty-actions" },
      h("button", { class: "primary-btn", onclick: () => openPicker(fileInput) },
        icon('<path d="M12 5v14M5 12h14"/>', { strokeWidth: 2 }),
        "Import ROMs"
      ),
      h("button", { class: "ghost-btn", text: "Import a folder", onclick: () => openPicker(folderInput) }),
      h("button", { class: "ghost-btn", text: "Try the demo cartridge", onclick: addDemo })
    ),
    h("div", { class: "formats", text: ".sfc  .smc  .swc  .fig  .zip  folders" })
  );
}

async function addDemo() {
  let id = 0;
  try {
    const rom = buildDemoRom();
    id = await addGame({
      title: "Pocket SNES Demo",
      fileName: "pocket-snes-demo.sfc",
      size: rom.byteLength,
      addedAt: Date.now(),
      lastPlayedAt: 0
    }, rom.buffer);
  } catch (err) {
    // Even if the library can't store it, the demo can still be played
    // straight from the player page.
    console.error(err);
  }
  window.location.href = id ? `player.html?id=${id}` : "player.html?demo=1";
}

function initialsFor(title) {
  const words = title.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "SNES";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function hueFor(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % 360;
}

function card(game) {
  const hue = hueFor(game.title + game.id);
  const art = h("div", { class: "art", style: `--cart-hi: hsl(${hue} 42% 44%); --cart-lo: hsl(${(hue + 28) % 360} 44% 24%)` },
    h("div", { class: "art-body" },
      h("div", { class: "art-label" }, h("span", { class: "art-initials", text: initialsFor(game.title) })),
      h("div", { class: "art-ridge" })
    )
  );

  const note = game.lastPlayedAt
    ? `Played ${timeAgo(game.lastPlayedAt)}`
    : formatSize(game.size);

  const open = h("button", { class: "card-open", "aria-label": `Play ${game.title}`, onclick: () => openGame(game) },
    art,
    h("div", { class: "card-meta" },
      h("div", { class: "card-title", text: game.title }),
      h("div", { class: "card-note", text: note })
    )
  );

  const menu = h("button", { class: "card-menu", "aria-label": `Options for ${game.title}`, onclick: (e) => { e.stopPropagation(); openGameMenu(game); } },
    icon('<circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/>', { fill: "currentColor", stroke: "none" })
  );

  return h("article", { class: "card" }, open, menu);
}

async function updateStorageNote() {
  const total = games.reduce((sum, g) => sum + (g.size || 0), 0);
  let text = `${games.length} ${games.length === 1 ? "game" : "games"} · ${formatSize(total)} stored on this device`;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const { usage, quota } = await navigator.storage.estimate();
      if (quota) text += ` · ${formatSize(usage)} of ${formatSize(quota)} browser storage used`;
    }
  } catch (e) { /* estimate is a nicety, not a requirement */ }
  storageNote.textContent = text;
}

/* ---------- Actions ---------- */

function openGame(game) {
  markPlayed(game.id).catch(() => {});
  window.location.href = `player.html?id=${game.id}`;
}

function openGameMenu(game) {
  openSheet((body) => {
    body.append(
      h("h3", { id: "sheet-title", text: game.title }),
      h("p", { class: "sheet-sub", text: `${game.fileName} · ${formatSize(game.size)}` }),
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn filled", text: "Play", onclick: () => { closeSheet(); openGame(game); } }),
        h("button", { class: "sheet-btn", text: "Rename", onclick: () => { closeSheet(); renameFlow(game); } }),
        h("button", { class: "sheet-btn danger", text: "Delete", onclick: () => { closeSheet(); deleteFlow(game); } })
      )
    );
  });
}

function renameFlow(game) {
  openSheet((body) => {
    const input = h("input", { class: "field", type: "text", value: game.title, maxlength: 60, "aria-label": "Game title" });
    const save = async () => {
      const title = input.value.trim();
      if (!title) { toast("A game needs a name", true); return; }
      await renameGame(game.id, title);
      closeSheet();
      await refresh();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    body.append(
      h("h3", { text: "Rename game" }),
      h("p", { class: "sheet-sub", text: "Only the name in your library changes." }),
      input,
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn filled", text: "Save", onclick: save }),
        h("button", { class: "sheet-btn", text: "Cancel", onclick: closeSheet })
      )
    );
    setTimeout(() => { input.focus(); input.select(); }, 80);
  });
}

function deleteFlow(game) {
  openSheet((body) => {
    body.append(
      h("h3", { text: "Delete this game?" }),
      h("p", { class: "sheet-sub", text: `"${game.title}" will be removed from this device. You can import the ROM again later.` }),
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn danger", text: "Delete", onclick: async () => {
          await deleteGame(game.id);
          closeSheet();
          await refresh();
          toast("Game deleted");
        } }),
        h("button", { class: "sheet-btn", text: "Cancel", onclick: closeSheet })
      )
    );
  });
}

function deleteAllFlow() {
  const count = games.length;
  if (!count) return;
  openSheet((body) => {
    body.append(
      h("h3", { text: `Delete all ${count === 1 ? "game" : `${count} games`}?` }),
      h("p", { class: "sheet-sub", text: "Every game in your library will be removed from this device. You can import the ROMs again later." }),
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn danger", text: "Delete all", onclick: async () => {
          try {
            await clearGames();
          } catch (err) {
            console.error(err);
            toast("Couldn't delete the games", true);
            return;
          }
          closeSheet();
          await refresh();
          toast("All games deleted");
        } }),
        h("button", { class: "sheet-btn", text: "Cancel", onclick: closeSheet })
      )
    );
  });
}

/* ---------- Controllers ---------- */

function watchControllers() {
  const show = () => {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    controllerChip.style.borderColor = pads.length ? "rgba(87, 184, 106, 0.6)" : "";
    controllerChip.style.color = pads.length ? "#8fe0a0" : "";
  };
  window.addEventListener("gamepadconnected", (e) => {
    show();
    toast(`Controller connected: ${(e.gamepad && e.gamepad.id || "gamepad").slice(0, 40)}`);
  });
  window.addEventListener("gamepaddisconnected", show);
  show();
  setInterval(show, 2000);
}

/* ---------- Windows app ---------- */

// Web views on a phone often can't save a file they are pointed at, but they
// can hand a File to the share sheet ("Save to Files"). So the exe is fetched
// as bytes and shared, with a normal download link as the fallback.
const WINDOWS_APP_URL = "https://raw.githubusercontent.com/christopherstones57-tech/Pocket-SNES/downloads/Pocket-SNES-windows-x64.exe";
let windowsAppFile = null;

async function downloadWindowsApp() {
  try {
    if (!windowsAppFile) {
      toast("Fetching the Windows app…");
      const res = await fetch(WINDOWS_APP_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const blob = await res.blob();
      windowsAppFile = new File([blob], "Pocket-SNES-windows-x64.exe", {
        type: "application/vnd.microsoft.portable-executable"
      });
    }
    await shareWindowsApp(windowsAppFile);
  } catch (err) {
    console.error(err);
    if (err && err.name === "AbortError") return;
    if (err && err.name === "NotAllowedError") {
      toast("Tap Windows app again to save it");
      return;
    }
    toast("Couldn't fetch the Windows app — check your connection", true);
  }
}

async function shareWindowsApp(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      files: [file],
      title: "Pocket SNES for Windows",
      text: "Pocket SNES launcher for Windows"
    });
    return;
  }
  // Desktop browsers: a plain download.
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
