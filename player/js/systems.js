/** Cabinets on the floor. Cores are EmulatorJS names; games are never bundled. */
export const SYSTEMS = [
  {
    id: "gb",
    core: "gb",
    scheme: "gb",
    name: "Game Boy",
    short: "GB",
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
    short: "MD",
    year: "1989",
    exts: ["md", "gen", "bin", "smd"],
    marquee: "linear-gradient(180deg, #7eb6ff 0%, #123a9a 48%, #071433 100%)",
    ink: "#f4e2a8",
  },
  {
    id: "32x",
    core: "sega32x",
    scheme: "sega32x",
    name: "Sega 32X",
    short: "32X",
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

export function systemById(id) {
  return BY_ID[id] || null;
}

export function extensionOf(name) {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

/**
 * Pick a cabinet for a filename.
 * `.zip` stays on the cabinet the file was dropped on (or asks if there isn't one).
 * `.bin` is Genesis unless the player already chose another cabinet — there is no
 * reliable way to tell a Genesis `.bin` from anything else, and this floor treats
 * loose `.bin` files as Mega Drive cartridges.
 */
export function resolveSystem(preferredId, ext) {
  if (ext === "sav" || ext === "srm") {
    return { error: "A .sav file needs a game file with it." };
  }
  if (ext === "zip") {
    if (preferredId && BY_ID[preferredId]) return { id: preferredId };
    return { ask: true };
  }
  if (ext === "bin") {
    return { id: "genesis", redirected: Boolean(preferredId && preferredId !== "genesis") };
  }
  const detected = BY_EXT[ext];
  if (!detected) {
    return {
      error: "Use a .gb, .gbc, .gba, .md, .gen, .bin, .smd, .32x, or .zip file.",
    };
  }
  return { id: detected, redirected: Boolean(preferredId && preferredId !== detected) };
}

export function acceptFor(systemId) {
  const system = BY_ID[systemId];
  const exts = system ? system.exts : Object.keys(BY_EXT);
  return [...exts.map((ext) => "." + ext), ".zip", ".sav", ".srm"].join(",");
}

export function displayName(filename) {
  return String(filename).replace(/\.[^.]+$/, "");
}
