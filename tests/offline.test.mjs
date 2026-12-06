import assert from "node:assert/strict";
import test from "node:test";
import {
  emulatorAssetUrls,
  formatBytes,
  isEmulatorAssetUrl,
  storageStatusText,
} from "../player/js/offline.js";

test("offline asset list includes the loader, minified shell, and legacy cores", () => {
  const urls = emulatorAssetUrls();
  for (const needle of [
    "loader.js",
    "emulator.min.js",
    "emulator.min.css",
    "localization/en-US.json",
    "version.json",
    "cores/mame2003_plus-legacy-wasm.data",
    "cores/gambatte-legacy-wasm.data",
    "cores/mgba-legacy-wasm.data",
    "cores/genesis_plus_gx-legacy-wasm.data",
    "cores/picodrive-legacy-wasm.data",
  ]) {
    assert.ok(
      urls.some((url) => url.endsWith(needle)),
      needle,
    );
  }
  assert.equal(urls.some((url) => /\.(gb|gba|zip|sav|bin)$/i.test(url)), false);
  assert.equal(new Set(urls).size, urls.length);
});

test("only emulatorjs code files are cacheable", () => {
  assert.equal(isEmulatorAssetUrl("https://cdn.emulatorjs.org/stable/data/loader.js"), true);
  assert.equal(
    isEmulatorAssetUrl("https://cdn.emulatorjs.org/stable/data/cores/mame2003_plus-legacy-wasm.data"),
    true,
  );
  assert.equal(isEmulatorAssetUrl("https://cdn.emulatorjs.org/stable/data/bios/neogeo.zip"), false);
  assert.equal(isEmulatorAssetUrl("https://cdn.emulatorjs.org/stable/data/roms/game.gb"), false);
  assert.equal(isEmulatorAssetUrl("https://example.com/loader.js"), false);
  assert.equal(isEmulatorAssetUrl("not a url"), false);
});

test("storage status reports persisted, quota, and the iOS tip", () => {
  assert.equal(formatBytes(1500000), "1.4 MB");
  const persisted = storageStatusText({ persisted: true, usage: 1500000, quota: 50 * 1024 * 1024, ios: false });
  assert.match(persisted, /^Storage persisted\./);
  assert.match(persisted, /1\.4 MB of 50\.0 MB used/);
  const ios = storageStatusText({ persisted: false, usage: 10, quota: 20, ios: true });
  assert.match(ios, /not persisted/);
  assert.match(ios, /Add to Home Screen/);
});
