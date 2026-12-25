// Small shared UI helpers: toast messages and bottom sheets.

let toastTimer = null;

export function toast(message, isError) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", !!isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

export function openSheet(builder) {
  const scrim = document.getElementById("scrim");
  const sheet = document.getElementById("sheet");
  const body = document.getElementById("sheet-body");
  body.replaceChildren();
  builder(body);
  scrim.classList.remove("hidden");
  sheet.classList.add("open");
  requestAnimationFrame(() => scrim.classList.add("open"));
  scrim.onclick = closeSheet;
}

export function closeSheet() {
  const scrim = document.getElementById("scrim");
  const sheet = document.getElementById("sheet");
  if (!sheet || !sheet.classList.contains("open")) return;
  sheet.classList.remove("open");
  scrim.classList.remove("open");
  setTimeout(() => {
    if (!sheet.classList.contains("open")) scrim.classList.add("hidden");
  }, 240);
}

export function h(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Inline SVG built from a markup string, so paths stay in the SVG namespace.
export function icon(markup, opts) {
  const options = opts || {};
  const tpl = document.createElement("template");
  tpl.innerHTML = `<svg viewBox="${options.viewBox || "0 0 24 24"}" fill="${options.fill || "none"}" stroke="${options.stroke || "currentColor"}" stroke-width="${options.strokeWidth || 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${markup}</svg>`;
  return tpl.content.firstElementChild;
}

export function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1) + " MB";
}

export function timeAgo(ts) {
  if (!ts) return "";
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days < 30) return days + "d ago";
  return new Date(ts).toLocaleDateString();
}

// The same control reference is shown on the library page and in-game.
export function buildControlsSheet() {
  return (body) => {
    body.append(
      h("h3", { id: "sheet-title", text: "Controls" }),
      h("p", { class: "sheet-sub", text: "Touch, keyboard and any connected gamepad all work at the same time." }),
      h("div", { class: "pad-help" },
        h("div", { class: "pad-row" }, h("span", { class: "pad-key", text: "D-pad" }), "Move — on-screen arrows, arrow keys, or your controller's d-pad / left stick"),
        h("div", { class: "pad-row" }, h("span", { class: "pad-key", text: "A / B / X / Y" }), "On-screen buttons, or Z, X, A, S on a keyboard. On a gamepad: the four face buttons"),
        h("div", { class: "pad-row" }, h("span", { class: "pad-key", text: "L / R" }), "Shoulder buttons, or Q and E on a keyboard"),
        h("div", { class: "pad-row" }, h("span", { class: "pad-key", text: "Start / Select" }), "On-screen centre buttons, Enter and V, or Start / Back on a gamepad"),
      ),
      h("p", { class: "sheet-sub", text: "Connect a Bluetooth controller and press a button — it is picked up automatically. The menu inside the game has Save State, Load State, Fast Forward and a full button remap." }),
      h("div", { class: "sheet-actions" },
        h("button", { class: "sheet-btn filled", text: "Got it", onclick: () => document.getElementById("scrim").click() })
      )
    );
  };
}
