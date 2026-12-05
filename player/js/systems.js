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
];

const BY_ID = Object.fromEntries(SYSTEMS.map((system) => [system.id, system]));

const BY_EXT = {};
for (const system of SYSTEMS) {
  for (const ext of system.exts) BY_EXT[ext] = system.id;
}

export const FILE_ACCEPT = ".gb,.gbc,.gba,.md,.gen,.smd,.bin,.32x,.zip,.sav,.srm";

export function systemById(id) {
  return BY_ID[id] || null;
}

export function extensionOf(name) {
  const match = String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

/** Genesis ROMs carry the ASCII bytes SEGA at 0x100. */
export function hasSegaHeader(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (view.length < 0x104) return false;
  return view[0x100] === 0x53 && view[0x101] === 0x45 && view[0x102] === 0x47 && view[0x103] === 0x41;
}

/**
 * Pick a system from a filename and, for an ambiguous .bin, its header.
 * `.zip` and `.sav` are reported so the library can unpack or match them.
 */
export function detectSystem(filename, bytes) {
  const ext = extensionOf(filename);
  if (ext === "sav" || ext === "srm") return { kind: "sav" };
  if (ext === "zip") return { kind: "zip" };
  if (ext === "bin") {
    if (hasSegaHeader(bytes)) return { id: "genesis" };
    return { error: "no Genesis SEGA header." };
  }
  const id = BY_EXT[ext];
  if (!id) return { error: "isn't a game file this player knows." };
  return { id };
}
