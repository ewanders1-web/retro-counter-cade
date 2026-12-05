/** Systems on the floor. Cores are EmulatorJS names; games are never bundled. */
export const SYSTEMS = [
  {
    id: "gb",
    core: "gb",
    scheme: "gb",
    name: "Game Boy",
    short: "GB",
    badge: "GB",
    year: "1989",
    exts: ["gb"],
    marquee: "linear-gradient(180deg, #d7ff6a 0%, #3d7a12 55%, #16300c 100%)",
    ink: "#102006",
  },
  {
    id: "gbc",
    core: "gb",
    scheme: "gb",
    name: "Game Boy Color",
    short: "GBC",
    badge: "GBC",
    year: "1998",
    exts: ["gbc"],
    marquee: "linear-gradient(180deg, #9af6ff 0%, #6a4bff 42%, #2a0a4a 100%)",
    ink: "#14081f",
  },
  {
    id: "gba",
    core: "gba",
    scheme: "gba",
    name: "Game Boy Advance",
    short: "GBA",
    badge: "GBA",
    year: "2001",
    exts: ["gba"],
    marquee: "linear-gradient(180deg, #c4b5ff 0%, #6d4dff 40%, #1b1038 100%)",
    ink: "#140c28",
  },
  {
    id: "genesis",
    core: "segaMD",
    scheme: "segaMD",
    name: "Genesis",
    short: "Genesis",
    badge: "Genesis",
    year: "1989",
    exts: ["md", "gen", "smd"],
    marquee: "linear-gradient(180deg, #7eb6ff 0%, #123a9a 48%, #071433 100%)",
    ink: "#f4e2a8",
  },
  {
    id: "32x",
    core: "sega32x",
    scheme: "sega32x",
    name: "Sega 32X",
    short: "32X",
    badge: "32X",
    year: "1994",
    exts: ["32x"],
    marquee: "linear-gradient(180deg, #ffb3a8 0%, #c8102e 46%, #1a0a0c 100%)",
    ink: "#1a0808",
  },
  {
    id: "arcade",
    // "mame" is the EmulatorJS family. It keeps the zip filename intact and
    // runs mame2003_plus, the first core in that family. Threads stay off,
    // so Safari gets the non-pthread build.
    core: "mame",
    scheme: "mame",
    name: "Arcade",
    short: "Arcade",
    badge: "Arcade",
    year: "1980",
    exts: [],
    marquee: "linear-gradient(180deg, #ffe27a 0%, #e4572e 48%, #1a0a08 100%)",
    ink: "#1a0c08",
  },
];

const BY_ID = Object.fromEntries(SYSTEMS.map((system) => [system.id, system]));

export const FILE_ACCEPT = ".gb,.gbc,.gba,.md,.gen,.smd,.bin,.32x,.zip,.sav,.srm";

const CONSOLE_EXT = new Set(["gb", "gbc", "gba", "md", "gen", "smd", "32x"]);
const SAVE_EXT = new Set(["sav", "srm"]);
const DOC_EXT = new Set([
  "txt", "nfo", "xml", "html", "htm", "pdf", "png", "jpg", "jpeg", "gif", "bmp", "svg",
  "diz", "ini", "cfg", "json", "url", "rtf", "csv", "log",
]);
const UNSUPPORTED_EXT = new Set([
  "tap", "t64", "d64", "prg", "crt", "g64", "nib", "d71", "d81", "p00", "tcrt",
  "nes", "fds", "unf", "sfc", "smc", "fig", "z64", "n64", "v64", "nds",
  "iso", "cue", "chd", "gdi", "cdi", "cso", "pbp",
  "pce", "sgx", "sms", "gg", "a26", "a78", "lnx", "j64", "jag", "vb", "vboy",
  "ngp", "ngc", "ws", "wsc", "col", "int", "vec", "woz", "adf", "hdf", "dsk",
]);

/** Official Game Boy / Color Nintendo logo at 0x104. */
export const GAME_BOY_LOGO = new Uint8Array([
  0xce, 0xed, 0x66, 0x66, 0xcc, 0x0d, 0x00, 0x0b, 0x03, 0x73, 0x00, 0x83, 0x00, 0x0c, 0x00, 0x0d,
  0x00, 0x08, 0x11, 0x1f, 0x88, 0x89, 0x00, 0x0e, 0xdc, 0xcc, 0x6e, 0xe6, 0xdd, 0xdd, 0xd9, 0x99,
  0xbb, 0xbb, 0x67, 0x63, 0x6e, 0x0e, 0xec, 0xcc, 0xdd, 0xdc, 0x99, 0x9f, 0xbb, 0xb9, 0x33, 0x3e,
]);

export function systemById(id) {
  return BY_ID[id] || null;
}

export function extensionOf(name) {
  const match = String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function asBytes(bytes) {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
}

function asciiAt(view, offset, length) {
  if (view.length < offset + length) return "";
  let text = "";
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(view[offset + i]);
  return text;
}

/** Genesis ROMs carry the ASCII bytes SEGA at 0x100. */
export function hasSegaHeader(bytes) {
  const view = asBytes(bytes);
  return asciiAt(view, 0x100, 4) === "SEGA";
}

/** 32X ROMs carry "SEGA 32X" at 0x100. */
export function has32xHeader(bytes) {
  return asciiAt(asBytes(bytes), 0x100, 8) === "SEGA 32X";
}

/** SMD copier dumps use a 512-byte header marked AA BB. */
export function hasSmdHeader(bytes) {
  const view = asBytes(bytes);
  return view.length > 0x200 && view[8] === 0xaa && view[9] === 0xbb;
}

export function hasGameBoyHeader(bytes) {
  const view = asBytes(bytes);
  if (view.length < 0x150) return false;
  for (let i = 0; i < GAME_BOY_LOGO.length; i += 1) {
    if (view[0x104 + i] !== GAME_BOY_LOGO[i]) return false;
  }
  const cgb = view[0x143] === 0x80 || view[0x143] === 0xc0;
  const end = cgb ? 0x143 : 0x144;
  for (let i = 0x134; i < end; i += 1) {
    const code = view[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) return true;
  }
  return false;
}

/** GBA title at 0xA0 and the fixed header byte 0x96 at 0xB2. */
export function hasGbaHeader(bytes) {
  const view = asBytes(bytes);
  if (view.length < 0xb3 || view[0xb2] !== 0x96) return false;
  for (let i = 0xa0; i < 0xac; i += 1) {
    const code = view[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) return true;
  }
  return false;
}

/**
 * Decide what a loose file is from its extension and header.
 * A matching extension is not enough: the header has to agree.
 */
export function validateRom(filename, bytes) {
  const ext = extensionOf(filename);
  const view = asBytes(bytes);
  if (ext === "sav" || ext === "srm") return { kind: "sav" };
  if (ext === "zip") return { kind: "zip" };
  if (UNSUPPORTED_EXT.has(ext)) return { error: "Not supported." };
  if (ext === "gb" || ext === "gbc") {
    if (!hasGameBoyHeader(view)) return { error: "Not supported." };
    const cgb = view[0x143] === 0x80 || view[0x143] === 0xc0;
    return { id: ext === "gbc" || cgb ? "gbc" : "gb" };
  }
  if (ext === "gba") {
    if (!hasGbaHeader(view)) return { error: "Not supported." };
    return { id: "gba" };
  }
  if (ext === "32x") {
    if (!has32xHeader(view)) return { error: "Not supported." };
    return { id: "32x" };
  }
  if (ext === "md" || ext === "gen" || ext === "bin" || ext === "smd") {
    if (has32xHeader(view)) return { id: "32x" };
    if (hasSegaHeader(view)) return { id: "genesis" };
    if (ext === "smd" && hasSmdHeader(view)) return { id: "genesis" };
    return { error: "Not supported." };
  }
  return { error: "Not supported." };
}

export function detectSystem(filename, bytes) {
  return validateRom(filename, bytes);
}

function baseName(name) {
  return String(name || "").split(/[/\\]/).pop() || "";
}

/**
 * Sort the names inside a zip before any bytes are inflated.
 * `reject` is an unsupported platform (a C64 tape, NES, and so on).
 * `console` has a Game Boy / Genesis / 32X file to check.
 * `bins` are `.bin` files that might be Genesis or bare MAME chips.
 * `arcade` is a ROM-chip set and must stay zipped.
 */
export function classifyZipNames(names) {
  const files = [];
  for (const name of names || []) {
    const base = baseName(name);
    if (!base || base.startsWith(".")) continue;
    files.push(base);
  }
  if (files.some((name) => UNSUPPORTED_EXT.has(extensionOf(name)))) return { kind: "reject" };
  const consoleFiles = files.filter((name) => CONSOLE_EXT.has(extensionOf(name)));
  const bins = files.filter((name) => extensionOf(name) === "bin");
  const chips = files.filter((name) => {
    const ext = extensionOf(name);
    if (!ext) return true;
    if (CONSOLE_EXT.has(ext) || ext === "bin" || SAVE_EXT.has(ext) || DOC_EXT.has(ext) || ext === "zip") return false;
    return true;
  });
  if (consoleFiles.length) return { kind: "console" };
  if (bins.length) return { kind: "bins" };
  if (chips.length) return { kind: "arcade" };
  return { kind: "reject" };
}
