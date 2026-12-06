import {
  FILE_ACCEPT,
  classifyZipNames,
  extensionOf,
  systemById,
  SYSTEMS,
  validateRom,
} from "./systems.js";
import { listZip, readZip } from "./zip.js";
import { arcadeTitle, cleanTitle, isJunkTitle, matchSave, stateKeyFor, titleForGame } from "./names.js";
import { isAppleMobile, persistStorage, prefetchEmulatorAssets, refreshStorageStatus } from "./offline.js";
import {
  clearForceSav,
  getGame,
  listGames,
  patchGame,
  putCartridge,
  putSave,
  removeGame,
  touchPlayed,
} from "./db.js";

const CORE_CDN = "https://cdn.emulatorjs.org/stable/data/";
const FILTER_KEY = "counter-cade-filter";

const homeEl = document.querySelector("#home");
const floorEl = document.querySelector("#floor");
const playEl = document.querySelector("#play");
const gameHost = document.querySelector("#game");
const playTitle = document.querySelector("#play-title");
const playStatus = document.querySelector("#play-status");
const toastEl = document.querySelector("#toast");
const chooserEl = document.querySelector("#chooser");
const chooserList = document.querySelector("#chooser-list");
const chooserTitle = document.querySelector("#chooser-title");
const sheetEl = document.querySelector("#sheet");
const renameForm = document.querySelector("#rename-form");
const renameInput = document.querySelector("#rename-input");
const dropVeil = document.querySelector("#dropveil");
const romInput = document.querySelector("#rom-input");
const savInput = document.querySelector("#sav-input");
const iosTip = document.querySelector("#ios-tip");
const storageStatus = document.querySelector("#storage-status");
const offlineButton = document.querySelector("#offline-download");
const editToggle = document.querySelector("#edit-toggle");

let games = [];
let active = null;
let applyingSav = false;
let booting = false;
let adding = false;
let editing = false;
let filter = "all";
let toastTimer = 0;
let chooserResolve = null;
let dragDepth = 0;
let savTargetId = null;
const memoryRoms = new Map();

function wantsTouchControls() {
  const flag = new URLSearchParams(location.search).get("touch");
  if (flag === "1") return true;
  if (flag === "0") return false;
  return navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches;
}

function toast(message) {
  toastEl.replaceChildren();
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 6400);
}

function offerDownload(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  toastEl.replaceChildren();
  const label = document.createElement("span");
  label.textContent = "Tap to keep this save in Files: ";
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.textContent = filename;
  toastEl.append(label, link);
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
    URL.revokeObjectURL(url);
  }, 20000);
  link.click();
}

function numericId(hex) {
  const value = Number.parseInt(hex.slice(0, 8), 16) >>> 1;
  return value || 1;
}

function copyBytes(data) {
  if (!data) return null;
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (!view.byteLength) return null;
  return view.slice();
}

function exactBuffer(data) {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
}

function savBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function titleOf(game) {
  return (game && (game.title || cleanTitle(game.name))) || "Untitled";
}

function downloadName(game) {
  const base = titleOf(game)
    .replace(/[^a-zA-Z0-9._ -]+/g, " ")
    .trim()
    .slice(0, 60);
  return `${base || "game"}.sav`;
}

function rememberFilter(next) {
  try {
    sessionStorage.setItem(FILTER_KEY, next);
  } catch {
    /* private mode can refuse session storage */
  }
}

function storedFilter() {
  try {
    const value = sessionStorage.getItem(FILTER_KEY);
    if (value === "all" || SYSTEMS.some((system) => system.id === value)) return value;
  } catch {
    /* ignore */
  }
  return "all";
}

async function fingerprint(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function migrate(list) {
  for (const game of list) {
    const patch = {};
    if (!game.stateKey) patch.stateKey = stateKeyFor(game.name, game.id);
    if (!game.title) {
      let bytes = null;
      const ext = extensionOf(game.name);
      if (isJunkTitle(cleanTitle(game.name)) && (ext === "gb" || ext === "gbc" || ext === "gba")) {
        try {
          const full = await getGame(game.id);
          if (full?.rom) bytes = new Uint8Array(full.rom);
        } catch (error) {
          console.error(error);
        }
      }
      patch.title = game.system === "arcade" ? arcadeTitle(game.name) : titleForGame(game.name, game.system, bytes);
    }
    if (Object.keys(patch).length) {
      try {
        await patchGame(game.id, patch);
        Object.assign(game, patch);
      } catch (error) {
        console.error(error);
        Object.assign(game, patch);
      }
    }
    await auditCached(game);
  }
  return list;
}

async function auditCached(game) {
  if (game.headerOk || game.unsupported) return;
  let rom = null;
  try {
    const full = await getGame(game.id);
    rom = full?.rom ? new Uint8Array(full.rom) : null;
  } catch (error) {
    console.error(error);
    return;
  }
  if (!rom) return;
  let ok = false;
  if (game.system === "arcade") {
    try {
      const kind = classifyZipNames(await listZip(rom)).kind;
      ok = kind === "arcade" || kind === "bins";
    } catch (error) {
      console.error(error);
      ok = false;
    }
  } else {
    ok = validateRom(game.name, rom).id === game.system;
  }
  const patch = ok ? { headerOk: true } : { unsupported: true };
  try {
    await patchGame(game.id, patch);
  } catch (error) {
    console.error(error);
  }
  Object.assign(game, patch);
}

async function refresh() {
  const listed = await listGames();
  const migrated = await migrate(listed);
  const ids = new Set(migrated.map((game) => game.id));
  const extras = games.filter((game) => game.memoryOnly && !ids.has(game.id));
  games = migrated.concat(extras);
  render();
}

function visibleGames() {
  const list = filter === "all" ? games : games.filter((game) => game.system === filter);
  return [...list].sort((a, b) =>
    titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base", numeric: true }),
  );
}

function setFilter(next) {
  filter = next === "all" || SYSTEMS.some((system) => system.id === next) ? next : "all";
  rememberFilter(filter);
  for (const button of document.querySelectorAll(".filters button")) {
    button.setAttribute("aria-selected", button.dataset.filter === filter ? "true" : "false");
  }
  render();
}

function setEditing(next) {
  editing = next;
  document.body.classList.toggle("is-editing", editing);
  editToggle.setAttribute("aria-pressed", editing ? "true" : "false");
  editToggle.textContent = editing ? "Done" : "Edit";
  render();
}

function render() {
  floorEl.replaceChildren();
  floorEl.appendChild(addTile());
  const visible = visibleGames();
  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = games.length
      ? "No games for this system yet."
      : "No games cached on this device yet.";
    floorEl.appendChild(empty);
  }
  for (const game of visible) floorEl.appendChild(gameTile(game));
}

function addTile() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "add-games";
  button.className = "cabinet add-tile";
  button.setAttribute("aria-label", "Add games");
  button.innerHTML = `
    <span class="marquee add-marquee">
      <span class="bulbs" aria-hidden="true"></span>
      <span class="marquee-copy">
        <span class="marquee-kicker">YOUR FILES</span>
        <span class="marquee-title">Add games</span>
      </span>
    </span>
    <span class="bezel">
      <span class="crt">
        <span class="plus" aria-hidden="true">+</span>
        <span class="crt-action">ONE OR MANY</span>
      </span>
    </span>
  `;
  button.addEventListener("click", openPicker);
  return button;
}

function gameTile(game) {
  const system = systemById(game.system) || {
    badge: game.system || "?",
    marquee: "#333",
    ink: "#fff",
  };
  const label = titleOf(game);
  const unsupported = Boolean(game.unsupported);
  const badge = unsupported ? "Unsupported" : system.badge;
  const article = document.createElement("article");
  article.className = "cabinet has-cart game-tile" + (unsupported ? " is-unsupported" : "");
  article.dataset.id = game.id;
  article.dataset.system = game.system;

  const main = document.createElement("button");
  main.type = "button";
  main.className = "cab-main";
  main.style.setProperty("--marquee", system.marquee);
  main.style.setProperty("--ink", system.ink);
  const verb = unsupported ? "Remove" : editing ? "Edit" : "Play";
  main.setAttribute("aria-label", `${verb} ${label}, ${badge}`);
  main.title = label;
  main.innerHTML = `
    <span class="marquee">
      <span class="bulbs" aria-hidden="true"></span>
      <span class="marquee-copy">
        <span class="marquee-title"></span>
      </span>
      <span class="badge"></span>
    </span>
    <span class="bezel">
      <span class="crt">
        <span class="crt-action"></span>
      </span>
    </span>
    <span class="power-led" aria-hidden="true"></span>
  `;
  main.querySelector(".marquee-title").textContent = label;
  main.querySelector(".badge").textContent = badge;
  main.querySelector(".crt-action").textContent = unsupported
    ? "TAP TO REMOVE"
    : editing
      ? "TAP TO EDIT"
      : "TAP TO PLAY";
  bindPress(
    main,
    () => openSheet(game.id),
    () => {
      if (unsupported || editing) openSheet(game.id);
      else playStored(game.id);
    },
  );
  article.appendChild(main);
  return article;
}

function bindPress(button, onLong, onTap) {
  let timer = 0;
  let long = false;
  let startX = 0;
  let startY = 0;
  const clear = () => {
    clearTimeout(timer);
    timer = 0;
  };
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    long = false;
    startX = event.clientX;
    startY = event.clientY;
    clear();
    timer = setTimeout(() => {
      long = true;
      timer = 0;
      onLong();
    }, 550);
  });
  button.addEventListener("pointermove", (event) => {
    if (!timer) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 14) clear();
  });
  button.addEventListener("pointerup", clear);
  button.addEventListener("pointercancel", clear);
  button.addEventListener("click", (event) => {
    if (long) {
      event.preventDefault();
      event.stopPropagation();
      long = false;
      return;
    }
    onTap();
  });
  button.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    clear();
    long = true;
    onLong();
  });
}

function openPicker() {
  romInput.accept = FILE_ACCEPT;
  romInput.value = "";
  romInput.click();
}

function baseName(name) {
  const base = String(name || "").split(/[/\\]/).pop();
  return base || "file";
}

async function addFiles(fileList) {
  if (adding) return;
  const incoming = [...fileList];
  if (!incoming.length) return;
  adding = true;
  const roms = [];
  const savs = [];
  const notes = [];
  let storageBlocked = false;
  try {
    for (const file of incoming) {
      const ext = extensionOf(file.name);
      let buffer;
      try {
        buffer = await file.arrayBuffer();
      } catch (error) {
        console.error(error);
        notes.push(`Couldn't read ${baseName(file.name)}.`);
        continue;
      }
      if (ext === "sav" || ext === "srm") {
        savs.push({ name: file.name, data: buffer });
        continue;
      }
      if (ext === "zip") {
        await takeZip(file.name, buffer, roms, savs, notes);
        continue;
      }
      roms.push({ name: file.name, data: buffer });
    }

    const added = [];
    const existing = [];
    for (const rom of roms) {
      try {
        const result = await storeRom(rom);
        if (result.status === "added") added.push(result.title);
        else if (result.status === "exists") existing.push(result.title);
        else if (result.message) notes.push(result.message);
        if (result.memoryOnly) storageBlocked = true;
      } catch (error) {
        console.error(error);
        notes.push(`Couldn't store ${baseName(rom.name)}.`);
      }
    }

    let saved = 0;
    for (const sav of savs) {
      const match = matchSave(sav.name, games);
      if (!match) {
        notes.push(`No game matched ${baseName(sav.name)}.`);
        continue;
      }
      if (match.ambiguous) {
        notes.push(`${baseName(sav.name)} matches more than one game.`);
        continue;
      }
      try {
        await putSave(match.id, sav.data, { force: true });
        const known = games.find((game) => game.id === match.id);
        if (known) known.forceSav = true;
        saved += 1;
      } catch (error) {
        console.error(error);
        const mem = memoryRoms.get(match.id);
        if (mem) {
          mem.sav = sav.data;
          mem.forceSav = true;
          saved += 1;
        } else {
          notes.push(`Couldn't store ${baseName(sav.name)}.`);
        }
      }
    }

    try {
      await refresh();
    } catch (error) {
      console.error(error);
      render();
    }
    if (added.length || saved) setFilter("all");
    if (storageBlocked) notes.unshift("This browser blocked local storage. Games stay for this visit only.");
    summarize({ added, existing, saved, notes });
  } finally {
    adding = false;
  }
}

function notSupported(name) {
  return `Not supported: ${baseName(name)}`;
}

async function takeZip(name, buffer, roms, savs, notes) {
  let names = [];
  try {
    names = await listZip(buffer);
  } catch (error) {
    console.error(error);
    notes.push(notSupported(name));
    return;
  }
  const kind = classifyZipNames(names).kind;
  if (kind === "reject") {
    notes.push(notSupported(name));
    return;
  }
  if (kind === "arcade") {
    roms.push({ name: baseName(name), data: buffer, system: "arcade" });
    return;
  }
  let extracted = [];
  try {
    extracted = await readZip(buffer);
  } catch (error) {
    console.error(error);
    notes.push(notSupported(name));
    return;
  }
  let added = false;
  for (const entry of extracted) {
    const ext = extensionOf(entry.name);
    if (ext === "sav" || ext === "srm") {
      savs.push(entry);
      continue;
    }
    if (kind === "console" && ext !== "gb" && ext !== "gbc" && ext !== "gba" && ext !== "md" && ext !== "gen" && ext !== "smd" && ext !== "32x" && ext !== "bin") {
      continue;
    }
    if (kind === "bins" && ext !== "bin") continue;
    const detected = validateRom(entry.name, new Uint8Array(entry.data));
    if (!detected.id) continue;
    roms.push({ name: entry.name, data: entry.data, system: detected.id });
    added = true;
  }
  if (added) return;
  if (kind === "bins") {
    roms.push({ name: baseName(name), data: buffer, system: "arcade" });
    return;
  }
  notes.push(notSupported(name));
}

async function storeRom(rom) {
  const bytes = new Uint8Array(rom.data);
  const buffer = exactBuffer(bytes);
  let systemId = rom.system || "";
  if (!systemId) {
    const detected = validateRom(rom.name, bytes);
    if (!detected.id) return { status: "skip", message: notSupported(rom.name) };
    systemId = detected.id;
  }
  const hash = await fingerprint(buffer);
  const id = `${systemId}:${hash}`;
  const prior = games.find((game) => game.id === id);
  if (prior) return { status: "exists", title: titleOf(prior), id };
  const title = systemId === "arcade" ? arcadeTitle(rom.name) : titleForGame(rom.name, systemId, bytes);
  const storedName = baseName(rom.name);
  const meta = {
    id,
    system: systemId,
    name: storedName,
    title,
    titleLocked: false,
    stateKey: stateKeyFor(storedName, id),
    size: buffer.byteLength,
    numericId: numericId(hash),
    addedAt: Date.now(),
    lastPlayed: 0,
    forceSav: false,
    headerOk: true,
    unsupported: false,
  };
  try {
    await putCartridge(meta, buffer);
  } catch (error) {
    console.error(error);
    meta.memoryOnly = true;
    memoryRoms.set(id, { ...meta, rom: buffer, sav: null });
  }
  games.push(memoryRoms.get(id) || meta);
  return { status: "added", title, id, memoryOnly: Boolean(meta.memoryOnly) };
}

function summarize({ added, existing, saved, notes }) {
  const parts = [];
  if (added.length === 1) parts.push(`Added ${added[0]}.`);
  else if (added.length > 1) parts.push(`Added ${added.length} games.`);
  if (!added.length && existing.length) {
    parts.push(
      existing.length === 1
        ? `${existing[0]} is already in the library.`
        : `${existing.length} games were already in the library.`,
    );
  }
  if (saved === 1) parts.push("Stored 1 save.");
  else if (saved > 1) parts.push(`Stored ${saved} saves.`);
  if (notes.length) parts.push(notes.slice(0, 3).join(" "));
  toast(parts.length ? parts.join(" ") : "Nothing new to add.");
}

function chooseSystem(prompt) {
  chooserTitle.textContent = prompt || "Which system is this zip for?";
  chooserList.replaceChildren();
  for (const system of SYSTEMS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = system.name;
    button.addEventListener("click", () => finishChoose(system.id));
    chooserList.appendChild(button);
  }
  chooserEl.hidden = false;
  return new Promise((resolve) => {
    chooserResolve = resolve;
  });
}

function finishChoose(id) {
  chooserEl.hidden = true;
  const resolve = chooserResolve;
  chooserResolve = null;
  if (resolve) resolve(id);
}

async function loadPlayable(id) {
  try {
    const stored = await getGame(id);
    if (stored?.rom) return stored;
  } catch (error) {
    console.error(error);
  }
  return memoryRoms.get(id) || null;
}

async function playStored(id) {
  const game = await loadPlayable(id);
  const known = games.find((item) => item.id === id);
  if (game?.unsupported || known?.unsupported) {
    openSheet(id);
    return;
  }
  if (!game?.rom) {
    toast("That game is no longer stored in this browser.");
    try {
      await refresh();
    } catch {
      render();
    }
    return;
  }
  game.lastPlayed = Date.now();
  try {
    await touchPlayed(id, game.lastPlayed);
  } catch (error) {
    console.error(error);
  }
  if (known) known.lastPlayed = game.lastPlayed;
  await launch(game);
}

function showTouchPad() {
  const emu = window.EJS_emulator;
  if (!emu) return;
  try {
    if (typeof emu.changeSettingOption === "function") {
      emu.changeSettingOption("virtual-gamepad", "enabled");
    }
    emu.toggleVirtualGamepad?.(true);
  } catch (error) {
    console.error(error);
  }
}

async function launch(game) {
  const system = systemById(game.system);
  if (!system || !game.rom) {
    toast("This game can't be started.");
    return;
  }
  if (booting) return;
  booting = true;
  active = game;
  persistStorage().then(() => refreshStorageStatus(storageStatus)).catch(() => {});
  applyingSav = false;
  closeSheet();
  homeEl.hidden = true;
  playEl.hidden = false;
  document.body.classList.add("playing");
  playTitle.textContent = titleOf(game);
  playStatus.textContent = "Powering on… tap POWER when it lights.";
  gameHost.replaceChildren();
  const slot = document.createElement("div");
  slot.id = "emu";
  gameHost.appendChild(slot);

  const touch = wantsTouchControls();
  const arcade = system.id === "arcade";
  const filename = arcade
    ? (String(game.name).toLowerCase().endsWith(".zip") ? game.name : `${arcadeTitle(game.name)}.zip`)
    : game.name && extensionOf(game.name)
      ? game.name
      : `game.${system.exts[0]}`;
  const defaults = {
    "save-state-location": "browser",
    "save-save-interval": "30",
  };
  if (touch) defaults["virtual-gamepad"] = "enabled";

  const failPanel = document.querySelector("#load-failed");
  const gameBox = document.querySelector("#game");
  failPanel.hidden = true;
  gameBox.hidden = false;
  let loadFailed = false;
  const showLoadFailed = () => {
    if (loadFailed || active?.id !== game.id) return;
    loadFailed = true;
    failPanel.hidden = false;
    gameBox.hidden = true;
    playStatus.textContent = "";
    try {
      window.EJS_emulator?.pause?.();
      window.EJS_emulator?.gameManager?.toggleMainLoop?.(0);
    } catch (error) {
      console.error(error);
    }
  };
  const failPattern =
    /required files are missing|could not load content|failed to load content|machine cannot be run|fatal error|driver not found|failed to start game|error downloading core|outdated graphics driver/i;
  const previousLog = console.log;
  console.log = (...args) => {
    const line = args.map((item) => (typeof item === "string" ? item : "")).join(" ");
    if (failPattern.test(line)) showLoadFailed();
    previousLog(...args);
  };
  // Core stdout is only forwarded when this flag is set. That is how a
  // RetroArch "no content" boot (Main Menu / Load Content) gets reported.
  window.EJS_DEBUG_XX = true;

  window.EJS_player = "#emu";
  window.EJS_core = system.core;
  window.EJS_gameUrl = new File([game.rom], filename, {
    type: arcade ? "application/zip" : "application/octet-stream",
  });
  if (arcade && touch) {
    window.EJS_VirtualGamepadSettings = [
      { type: "dpad", id: "dpad", location: "left", left: "50%", top: "50%", joystickInput: false, inputValues: [4, 5, 6, 7] },
      { type: "button", text: "1", id: "b1", location: "right", left: 81, top: 40, bold: true, input_value: 0 },
      { type: "button", text: "2", id: "b2", location: "right", left: 10, top: 70, bold: true, input_value: 8 },
      { type: "button", text: "3", id: "b3", location: "right", left: 40, top: 0, bold: true, input_value: 1 },
      { type: "button", text: "Coin", id: "coin", location: "center", left: -8, fontSize: 15, block: true, input_value: 2 },
      { type: "button", text: "Start", id: "start", location: "center", left: 72, fontSize: 15, block: true, input_value: 3 },
    ];
  } else {
    delete window.EJS_VirtualGamepadSettings;
  }
  window.EJS_gameName = game.stateKey || stateKeyFor(game.name, game.id);
  window.EJS_gameID = game.numericId;
  window.EJS_pathtodata = CORE_CDN;
  window.EJS_startOnLoaded = false;
  window.EJS_threads = false;
  // Stable loader.js treats disableAutoLang === false as "do not fetch a language pack".
  window.EJS_disableAutoLang = false;
  window.EJS_controlScheme = system.scheme;
  window.EJS_browserMode = touch ? "mobile" : "desktop";
  window.EJS_color = "#ff3d7a";
  window.EJS_backgroundColor = "#07060a";
  window.EJS_alignStartButton = "center";
  window.EJS_startButtonName = "POWER";
  window.EJS_defaultOptions = defaults;
  window.EJS_Buttons = {
    cheat: false,
    cacheManager: false,
    screenRecord: false,
    saveSavFiles: true,
    loadSavFiles: true,
    saveState: true,
    loadState: true,
    quickSave: true,
    quickLoad: true,
    gamepad: true,
    fullscreen: true,
    exitEmulation: true,
  };

  window.EJS_ready = () => {
    const emu = window.EJS_emulator;
    if (!emu) return;
    emu.on("saveSaveFiles", (data) => {
      const bytes = copyBytes(data);
      if (bytes && active && active.id === game.id) storeSav(game.id, bytes);
    });
    emu.on("exit", () => {
      setTimeout(() => leave(), 350);
    });
    playStatus.textContent = arcade
      ? "Tap POWER. Coin and Start are on the pad."
      : touch
        ? "Tap POWER. The on-screen pad sits over the picture."
        : "Tap POWER. A keyboard or USB gamepad works from here.";
    const watch = new MutationObserver(() => {
      const errorText = document.querySelector(".ejs_error_text");
      if (errorText && errorText.textContent.trim()) showLoadFailed();
    });
    watch.observe(playEl, { childList: true, subtree: true, characterData: true });
  };
  window.EJS_onGameStart = () => {
    if (loadFailed) return;
    if (touch) showTouchPad();
    onGameStart(game);
  };
  window.EJS_onSaveSave = (event) => {
    const bytes = copyBytes(event && event.save);
    if (!bytes) {
      toast("No battery save yet.");
      return;
    }
    storeSav(game.id, bytes);
    offerDownload(bytes, downloadName(game));
  };
  window.EJS_onLoadSave = () => openSavPicker(game.id);

  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });

  document.querySelector("script[data-ejs-loader]")?.remove();
  const script = document.createElement("script");
  script.src = CORE_CDN + "loader.js";
  script.dataset.ejsLoader = "1";
  script.onerror = () => {
    booting = false;
    playStatus.textContent = "The emulator core didn't load. Check the connection and try again.";
  };
  document.body.appendChild(script);
}

async function onGameStart(game) {
  playStatus.textContent = "";
  if (applyingSav || !game.forceSav || !game.sav) return;
  applyingSav = true;
  try {
    const wrote = writeSav(copyBytes(game.sav));
    try {
      await clearForceSav(game.id);
    } catch (error) {
      console.error(error);
    }
    game.forceSav = false;
    if (wrote) window.EJS_emulator?.gameManager?.restart?.();
    else toast("Save is stored. Import it again from this game if it didn't pick up.");
  } finally {
    applyingSav = false;
  }
}

function writeSav(bytes) {
  const manager = window.EJS_emulator && window.EJS_emulator.gameManager;
  if (!bytes || !manager?.FS || !manager.getSaveFilePath || !manager.loadSaveFiles) return false;
  const FS = manager.FS;
  const path = manager.getSaveFilePath();
  const parts = String(path).split("/");
  let cursor = "";
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!parts[i]) continue;
    cursor += "/" + parts[i];
    if (!FS.analyzePath(cursor).exists) FS.mkdir(cursor);
  }
  if (FS.analyzePath(path).exists) FS.unlink(path);
  FS.writeFile(path, bytes);
  manager.loadSaveFiles();
  return true;
}

async function storeSav(id, bytes) {
  const buffer = savBuffer(bytes);
  try {
    await putSave(id, buffer, { force: false });
  } catch (error) {
    console.error(error);
    const mem = memoryRoms.get(id);
    if (mem) mem.sav = buffer;
  }
}

async function flushActiveSave() {
  if (!active) return;
  try {
    const bytes = copyBytes(window.EJS_emulator?.gameManager?.getSaveFile?.(true));
    if (bytes) await storeSav(active.id, bytes);
  } catch (error) {
    console.error(error);
  }
}

async function exportSav(id) {
  let bytes = null;
  if (active && active.id === id) {
    try {
      bytes = copyBytes(window.EJS_emulator?.gameManager?.getSaveFile?.(true));
    } catch (error) {
      console.error(error);
    }
  }
  if (!bytes) {
    try {
      bytes = copyBytes((await getGame(id))?.sav);
    } catch (error) {
      console.error(error);
    }
  }
  if (!bytes) bytes = copyBytes(memoryRoms.get(id)?.sav);
  if (!bytes) {
    toast("No .sav yet. Save inside the game first, or import one.");
    return;
  }
  const game = games.find((item) => item.id === id) || active;
  await storeSav(id, bytes);
  offerDownload(bytes, downloadName(game));
}

async function importSav(id, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    await putSave(id, bytes.buffer, { force: true });
  } catch (error) {
    console.error(error);
    const mem = memoryRoms.get(id);
    if (!mem) {
      toast("Couldn't store that .sav on this device.");
      return;
    }
    mem.sav = bytes.buffer;
    mem.forceSav = true;
  }
  const known = games.find((item) => item.id === id);
  if (known) known.forceSav = true;
  if (active && active.id === id && window.EJS_emulator) {
    if (writeSav(bytes)) {
      try {
        await clearForceSav(id);
      } catch (error) {
        console.error(error);
      }
      window.EJS_emulator.gameManager?.restart?.();
      toast("Save imported.");
    } else {
      toast("Save stored. It will load the next time this game powers on.");
    }
  } else {
    toast("Save stored. It will load the next time this game powers on.");
  }
  closeSheet();
}

function openSavPicker(gameId) {
  savTargetId = gameId;
  savInput.value = "";
  savInput.click();
}

function openSheet(id) {
  const game = games.find((item) => item.id === id);
  if (!game) return;
  sheetEl.dataset.id = id;
  sheetEl.querySelector("#sheet-title").textContent = titleOf(game);
  const note = document.querySelector("#sheet-note");
  note.hidden = !game.unsupported;
  note.textContent = game.unsupported ? "This file isn't a game this player can run." : "";
  renameForm.hidden = true;
  renameInput.value = titleOf(game);
  document.querySelector("#sheet-rename").hidden = false;
  sheetEl.hidden = false;
}

function closeSheet() {
  sheetEl.hidden = true;
  renameForm.hidden = true;
  delete sheetEl.dataset.id;
}

async function saveRename(event) {
  event.preventDefault();
  const id = sheetEl.dataset.id;
  if (!id) return;
  const title = renameInput.value.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!title) {
    toast("Give the game a name.");
    return;
  }
  const known = games.find((item) => item.id === id);
  const mem = memoryRoms.get(id);
  try {
    await patchGame(id, { title, titleLocked: true });
  } catch (error) {
    console.error(error);
    if (!known?.memoryOnly && !mem) {
      toast("Couldn't rename this game.");
      return;
    }
  }
  if (known) {
    known.title = title;
    known.titleLocked = true;
  }
  if (mem) {
    mem.title = title;
    mem.titleLocked = true;
  }
  closeSheet();
  try {
    await refresh();
  } catch {
    render();
  }
  toast("Name saved on this device.");
}

async function deleteCached(id) {
  memoryRoms.delete(id);
  try {
    await removeGame(id);
  } catch (error) {
    console.error(error);
  }
  games = games.filter((game) => game.id !== id);
  closeSheet();
  try {
    await refresh();
  } catch {
    render();
  }
}

async function leave() {
  if (playStatus) playStatus.textContent = "Saving…";
  await flushActiveSave();
  location.href = "./";
}

function showIosTip() {
  const standalone =
    navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  iosTip.hidden = !isAppleMobile() || standalone;
}

async function downloadOffline() {
  if (!offlineButton || offlineButton.disabled) return;
  offlineButton.disabled = true;
  const label = offlineButton.textContent;
  try {
    await persistStorage();
    const result = await prefetchEmulatorAssets((progress) => {
      offlineButton.textContent = `Downloading ${progress.done}/${progress.total}`;
    });
    toast(
      result.failed
        ? `Saved ${result.ok} emulator files. ${result.failed} could not be downloaded.`
        : `Saved ${result.ok} emulator files on this device.`,
    );
  } catch (error) {
    console.error(error);
    toast("Couldn't download the emulator for offline play.");
  } finally {
    offlineButton.disabled = false;
    offlineButton.textContent = label;
    refreshStorageStatus(storageStatus);
  }
}

function endDrag() {
  dragDepth = 0;
  dropVeil.hidden = true;
  document.body.classList.remove("drop-hot");
}

function wire() {
  document.querySelector("#back").addEventListener("click", () => leave());
  document.querySelector("#load-failed-back").addEventListener("click", () => leave());
  document.querySelector("#export-sav").addEventListener("click", () => {
    if (active) exportSav(active.id);
  });
  document.querySelector("#import-sav").addEventListener("click", () => {
    if (active) openSavPicker(active.id);
  });
  document.querySelector("#chooser-cancel").addEventListener("click", () => finishChoose(null));
  document.querySelector("#sheet-close").addEventListener("click", closeSheet);
  document.querySelector("#sheet-rename").addEventListener("click", () => {
    renameForm.hidden = false;
    document.querySelector("#sheet-rename").hidden = true;
    renameInput.focus();
    renameInput.select();
  });
  renameForm.addEventListener("submit", (event) => {
    saveRename(event);
  });
  document.querySelector("#sheet-export").addEventListener("click", () => {
    if (sheetEl.dataset.id) exportSav(sheetEl.dataset.id);
  });
  document.querySelector("#sheet-import").addEventListener("click", () => {
    if (sheetEl.dataset.id) openSavPicker(sheetEl.dataset.id);
  });
  document.querySelector("#sheet-remove").addEventListener("click", () => {
    const id = sheetEl.dataset.id;
    if (!id) return;
    const game = games.find((item) => item.id === id);
    const label = game ? titleOf(game) : "this game";
    if (!confirm(`Remove ${label} from this device? This deletes only the cached copy.`)) return;
    deleteCached(id);
  });
  sheetEl.addEventListener("click", (event) => {
    if (event.target === sheetEl) closeSheet();
  });

  editToggle.addEventListener("click", () => setEditing(!editing));
  offlineButton?.addEventListener("click", () => {
    downloadOffline();
  });
  for (const button of document.querySelectorAll(".filters button")) {
    button.addEventListener("click", () => setFilter(button.dataset.filter));
  }

  romInput.addEventListener("change", () => {
    if (!romInput.files?.length) return;
    persistStorage().then(() => refreshStorageStatus(storageStatus)).catch(() => {});
    addFiles(romInput.files);
  });
  savInput.addEventListener("change", () => {
    const file = savInput.files && savInput.files[0];
    if (file && savTargetId) importSav(savTargetId, file);
  });

  document.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer || document.body.classList.contains("playing")) return;
    event.preventDefault();
    dragDepth += 1;
    dropVeil.hidden = false;
    document.body.classList.add("drop-hot");
  });
  document.addEventListener("dragover", (event) => {
    if (!event.dataTransfer) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  document.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) endDrag();
  });
  document.addEventListener("drop", (event) => {
    if (!event.dataTransfer) return;
    event.preventDefault();
    const files = event.dataTransfer.files;
    endDrag();
    if (document.body.classList.contains("playing") || !files?.length) return;
    addFiles(files);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!sheetEl.hidden) {
      closeSheet();
      return;
    }
    if (!chooserEl.hidden) {
      finishChoose(null);
      return;
    }
    if (document.body.classList.contains("playing")) leave();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushActiveSave();
  });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

showIosTip();
refreshStorageStatus(storageStatus);
filter = storedFilter();
for (const button of document.querySelectorAll(".filters button")) {
  button.setAttribute("aria-selected", button.dataset.filter === filter ? "true" : "false");
}
wire();
render();
refresh().catch((error) => {
  console.error(error);
  toast("This browser blocked local storage. Games you add stay for this visit only.");
  render();
});
