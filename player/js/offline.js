/** Emulator files this page may fetch. Games and BIOS are never in this list. */
export const EMULATOR_DATA = "https://cdn.emulatorjs.org/stable/data/";

const SHELL = [
  "loader.js",
  "emulator.min.js",
  "emulator.min.css",
  "emulator.css",
  "src/emulator.js",
  "src/nipplejs.js",
  "src/shaders.js",
  "src/storage.js",
  "src/gamepad.js",
  "src/GameManager.js",
  "src/socket.io.min.js",
  "src/compression.js",
  "localization/en-US.json",
  "version.json",
];

/** Legacy builds are what this page requests: threads are off and the core reports do not ask for WebGL2. */
export const EMULATOR_CORES = ["gambatte", "mgba", "genesis_plus_gx", "picodrive", "mame2003_plus"];

const ROM_EXT = /\.(gb|gbc|gba|zip|7z|sav|srm|bin|nes|sfc|smc|md|gen|smd|32x|iso|chd|cue|nds)$/i;

export function emulatorAssetUrls() {
  const files = [...SHELL];
  for (const core of EMULATOR_CORES) {
    files.push(`cores/${core}-legacy-wasm.data`);
    files.push(`cores/reports/${core}.json`);
  }
  return files.map((file) => EMULATOR_DATA + file);
}

export function isEmulatorAssetUrl(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (url.origin !== "https://cdn.emulatorjs.org") return false;
  if (!url.pathname.startsWith("/stable/data/")) return false;
  if (ROM_EXT.test(url.pathname)) return false;
  if (/\/bios\//i.test(url.pathname)) return false;
  return /\.(js|css|json|data|wasm|png|svg|txt)$/i.test(url.pathname);
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function storageStatusText({ persisted, usage, quota, ios }) {
  const state = persisted ? "persisted" : "not persisted";
  let line = `Storage ${state}`;
  if (Number.isFinite(usage) && Number.isFinite(quota) && quota > 0) {
    line += `. ${formatBytes(usage)} of ${formatBytes(quota)} used`;
  }
  line += ".";
  if (ios) line += " Add to Home Screen so Safari is less likely to clear this library.";
  return line;
}

export function isAppleMobile() {
  const ua = navigator.userAgent || "";
  const phone = /iPhone|iPad|iPod/i.test(ua);
  const ipadDesktop = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return phone || ipadDesktop;
}

export async function persistStorage() {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return Boolean(await navigator.storage.persist());
  } catch {
    return false;
  }
}

export async function readStorageEstimate() {
  try {
    if (!navigator.storage?.estimate) return { usage: null, quota: null };
    const estimate = await navigator.storage.estimate();
    return {
      usage: Number.isFinite(estimate.usage) ? estimate.usage : null,
      quota: Number.isFinite(estimate.quota) ? estimate.quota : null,
    };
  } catch {
    return { usage: null, quota: null };
  }
}

export async function refreshStorageStatus(element) {
  if (!element) return "";
  let persisted = false;
  try {
    persisted = Boolean(navigator.storage?.persisted && (await navigator.storage.persisted()));
  } catch {
    persisted = false;
  }
  const estimate = await readStorageEstimate();
  const text = storageStatusText({
    persisted,
    usage: estimate.usage,
    quota: estimate.quota,
    ios: isAppleMobile(),
  });
  element.textContent = text;
  return text;
}

export function prefetchEmulatorAssets(onProgress) {
  return new Promise((resolve, reject) => {
    if (!navigator.serviceWorker) {
      reject(new Error("This browser has no service worker."));
      return;
    }
    const timer = setTimeout(() => reject(new Error("The offline download took too long.")), 180000);
    navigator.serviceWorker.ready
      .then((registration) => {
        if (!registration.active) throw new Error("The offline cache is not ready yet.");
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => {
          const data = event.data || {};
          if (onProgress) onProgress(data);
          if (data.finished) {
            clearTimeout(timer);
            resolve(data);
          }
        };
        registration.active.postMessage({ type: "prefetch-emulator", urls: emulatorAssetUrls() }, [channel.port2]);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}
