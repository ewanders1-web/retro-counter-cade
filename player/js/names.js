/**
 * Display names and the stable EmulatorJS save key.
 * The save key matches the cabinet build on purpose: renaming a tile
 * must not orphan battery saves or save states already in the browser.
 */

const REGION = new Set([
  "usa",
  "us",
  "u",
  "europe",
  "eu",
  "e",
  "japan",
  "jap",
  "j",
  "world",
  "w",
  "australia",
  "aus",
  "france",
  "germany",
  "spain",
  "italy",
  "netherlands",
  "holland",
  "sweden",
  "korea",
  "brazil",
  "canada",
  "china",
  "asia",
  "uk",
  "united kingdom",
  "hong kong",
  "taiwan",
  "england",
  "scandinavia",
  "en",
  "ja",
  "fr",
  "de",
  "es",
  "it",
  "nl",
  "pt",
  "sv",
  "no",
  "da",
  "fi",
  "zh",
  "ko",
  "eng",
  "jpn",
  "fre",
  "ger",
  "spa",
  "ita",
  "dut",
  "por",
  "swe",
]);

const JUNK = /^(?:roms?|games?|files?|downloads?|untitled|cartridges?|carts?|new|tmp|temp|images?|backups?|cop(?:y|ies)|gb|gbc|gba|genesis|bin|bios|test)$/i;

function extensionOf(name) {
  const match = String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function isRevision(part) {
  return (
    /^(?:rev(?:ision)?|ver|version|v)\.?\s*[a-z0-9][a-z0-9.]*$/i.test(part) ||
    /^(?:beta|proto|prototype|sample|demo|unl|unlicensed|pirate|promo|preview|alpha)(?:\s+[a-z0-9.]+)?$/i.test(part) ||
    /^(?:sgb enhanced|gb compatible|cgb\+?|dmg)$/i.test(part)
  );
}

function isParenTag(inner) {
  const parts = String(inner)
    .split(/[,+/]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return false;
  return parts.every((part) => REGION.has(part.toLowerCase()) || isRevision(part));
}

function isDumpBracket(inner) {
  const tag = String(inner).trim();
  if (/^!+$/.test(tag)) return true;
  if (/^[bhtofacpx][0-9a-z]*$/i.test(tag)) return true;
  if (/^t[-+][a-z0-9][a-z0-9.+_-]*$/i.test(tag)) return true;
  return false;
}

function stripTags(input) {
  let name = input;
  let previous = "";
  while (name !== previous) {
    previous = name;
    name = name.replace(/\s*\[([^\]]*)\]/g, (full, inner) =>
      isDumpBracket(inner) || isParenTag(inner) ? " " : full,
    );
    name = name.replace(/\s*\(([^)]*)\)/g, (full, inner) => (isParenTag(inner) ? " " : full));
    name = name.replace(/\s+/g, " ").trim();
  }
  return name;
}

export function cleanTitle(filename) {
  let name = String(filename ?? "").replace(/^.*[/\\]/, "");
  name = name.replace(/\.(?:gb|gbc|gba|md|gen|smd|bin|32x|zip|sav|srm)$/i, "");
  name = name.replace(/_/g, " ");
  name = stripTags(name);
  name = name.replace(/^[-–—.]+|[-–—.]+$/g, "").trim();
  return name;
}

export function isJunkTitle(title) {
  const text = String(title || "").trim();
  if (text.length < 2) return true;
  const letters = text.replace(/[^a-z0-9]/gi, "");
  if (letters.length < 2) return true;
  if (/^\d+$/.test(letters)) return true;
  if (/^[0-9a-f]{8,}$/i.test(letters)) return true;
  return JUNK.test(text);
}

function readAscii(bytes, offset, length) {
  if (!length || offset >= bytes.length) return "";
  let out = "";
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    const code = bytes[i];
    if (code === 0) break;
    if (code < 32 || code > 126) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

/** Game Boy / Color title at 0x134, Game Boy Advance title at 0xA0. */
export function headerTitle(system, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (system === "gba") return readAscii(data, 0xa0, 12);
  if (system === "gb" || system === "gbc") {
    const cgb = data.length > 0x143 ? data[0x143] : 0;
    const length = cgb === 0x80 || cgb === 0xc0 ? 15 : 16;
    return readAscii(data, 0x134, length);
  }
  return "";
}

export function titleForGame(filename, system, bytes) {
  const cleaned = cleanTitle(filename);
  if (!isJunkTitle(cleaned)) return cleaned;
  const ext = extensionOf(filename);
  let handheld = "";
  if (ext === "gb" || ext === "gbc" || ext === "gba") handheld = ext;
  else if (!ext && (system === "gb" || system === "gbc" || system === "gba")) handheld = system;
  if (bytes && handheld) {
    const header = headerTitle(handheld, bytes);
    if (header) return header;
  }
  return cleaned || "Untitled";
}

export function fileStem(filename) {
  return String(filename || "")
    .replace(/^.*[/\\]/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Match a .sav / .srm to a cached game.
 * Exact filename stem wins. A cleaned stem is used only when it hits one game.
 */
export function matchSave(savName, library) {
  const stem = fileStem(savName);
  const exact = library.filter((game) => fileStem(game.name) === stem);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return { ambiguous: true };
  const loose = cleanTitle(savName).toLowerCase();
  if (loose.length < 2) return null;
  const hits = library.filter((game) => {
    const fromFile = cleanTitle(game.name).toLowerCase();
    const fromTitle = String(game.title || "").trim().toLowerCase();
    return fromFile === loose || (fromTitle && fromTitle === loose);
  });
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return { ambiguous: true };
  return null;
}

const ARCADE_SETS = {
  alienar: "Alien Arena",
  carpolo: "Car Polo",
  circus: "Circus",
  circuso: "Circus",
  crash: "Crash",
  falcnwlda: "Falcons Wild",
  falcnwldb: "Falcons Wild",
  fax: "FAX",
  fax2: "FAX",
  fireone: "Fire One",
  gridlee: "Gridlee",
  hardhat: "Hard Hat",
  looping: "Looping",
  ripcord: "Rip Cord",
  robby: "Robby Roto",
  robotbwl: "Robot Bowl",
  sidetrac: "Side Trak",
  spectar: "Spectar",
  starfire: "Star Fire",
  starfirea: "Star Fire",
  starfir2: "Star Fire",
  supertnk: "Super Tank",
  targ: "Targ",
  teetert: "Teeter Torture",
  topgunnr: "Top Gunner",
  victory: "Victory",
  victorba: "Victory",
  witchcrde: "Witch Card",
  witchgme: "Witch Game",
  witchjol: "Jolli Witch",
  starwars: "Star Wars",
  tempest: "Tempest",
};

const ARCADE_PREFIXES = [
  ["wldwitch", "Wild Witch"],
  ["wstrike", "Witch Strike"],
  ["wtchjack", "Witch Jack"],
  ["wupndown", "Witch Up & Down"],
];

/** MAME identifies a set by the zip's base name. Known free sets get a title. */
export function arcadeTitle(filename) {
  const set = String(filename || "")
    .replace(/^.*[/\\]/, "")
    .replace(/\.zip$/i, "")
    .toLowerCase();
  if (ARCADE_SETS[set]) return ARCADE_SETS[set];
  for (const [prefix, title] of ARCADE_PREFIXES) {
    if (set.startsWith(prefix)) return title;
  }
  return set || "Arcade";
}

/** Frozen form of the cabinet build's EJS_gameName. */
export function stateKeyFor(filename, id) {
  const base = String(filename || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9._ -]+/g, " ")
    .trim()
    .slice(0, 48);
  return `${base || "cartridge"}__${String(id || "").slice(-12)}`;
}
