import assert from "node:assert/strict";
import { deflateRawSync, crc32 } from "node:zlib";
import test from "node:test";
import {
  GAME_BOY_LOGO,
  classifyZipNames,
  detectSystem,
  has32xHeader,
  hasGbaHeader,
  hasSegaHeader,
} from "../player/js/systems.js";
import { readZip } from "../player/js/zip.js";
import {
  arcadeTitle,
  cleanTitle,
  headerTitle,
  isJunkTitle,
  matchSave,
  stateKeyFor,
  titleForGame,
} from "../player/js/names.js";

function bytes(size) {
  return new Uint8Array(size);
}

function writeAscii(buffer, offset, text) {
  for (let i = 0; i < text.length; i += 1) buffer[offset + i] = text.charCodeAt(i);
}

test("clean titles drop extensions, underscores, regions, and revisions", () => {
  assert.equal(cleanTitle("Super_Mario_Land_(USA)_[!].gb"), "Super Mario Land");
  assert.equal(cleanTitle("Sonic_The_Hedgehog_(USA)_(Rev_1).md"), "Sonic The Hedgehog");
  assert.equal(cleanTitle("streets_of_rage_(Europe).bin"), "streets of rage");
  assert.equal(cleanTitle("Pokemon_-_Blue_Version_(USA,_Europe).gb"), "Pokemon - Blue Version");
  assert.equal(cleanTitle("Link's_Awakening_(Europe)_(En,Fr,De)_(Rev_2)_[T+Eng].gbc"), "Link's Awakening");
  assert.equal(cleanTitle("Final Fantasy (I) (USA).gb"), "Final Fantasy (I)");
  assert.equal(cleanTitle("Dr. Mario (World).gb"), "Dr. Mario");
});

test("junk filenames fall back to the cartridge header", () => {
  assert.equal(isJunkTitle("rom"), true);
  assert.equal(isJunkTitle("file"), true);
  assert.equal(isJunkTitle(""), true);
  assert.equal(isJunkTitle("12345"), true);
  assert.equal(isJunkTitle("ab12cd34"), true);
  assert.equal(isJunkTitle("Super Mario Land"), false);

  const gb = bytes(0x150);
  writeAscii(gb, 0x134, "TETRIS");
  assert.equal(headerTitle("gb", gb), "TETRIS");
  assert.equal(titleForGame("rom.gb", "gb", gb), "TETRIS");
  assert.equal(titleForGame("Super_Mario_Land_(USA)_[!].gb", "gb", gb), "Super Mario Land");

  const gbc = bytes(0x150);
  gbc[0x143] = 0xc0;
  writeAscii(gbc, 0x134, "ZELDA");
  writeAscii(gbc, 0x143, "!");
  assert.equal(headerTitle("gbc", gbc), "ZELDA");
  assert.equal(titleForGame("download.gbc", "gbc", gbc), "ZELDA");

  const gba = bytes(0x100);
  writeAscii(gba, 0xa0, "METROID");
  assert.equal(headerTitle("gba", gba), "METROID");
  assert.equal(titleForGame("file (Rev 1).gba", "gba", gba), "METROID");
  assert.equal(titleForGame("rom", "gb", gb), "TETRIS");
  assert.equal(titleForGame("games.zip", "gb", gb), "games");
});

function gameBoy(title, { cgb = false } = {}) {
  const rom = bytes(0x150);
  rom.set(GAME_BOY_LOGO, 0x104);
  writeAscii(rom, 0x134, title);
  if (cgb) rom[0x143] = 0xc0;
  return rom;
}

test("headers decide the system, and unsupported files are refused", () => {
  const genesis = bytes(0x200);
  writeAscii(genesis, 0x100, "SEGA GENESIS");
  assert.equal(hasSegaHeader(genesis), true);
  assert.deepEqual(detectSystem("streets.bin", genesis), { id: "genesis" });
  assert.deepEqual(detectSystem("Sonic.md", genesis), { id: "genesis" });

  const x32 = bytes(0x200);
  writeAscii(x32, 0x100, "SEGA 32X      ");
  assert.equal(has32xHeader(x32), true);
  assert.deepEqual(detectSystem("After_Burner.32x", x32), { id: "32x" });
  assert.deepEqual(detectSystem("After_Burner.32x", genesis).error, "Not supported.");

  const gb = gameBoy("TETRIS");
  const gbc = gameBoy("ZELDA", { cgb: true });
  assert.deepEqual(detectSystem("land.gb", gb), { id: "gb" });
  assert.deepEqual(detectSystem("land.gb", gbc), { id: "gbc" });
  assert.deepEqual(detectSystem("land.gbc", gbc), { id: "gbc" });
  assert.equal(detectSystem("land.gb", bytes(0x150)).error, "Not supported.");

  const gba = bytes(0x100);
  writeAscii(gba, 0xa0, "METROID");
  gba[0xb2] = 0x96;
  assert.equal(hasGbaHeader(gba), true);
  assert.deepEqual(detectSystem("land.gba", gba), { id: "gba" });
  assert.equal(detectSystem("land.gba", bytes(0x100)).error, "Not supported.");

  assert.deepEqual(detectSystem("pack.zip"), { kind: "zip" });
  assert.deepEqual(detectSystem("land.sav"), { kind: "sav" });
  assert.equal(detectSystem("side.tap", bytes(16)).error, "Not supported.");
  assert.equal(detectSystem("notes.txt").error, "Not supported.");

  const other = bytes(0x200);
  writeAscii(other, 0x100, "NOPE");
  assert.equal(detectSystem("notes.bin", other).error, "Not supported.");
});

test("zip names split arcade sets from cartridges and tapes", () => {
  assert.equal(classifyZipNames(["epr.1", "readme.txt"]).kind, "arcade");
  assert.equal(classifyZipNames(["game.gb"]).kind, "console");
  assert.equal(classifyZipNames(["chip.bin"]).kind, "bins");
  assert.equal(classifyZipNames(["side_a.tap"]).kind, "reject");
  assert.equal(classifyZipNames(["disk.d64", "notes.txt"]).kind, "reject");
  assert.equal(classifyZipNames(["readme.txt"]).kind, "reject");
  assert.equal(arcadeTitle("topgunnr.zip"), "Top Gunner");
  assert.equal(arcadeTitle("wldwitcha.zip"), "Wild Witch");
  assert.equal(arcadeTitle("starwars.zip"), "Star Wars");
  assert.equal(arcadeTitle("tempest.zip"), "Tempest");
  assert.equal(arcadeTitle("notaset.zip"), "notaset");
});

test("saves match one game by base name", () => {
  const library = [
    { id: "usa", name: "Game_(USA).gb", title: "Game" },
    { id: "eu", name: "Game_(Europe).gb", title: "Game" },
    { id: "sonic", name: "Sonic_The_Hedgehog_(USA)_(Rev_1).md", title: "Sonic The Hedgehog" },
  ];
  assert.equal(matchSave("Game_(USA).sav", library).id, "usa");
  assert.equal(matchSave("Sonic The Hedgehog.srm", library).id, "sonic");
  assert.equal(matchSave("Game.sav", library).ambiguous, true);
  assert.equal(matchSave("missing.sav", library), null);
});

test("state keys stay in the cabinet-build shape", () => {
  const id = `genesis:${"a".repeat(64)}`;
  assert.equal(stateKeyFor("Sonic_The_Hedgehog_(USA).md", id), `Sonic_The_Hedgehog_ USA__${"a".repeat(12)}`);
});

function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const raw = Buffer.from(file.data);
    const method = file.method ?? 0;
    const stored = method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw) >>> 0;
    const local = Buffer.alloc(30 + name.length + stored.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    stored.copy(local, 30 + name.length);
    locals.push(local);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length;
  }
  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, eocd]);
}

test("zip entries come back out, including deflate", async () => {
  const packed = makeZip([
    { name: "folder/Wario_Land_(Europe).gbc", data: Buffer.from("gbc-bytes") },
    { name: "__MACOSX/._junk.gbc", data: Buffer.from("skip") },
    { name: "Wario_Land_(Europe).sav", data: Buffer.from("save-bytes"), method: 8 },
  ]);
  const files = await readZip(packed);
  assert.deepEqual(
    files.map((file) => file.name),
    ["Wario_Land_(Europe).gbc", "Wario_Land_(Europe).sav"],
  );
  assert.equal(files[0].data.byteLength, 9);
  assert.equal(Buffer.from(files[0].data).toString(), "gbc-bytes");
  assert.equal(Buffer.from(files[1].data).toString(), "save-bytes");
});
