const SHELL_CACHE = "counter-cade-shell-v4";
const EMULATOR_CACHE = "counter-cade-emulator-v1";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/cabinet.css",
  "./js/app.js",
  "./js/db.js",
  "./js/names.js",
  "./js/offline.js",
  "./js/systems.js",
  "./js/zip.js",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

const ROM_EXT = /\.(gb|gbc|gba|zip|7z|sav|srm|bin|nes|sfc|smc|md|gen|smd|32x|iso|chd|cue|nds)$/i;

function isEmulatorAsset(url) {
  if (url.origin !== "https://cdn.emulatorjs.org") return false;
  if (!url.pathname.startsWith("/stable/data/")) return false;
  if (ROM_EXT.test(url.pathname) || /\/bios\//i.test(url.pathname)) return false;
  return /\.(js|css|json|data|wasm|png|svg|txt)$/i.test(url.pathname);
}

async function matchEmulator(url) {
  const cache = await caches.open(EMULATOR_CACHE);
  return (await cache.match(url)) || (await cache.match(new Request(url)));
}

async function storeEmulator(url, response) {
  if (!response || response.bodyUsed) return;
  if (!(response.ok || response.type === "opaque")) return;
  const cache = await caches.open(EMULATOR_CACHE);
  await cache.put(url, response.clone());
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => {
              if (key === SHELL_CACHE || key === EMULATOR_CACHE) return false;
              return key.startsWith("counter-cade-shell-") || key.startsWith("counter-cade-emulator-");
            })
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "prefetch-emulator" || !event.ports?.[0]) return;
  const port = event.ports[0];
  const urls = Array.isArray(event.data.urls) ? event.data.urls.filter(isEmulatorAssetString) : [];
  event.waitUntil(prefetchEmulator(urls, port));
});

function isEmulatorAssetString(href) {
  try {
    return isEmulatorAsset(new URL(href));
  } catch {
    return false;
  }
}

async function prefetchEmulator(urls, port) {
  const cache = await caches.open(EMULATOR_CACHE);
  let ok = 0;
  let failed = 0;
  for (let index = 0; index < urls.length; index += 1) {
    const url = urls[index];
    try {
      const response = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store" });
      if (response.ok) {
        await cache.put(url, response);
        ok += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
    port.postMessage({
      done: index + 1,
      total: urls.length,
      ok,
      failed,
      finished: index + 1 === urls.length,
    });
  }
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (isEmulatorAsset(url)) {
    event.respondWith(emulatorCacheFirst(event.request, url.href));
    return;
  }
  if (url.origin !== self.location.origin) return;
  event.respondWith(shellNetworkFirst(event.request));
});

async function emulatorCacheFirst(request, href) {
  const cached = await matchEmulator(href);
  if (cached) return cached;
  const response = await fetch(request);
  await storeEmulator(href, response);
  return response;
}

async function shellNetworkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const home = await caches.match("./index.html");
      if (home) return home;
    }
    throw new Error("offline");
  }
}
