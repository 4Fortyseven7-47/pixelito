/* Pixelito: consola de bolsillo para el celular (GB / GBC / GBA) */
(() => {
"use strict";

const $ = (s) => document.querySelector(s);
const BTN = { B: 0, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, L: 10, R: 11 };
const SKINS = [["menta", "Menta"], ["grafito", "Grafito"], ["coral", "Coral"], ["uva", "Uva"], ["hueso", "Hueso"]];
const SYS_BY_EXT = { gb: "gb", gbc: "gbc", gba: "gba", zip: "zip" };
const SYS_LABEL = { gb: "GB", gbc: "GBC", gba: "GBA", zip: "ZIP" };

/* ---------- Ajustes (por dispositivo) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("pixelito." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("pixelito." + k, JSON.stringify(v)); } catch (e) {} },
};
let skin = store.get("skin", "menta");
let muted = store.get("muted", false);
const applySkin = () => {
  document.documentElement.dataset.skin = skin;
  const c = getComputedStyle(document.documentElement).getPropertyValue("--shell").trim();
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta && c) meta.content = c;
};
applySkin();

/* ---------- Base de datos local (IndexedDB) ---------- */
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open("pixelito", 1);
  r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("games", { keyPath: "id" }); db.createObjectStore("states"); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (name, mode, fn) => { const db = await dbp; return new Promise((res, rej) => {
  const t = db.transaction(name, mode); const s = t.objectStore(name); const out = fn(s);
  t.oncomplete = () => res(out && "result" in out ? out.result : out); t.onerror = () => rej(t.error); }); };
const db = {
  allGames: () => tx("games", "readonly", (s) => s.getAll()),
  getGame: (id) => tx("games", "readonly", (s) => s.get(id)),
  putGame: (g) => tx("games", "readwrite", (s) => s.put(g)),
  delGame: (id) => tx("games", "readwrite", (s) => s.delete(id)),
  getState: (id) => tx("states", "readonly", (s) => s.get(id)),
  putState: (id, v) => tx("states", "readwrite", (s) => s.put(v, id)),
  delState: (id) => tx("states", "readwrite", (s) => s.delete(id)),
};
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- Estado de la interfaz ---------- */
let mode = "lib";            // lib | game
let overlayOpen = false;
let games = [];
let libSel = 0;
let current = null;          // juego en curso
let ovItems = [], ovSel = 0;
let fast = false;
let deferredInstall = null;

const toastEl = $("#toast"); let toastT;
const toast = (msg, ms = 1800) => { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (toastEl.hidden = true), ms); };
const vibrate = () => { try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} };
const setAspect = (sys) => {
  document.documentElement.dataset.sys = sys || "";
  document.documentElement.style.setProperty("--aspect", sys === "gba" || sys === "zip" ? "3 / 2" : "10 / 9");
};

/* ---------- Biblioteca y tienda ---------- */
// view: "lib" (mis juegos) | "shop" (descargar juegos) | "detail" (ficha de un juego)
let view = "lib", shopSel = 0, detailGame = null, catalog = null, downloading = false;
async function loadLibrary() {
  games = (await db.allGames()).sort((a, b) => a.name.localeCompare(b.name));
  render();
}
const render = () => (view === "lib" ? renderLibrary() : view === "shop" ? renderShop() : renderDetail());
function listItem(name, tag, cls) {
  const li = document.createElement("li"); if (cls) li.classList.add(cls);
  li.innerHTML = '<span class="name"></span>' + (tag ? '<span class="tag"></span>' : "");
  li.querySelector(".name").textContent = name; if (tag) li.querySelector(".tag").textContent = tag;
  return li;
}
function paintList(items, sel, onPick) {
  const ul = $("#libList"); ul.innerHTML = "";
  items.forEach((li, i) => { if (i === sel) li.classList.add("sel"); li.addEventListener("click", () => onPick(i)); ul.appendChild(li); });
  const cur = ul.children[sel]; if (cur) cur.scrollIntoView({ block: "nearest" });
}
function libEntries() { return [{ k: "add" }, { k: "shop" }, ...games.map((g) => ({ k: "game", g }))]; }
function renderLibrary() {
  $("#libHead").textContent = "MIS JUEGOS"; $("#detail").hidden = true; $("#libList").hidden = false;
  const ents = libEntries(); libSel = Math.max(0, Math.min(libSel, ents.length - 1));
  paintList(ents.map((e) => {
    if (e.k === "add") return listItem("+ AGREGAR DESDE EL CELULAR", null, "add");
    if (e.k === "shop") return listItem("⬇ DESCARGAR JUEGOS GRATIS", null, "add");
    const li = listItem(e.g.name, SYS_LABEL[e.g.sys] || e.g.sys.toUpperCase());
    const del = document.createElement("button"); del.className = "del"; del.setAttribute("aria-label", "Borrar"); del.textContent = "✕";
    del.addEventListener("click", (ev) => { ev.stopPropagation(); confirmDelete(e.g); }); li.appendChild(del);
    return li;
  }), libSel, (i) => { libSel = i; activate(); });
  $("#libHint").textContent = games.length ? "Toca un juego o usa la cruceta y A" : "Agrega tus juegos o descarga juegos gratis";
}
async function getCatalog() {
  if (catalog) return catalog;
  const r = await fetch("catalog.json"); catalog = (await r.json()).games; return catalog;
}
async function openShop() {
  view = "shop"; $("#libHead").textContent = "DESCARGAR JUEGOS"; $("#libHint").textContent = "Cargando lista…";
  try { await getCatalog(); } catch (e) { toast("No se pudo cargar la lista. ¿Hay internet?"); view = "lib"; }
  render();
}
function renderShop() {
  $("#libHead").textContent = "DESCARGAR JUEGOS"; $("#detail").hidden = true; $("#libList").hidden = false;
  const have = new Set(games.map((g) => g.src));
  const items = [listItem("◀ VOLVER A MIS JUEGOS", null, "add"), ...catalog.map((c) => listItem((have.has(c.id) ? "✓ " : "") + c.title, SYS_LABEL[c.sys]))];
  shopSel = Math.max(0, Math.min(shopSel, items.length - 1));
  paintList(items, shopSel, (i) => { shopSel = i; activate(); });
  $("#libHint").textContent = catalog.length + " juegos homebrew gratis y legales · Homebrew Hub";
}
function renderDetail() {
  const c = detailGame; const have = games.find((g) => g.src === c.id);
  $("#libHead").textContent = c.title.toUpperCase(); $("#libList").hidden = true; $("#detail").hidden = false;
  const img = $("#detailShot"); if (c.shot) { img.src = c.shot; img.hidden = false; } else img.hidden = true;
  $("#detailInfo").textContent = [c.genre, SYS_LABEL[c.sys], c.dev && "por " + c.dev, "Licencia " + c.lic].filter(Boolean).join(" · ");
  const go = $("#detailGo");
  go.textContent = downloading ? "Descargando…" : have ? "▶ JUGAR (ya está en tus juegos)" : "⬇ DESCARGAR Y GUARDAR";
  $("#libHint").textContent = "A: " + (have ? "jugar" : "descargar") + " · B: volver";
}
async function downloadGame(c) {
  if (downloading) return; downloading = true; renderDetail();
  try {
    const r = await fetch(c.url); if (!r.ok) throw new Error(r.status);
    const blob = await r.blob();
    const ext = c.sys; const id = (c.id + "." + ext).toLowerCase();
    await db.putGame({ id, name: c.title, ext, sys: SYS_BY_EXT[ext] || "gb", size: blob.size, added: Date.now(), blob, src: c.id, lic: c.lic, dev: c.dev });
    toast("Guardado en Mis juegos");
    games = (await db.allGames()).sort((a, b) => a.name.localeCompare(b.name));
  } catch (e) { toast("No se pudo descargar. Revisa tu internet"); }
  downloading = false; if (view === "detail") renderDetail();
}
function activate() {
  if (view === "lib") {
    const e = libEntries()[libSel]; if (!e) return;
    if (e.k === "add") $("#fileInput").click();
    else if (e.k === "shop") openShop();
    else startGame(e.g.id);
  } else if (view === "shop") {
    if (shopSel === 0) { view = "lib"; render(); return; }
    detailGame = catalog[shopSel - 1]; view = "detail"; render();
  } else if (view === "detail") {
    const have = games.find((g) => g.src === detailGame.id);
    if (have) startGame(have.id); else downloadGame(detailGame);
  }
}
function back() { if (view === "detail") { view = "shop"; render(); } else if (view === "shop") { view = "lib"; render(); } }
$("#detailGo").addEventListener("click", () => { if (view === "detail") activate(); });
$("#detailBack").addEventListener("click", back);
function confirmDelete(g) {
  openOverlay("¿BORRAR?", [
    { label: "No, conservar", act: closeOverlay },
    { label: "Sí, borrar " + g.name, act: async () => { await db.delGame(g.id); await db.delState(g.id); closeOverlay(); loadLibrary(); toast("Juego borrado"); } },
  ]);
}
$("#fileInput").addEventListener("change", async (e) => {
  const files = [...e.target.files]; e.target.value = "";
  let added = 0;
  for (const f of files) {
    const ext = (f.name.split(".").pop() || "").toLowerCase();
    if (!SYS_BY_EXT[ext]) { toast("Formato no soportado: ." + ext); continue; }
    const name = f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
    const id = (name + "." + ext).toLowerCase().replace(/[^a-z0-9.]+/g, "-");
    await db.putGame({ id, name, ext, sys: SYS_BY_EXT[ext], size: f.size, added: Date.now(), blob: f });
    added++;
  }
  if (added) { toast(added === 1 ? "Juego agregado" : added + " juegos agregados"); await loadLibrary(); }
});

/* ---------- Emulador ---------- */
let saveTimer = null;
async function startGame(id) {
  const g = await db.getGame(id); if (!g) return;
  current = g; mode = "game";
  setAspect(g.sys);
  $("#library").classList.add("off");
  $("#gameWrap").classList.add("on");
  $("#led").classList.add("on");
  const file = new File([g.blob], g.id, { type: "application/octet-stream" });
  Object.assign(window, {
    EJS_player: "#game",
    EJS_core: "mgba",              // mGBA corre GB, GBC y GBA
    EJS_gameUrl: file,
    EJS_gameName: g.id,
    EJS_gameID: g.id,
    EJS_pathtodata: "data/",
    EJS_startOnLoaded: true,
    EJS_noAutoFocus: true,
    EJS_disableDatabases: true,
    EJS_backgroundColor: "#000",
    EJS_color: "#7fb8a4",
    EJS_language: "es-ES",
    EJS_volume: muted ? 0 : 0.7,
    EJS_Buttons: { playPause: false, restart: false, mute: false, settings: false, fullscreen: false, saveState: false, loadState: false,
      screenRecord: false, gamepad: false, cheat: false, volume: false, saveSavFiles: false, loadSavFiles: false, quickSave: false,
      quickLoad: false, screenshot: false, cacheManager: false, exitEmulation: false, netplay: false, diskButton: false, contextMenu: false, rightClick: false },
    EJS_onGameStart: () => {
      if (muted) try { EJS_emulator.setVolume(0); } catch (e) {}
      clearInterval(saveTimer);
      saveTimer = setInterval(flushSave, 20000);
    },
  });
  const s = document.createElement("script"); s.src = "data/loader.js"; document.body.appendChild(s);
}
const gm = () => window.EJS_emulator && window.EJS_emulator.gameManager;
function flushSave() { try { gm() && gm().saveSaveFiles(); } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); });
window.addEventListener("pagehide", flushSave);

function sendInput(id, down) { const g = gm(); if (g) try { g.simulateInput(0, id, down ? 1 : 0); } catch (e) {} }
function pauseEmu(p) { const g = gm(); if (g) try { g.toggleMainLoop(p ? 0 : 1); } catch (e) {} }

/* ---------- Menú (pantalla de pausa) ---------- */
function openOverlay(title, items) {
  overlayOpen = true; ovItems = items; ovSel = 0;
  $("#ovTitle").textContent = title; $("#overlay").hidden = false; renderOverlay();
}
function renderOverlay() {
  const ul = $("#ovList"); ul.innerHTML = "";
  ovItems.forEach((it, i) => {
    const li = document.createElement("li");
    li.textContent = (i === ovSel ? "▶ " : "  ") + (typeof it.label === "function" ? it.label() : it.label);
    if (i === ovSel) li.classList.add("sel");
    li.addEventListener("click", () => { ovSel = i; it.act(); if (overlayOpen) renderOverlay(); });
    ul.appendChild(li);
  });
}
function closeOverlay() { overlayOpen = false; $("#overlay").hidden = true; if (mode === "game") pauseEmu(false); }
const skinName = () => (SKINS.find((s) => s[0] === skin) || SKINS[0])[1];
const nextSkin = () => { const i = SKINS.findIndex((s) => s[0] === skin); skin = SKINS[(i + 1) % SKINS.length][0]; store.set("skin", skin); applySkin(); };
const toggleFull = () => { const d = document; if (d.fullscreenElement) d.exitFullscreen().catch(() => {}); else d.documentElement.requestFullscreen && d.documentElement.requestFullscreen().catch(() => {}); };
function openMenu() {
  if (overlayOpen) { closeOverlay(); return; }
  vibrate();
  const common = [
    { label: () => "Carcasa: " + skinName(), act: nextSkin },
    { label: () => (document.fullscreenElement ? "Salir de pantalla completa" : "Pantalla completa"), act: toggleFull },
  ];
  if (mode === "game") {
    pauseEmu(true); flushSave();
    openOverlay("PAUSA", [
      { label: "Continuar", act: closeOverlay },
      { label: "Guardar partida", act: async () => { try { await db.putState(current.id, gm().getState()); toast("Partida guardada"); } catch (e) { toast("No se pudo guardar"); } } },
      { label: "Cargar partida", act: async () => { const st = await db.getState(current.id); if (!st) { toast("Aún no hay partida guardada"); return; } try { gm().loadState(st); closeOverlay(); toast("Partida cargada"); } catch (e) { toast("No se pudo cargar"); } } },
      { label: () => "Velocidad: " + (fast ? "x2" : "normal"), act: () => { fast = !fast; try { gm().toggleFastForward(fast ? 1 : 0); } catch (e) {} } },
      { label: () => "Sonido: " + (muted ? "apagado" : "encendido"), act: () => { muted = !muted; store.set("muted", muted); try { EJS_emulator.setVolume(muted ? 0 : 0.7); } catch (e) {} } },
      ...common,
      { label: "Volver a mis juegos", act: () => { flushSave(); setTimeout(() => location.reload(), 300); } },
    ]);
  } else {
    const items = [{ label: "Cerrar", act: closeOverlay }, ...common];
    if (deferredInstall) items.push({ label: "Instalar en el celular", act: async () => { deferredInstall.prompt(); deferredInstall = null; closeOverlay(); } });
    items.push({ label: "Más juegos GB en Homebrew Hub ↗", act: () => window.open("https://hh.gbdev.io/", "_blank", "noopener") });
    items.push({ label: "Juegos GBA gratis en itch.io ↗", act: () => window.open("https://itch.io/games/free/tag-gameboy-advance", "_blank", "noopener") });
    items.push({ label: "Acerca de", act: () => toast("Pixelito · emulación con mGBA (EmulatorJS)", 3000) });
    openOverlay("MENÚ", items);
  }
}
$("#menuBtn").addEventListener("click", openMenu);

/* ---------- Entrada unificada ---------- */
function press(id, down) {
  if (down) vibrate();
  if (overlayOpen) {
    if (!down) return;
    if (id === BTN.UP) ovSel = (ovSel - 1 + ovItems.length) % ovItems.length;
    else if (id === BTN.DOWN) ovSel = (ovSel + 1) % ovItems.length;
    else if (id === BTN.A || id === BTN.START) { ovItems[ovSel].act(); if (!overlayOpen) return; }
    else if (id === BTN.B) { closeOverlay(); return; }
    renderOverlay(); return;
  }
  if (mode === "lib") {
    if (!down) return;
    if (id === BTN.A || id === BTN.START) { activate(); return; }
    if (id === BTN.B) { back(); return; }
    if (view === "detail") return;
    const n = view === "lib" ? libEntries().length : catalog.length + 1;
    let i = view === "lib" ? libSel : shopSel;
    if (id === BTN.UP) i = (i - 1 + n) % n;
    else if (id === BTN.DOWN) i = (i + 1) % n;
    else if (id === BTN.LEFT) i = Math.max(0, i - 5);
    else if (id === BTN.RIGHT) i = Math.min(n - 1, i + 5);
    else if (id === BTN.SELECT && view === "lib") { const e = libEntries()[libSel]; if (e && e.k === "game") confirmDelete(e.g); return; }
    if (view === "lib") libSel = i; else shopSel = i;
    render(); return;
  }
  sendInput(id, down);
}

// Botones redondos, pastillas y gatillos
document.querySelectorAll("[data-btn]").forEach((el) => {
  const id = +el.dataset.btn; let held = false;
  const up = (e) => { if (!held) return; held = false; el.classList.remove("on"); press(id, false); };
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) {} held = true; el.classList.add("on"); press(id, true); });
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); el.addEventListener("lostpointercapture", up);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
});

// Cruceta de 8 direcciones (se puede deslizar el dedo)
(() => {
  const pad = $("#dpad"); const parts = { 4: pad.querySelector(".up"), 5: pad.querySelector(".down"), 6: pad.querySelector(".left"), 7: pad.querySelector(".right") };
  let active = new Set(); let pid = null;
  const setDirs = (next) => {
    for (const d of active) if (!next.has(d)) { parts[d].classList.remove("on"); press(d, false); }
    for (const d of next) if (!active.has(d)) { parts[d].classList.add("on"); press(d, true); }
    active = next;
  };
  const calc = (e) => {
    const r = pad.getBoundingClientRect(); const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    const s = new Set(); if (Math.hypot(x, y) < r.width * 0.12) return s;
    const a = (Math.atan2(y, x) * 180) / Math.PI; // 0 = derecha, 90 = abajo
    if (a > -67.5 && a < 67.5) s.add(BTN.RIGHT);
    if (a > 22.5 && a < 157.5) s.add(BTN.DOWN);
    if (a > 112.5 || a < -112.5) s.add(BTN.LEFT);
    if (a > -157.5 && a < -22.5) s.add(BTN.UP);
    // En menús solo una dirección a la vez
    if ((mode === "lib" || overlayOpen) && s.size > 1) { s.delete(BTN.LEFT); s.delete(BTN.RIGHT); }
    return s;
  };
  pad.addEventListener("pointerdown", (e) => { e.preventDefault(); pid = e.pointerId; try { pad.setPointerCapture(pid); } catch (_) {} setDirs(calc(e)); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === pid) setDirs(calc(e)); });
  const end = (e) => { if (e.pointerId !== pid) return; pid = null; setDirs(new Set()); };
  pad.addEventListener("pointerup", end); pad.addEventListener("pointercancel", end); pad.addEventListener("lostpointercapture", end);
})();

// Teclado (para probar en computador)
const KEYS = { ArrowUp: 4, ArrowDown: 5, ArrowLeft: 6, ArrowRight: 7, x: 8, X: 8, z: 0, Z: 0, Enter: 3, Shift: 2, Backspace: 2, a: 10, A: 10, s: 11, S: 11 };
const keyHeld = new Set();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" || e.key === "m") { openMenu(); return; }
  const id = KEYS[e.key]; if (id === undefined) return; e.preventDefault();
  if (keyHeld.has(e.key)) return; keyHeld.add(e.key); press(id, true);
});
document.addEventListener("keyup", (e) => { const id = KEYS[e.key]; if (id === undefined) return; keyHeld.delete(e.key); press(id, false); });
window.addEventListener("blur", () => { for (const k of keyHeld) press(KEYS[k], false); keyHeld.clear(); });

/* ---------- Instalación como app ---------- */
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});

setAspect("gb");
loadLibrary();
})();
