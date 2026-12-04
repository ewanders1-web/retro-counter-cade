import {
  SYSTEMS,
  acceptFor,
  displayName,
  extensionOf,
  resolveSystem,
  systemById,
} from "./systems.js";
import {
  clearForceSav,
  getGame,
  listGames,
  putCartridge,
  putSave,
  removeGame,
  touchPlayed,
} from "./db.js";

const CORE_CDN = "https://cdn.emulatorjs.org/stable/data/";

const homeEl = document.querySelector("#home");
const floorEl = document.querySelector("#floor");
const playEl = document.querySelector("#play");
const gameHost = document.querySelector("#game");
const playTitle = document.querySelector("#play-title");
const playStatus = document.querySelector("#play-status");
const toastEl = document.querySelector("#toast");
const chooserEl = document.querySelector("#chooser");
const chooserList = document.querySelector("#chooser-list");
const sheetEl = document.querySelector("#sheet");
const dropVeil = document.querySelector("#dropveil");
const romInput = document.querySelector("#rom-input");
const savInput = document.querySelector("#sav-input");
const iosTip = document.querySelector("#ios-tip");

let games = [];
let active = null;
let applyingSav = false;
let booting = false;
let toastTimer = 0;
let chooserResolve = null;
let dragDepth = 0;
let savTargetId = null;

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
  }, 4800);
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

function safeGameName(name, id) {
  const base = displayName(name).replace(/[^a-zA-Z0-9._ -]+/g, " ").trim().slice(0, 48);
  return (base || "cartridge") + "__" + id.slice(-12);
}

function copyBytes(data) {
  if (!data) return null;
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (!view.byteLength) return null;
  return view.slice();
}

function savBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function refresh() {
  games = await listGames();
  games.sort((a, b) => b.lastPlayed - a.lastPlayed);
  render();
}

function gamesFor(systemId) {
  return games.filter((game) => game.system === systemId);
}

function render() {
  floorEl.replaceChildren();
  for (const system of SYSTEMS) {
    const mine = gamesFor(system.id);
    const latest = mine[0];
    const article = document.createElement("article");
    article.className = "cabinet" + (latest ? " has-cart" : "");
    article.dataset.system = system.id;

    const main = document.createElement("button");
    main.type = "button";
    main.className = "cab-main";
    main.style.setProperty("--marquee", system.marquee);
    main.style.setProperty("--ink", system.ink);
    main.setAttribute(
      "aria-label",
      latest ? `Play ${latest.name} on ${system.name}` : `Insert a ${system.name} cartridge`,
    );
    main.innerHTML = `
      <span class="marquee">
        <span class="bulbs" aria-hidden="true"></span>
        <span class="marquee-copy">
          <span class="marquee-kicker"></span>
          <span class="marquee-title"></span>
        </span>
      </span>
      <span class="bezel">
        <span class="crt">
          <span class="crt-short"></span>
          <span class="crt-name"></span>
          <span class="crt-action"></span>
        </span>
      </span>
      <span class="power-led" aria-hidden="true"></span>
    `;
    main.querySelector(".marquee-kicker").textContent = system.year;
    main.querySelector(".marquee-title").textContent = system.name;
    main.querySelector(".crt-short").textContent = system.short;
    main.querySelector(".crt-name").textContent = latest ? displayName(latest.name) : "NO CARTRIDGE";
    main.querySelector(".crt-action").textContent = latest ? "TAP TO PLAY" : "TAP TO INSERT";
    main.addEventListener("click", () => {
      if (latest) playStored(latest.id);
      else pickRom(system.id);
    });

    const panel = document.createElement("div");
    panel.className = "panel";
    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "insert";
    insert.textContent = "Insert";
    insert.addEventListener("click", () => pickRom(system.id));
    panel.appendChild(insert);

    if (mine.length) {
      const list = document.createElement("ul");
      list.className = "recents";
      for (const game of mine.slice(0, 6)) {
        const item = document.createElement("li");
        const play = document.createElement("button");
        play.type = "button";
        play.className = "recent";
        play.textContent = displayName(game.name);
        play.addEventListener("click", () => playStored(game.id));
        const more = document.createElement("button");
        more.type = "button";
        more.className = "more";
        more.setAttribute("aria-label", `Options for ${game.name}`);
        more.textContent = "•••";
        more.addEventListener("click", () => openSheet(game.id));
        item.append(play, more);
        list.appendChild(item);
      }
      panel.appendChild(list);
    } else {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = system.exts.map((ext) => "." + ext).join("  ") + "  .zip";
      panel.appendChild(hint);
    }

    article.append(main, panel);
    floorEl.appendChild(article);
  }
}

function pickRom(systemId) {
  romInput.dataset.system = systemId || "";
  romInput.accept = acceptFor(systemId);
  romInput.value = "";
  romInput.click();
}

function openSavPicker(gameId) {
  savTargetId = gameId;
  savInput.value = "";
  savInput.click();
}

async function fingerprint(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function readFiles(fileList, preferredId) {
  const files = [...fileList];
  const savFile = files.find((file) => /\.(sav|srm)$/i.test(file.name));
  const roms = files.filter((file) => file !== savFile);
  if (!roms.length) {
    toast(savFile ? "Choose the game file too, not only the .sav." : "Choose a game file.");
    return;
  }
  if (roms.length > 1) toast("Using the first game file.");
  const romFile = roms[0];
  const ext = extensionOf(romFile.name);
  let resolved = resolveSystem(preferredId, ext);
  if (resolved.ask) resolved = { id: await chooseSystem() };
  if (resolved.error) {
    toast(resolved.error);
    return;
  }
  if (!resolved.id) return;
  if (resolved.redirected) toast(`Opening on the ${systemById(resolved.id).name} cabinet.`);

  const hash = await fingerprint(romFile);
  const id = `${resolved.id}:${hash}`;
  const romBuffer = await romFile.arrayBuffer();
  const existing = games.find((game) => game.id === id);
  const meta = {
    id,
    system: resolved.id,
    name: romFile.name,
    size: romFile.size,
    numericId: existing ? existing.numericId : numericId(hash),
    addedAt: existing ? existing.addedAt : Date.now(),
    lastPlayed: Date.now(),
    forceSav: Boolean(savFile),
  };
  let sav = null;
  if (savFile) sav = await savFile.arrayBuffer();
  try {
    await putCartridge(meta, romBuffer);
    if (sav) await putSave(id, sav, { force: true });
    else if (existing) sav = (await getGame(id))?.sav || null;
  } catch (error) {
    console.error(error);
    toast("Couldn't store this cartridge on the device. Playing it this once.");
  }
  await refresh();
  await launch({ ...meta, rom: romBuffer, sav, forceSav: Boolean(savFile) });
}

function chooseSystem() {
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

async function playStored(id) {
  const game = await getGame(id);
  if (!game?.rom) {
    toast("That cartridge is no longer in this browser's storage.");
    await refresh();
    return;
  }
  game.lastPlayed = Date.now();
  try {
    await touchPlayed(id, game.lastPlayed);
  } catch (error) {
    console.error(error);
  }
  await refresh();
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
    toast("This cartridge can't be started.");
    return;
  }
  if (booting) return;
  booting = true;
  active = game;
  applyingSav = false;
  homeEl.hidden = true;
  playEl.hidden = false;
  document.body.classList.add("playing");
  playTitle.textContent = displayName(game.name);
  playStatus.textContent = "Powering on… tap POWER when it lights.";
  gameHost.replaceChildren();
  const slot = document.createElement("div");
  slot.id = "emu";
  gameHost.appendChild(slot);

  const touch = wantsTouchControls();
  const filename = game.name && extensionOf(game.name) ? game.name : `cartridge.${system.exts[0]}`;
  const defaults = {
    "save-state-location": "browser",
    "save-save-interval": "30",
  };
  if (touch) defaults["virtual-gamepad"] = "enabled";

  window.EJS_player = "#emu";
  window.EJS_core = system.core;
  window.EJS_gameUrl = new File([game.rom], filename, { type: "application/octet-stream" });
  window.EJS_gameName = safeGameName(game.name, game.id);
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
    playStatus.textContent = touch
      ? "Tap POWER. The on-screen pad sits over the picture."
      : "Tap POWER. A keyboard or USB gamepad works from here.";
  };
  window.EJS_onGameStart = () => {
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
    offerDownload(bytes, displayName(game.name) + ".sav");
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
    else toast("Save is stored. Import it again from the cabinet if the game didn't pick it up.");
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
  try {
    await putSave(id, savBuffer(bytes), { force: false });
  } catch (error) {
    console.error(error);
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
  if (!bytes) bytes = copyBytes((await getGame(id))?.sav);
  if (!bytes) {
    toast("No .sav yet. Save inside the game first, or import one.");
    return;
  }
  const game = games.find((item) => item.id === id) || active;
  await storeSav(id, bytes);
  offerDownload(bytes, displayName(game ? game.name : "cartridge") + ".sav");
}

async function importSav(id, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    await putSave(id, bytes.buffer, { force: true });
  } catch (error) {
    console.error(error);
    toast("Couldn't store that .sav on this device.");
    return;
  }
  if (active && active.id === id && window.EJS_emulator) {
    if (writeSav(bytes)) {
      await clearForceSav(id);
      window.EJS_emulator.gameManager?.restart?.();
      toast("Save imported.");
    } else {
      toast("Save stored. It will load the next time this cartridge powers on.");
    }
  } else {
    toast("Save stored. It will load the next time this cartridge powers on.");
  }
  closeSheet();
}

function openSheet(id) {
  const game = games.find((item) => item.id === id);
  if (!game) return;
  sheetEl.dataset.id = id;
  sheetEl.querySelector("#sheet-title").textContent = game.name;
  sheetEl.hidden = false;
}

function closeSheet() {
  sheetEl.hidden = true;
  delete sheetEl.dataset.id;
}

async function leave() {
  if (playStatus) playStatus.textContent = "Saving…";
  await flushActiveSave();
  location.href = "./";
}

function showIosTip() {
  const ua = navigator.userAgent || "";
  const appleMobile = /iPhone|iPad|iPod/i.test(ua);
  const ipadDesktop = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const standalone =
    navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  iosTip.hidden = !(appleMobile || ipadDesktop) || standalone;
}

function wire() {
  document.querySelector("#back").addEventListener("click", () => leave());
  document.querySelector("#export-sav").addEventListener("click", () => {
    if (active) exportSav(active.id);
  });
  document.querySelector("#import-sav").addEventListener("click", () => {
    if (active) openSavPicker(active.id);
  });
  document.querySelector("#chooser-cancel").addEventListener("click", () => finishChoose(null));
  document.querySelector("#sheet-close").addEventListener("click", closeSheet);
  document.querySelector("#sheet-play").addEventListener("click", () => {
    const id = sheetEl.dataset.id;
    closeSheet();
    if (id) playStored(id);
  });
  document.querySelector("#sheet-export").addEventListener("click", () => {
    if (sheetEl.dataset.id) exportSav(sheetEl.dataset.id);
  });
  document.querySelector("#sheet-import").addEventListener("click", () => {
    if (sheetEl.dataset.id) openSavPicker(sheetEl.dataset.id);
  });
  document.querySelector("#sheet-remove").addEventListener("click", async () => {
    const id = sheetEl.dataset.id;
    if (!id) return;
    if (!confirm("Remove this cartridge from this device? The file you picked is not deleted.")) return;
    await removeGame(id);
    closeSheet();
    await refresh();
  });

  romInput.addEventListener("change", () => {
    if (!romInput.files?.length) return;
    readFiles(romInput.files, romInput.dataset.system || null);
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
  });
  document.addEventListener("dragover", (event) => {
    if (!event.dataTransfer) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const cabinet = event.target.closest?.(".cabinet");
    document.querySelectorAll(".cabinet.drop-hot").forEach((node) => {
      if (node !== cabinet) node.classList.remove("drop-hot");
    });
    if (cabinet) cabinet.classList.add("drop-hot");
  });
  document.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) endDrag();
  });
  document.addEventListener("drop", (event) => {
    if (!event.dataTransfer) return;
    event.preventDefault();
    const cabinet = event.target.closest?.(".cabinet");
    const files = event.dataTransfer.files;
    endDrag();
    if (document.body.classList.contains("playing") || !files?.length) return;
    readFiles(files, cabinet ? cabinet.dataset.system : null);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.body.classList.contains("playing")) leave();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushActiveSave();
  });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

function endDrag() {
  dragDepth = 0;
  dropVeil.hidden = true;
  document.querySelectorAll(".cabinet.drop-hot").forEach((node) => node.classList.remove("drop-hot"));
}

showIosTip();
wire();
refresh().catch((error) => {
  console.error(error);
  toast("This browser blocked local storage. You can still insert a cartridge for this visit.");
  render();
});
