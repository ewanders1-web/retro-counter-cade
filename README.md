# Counter-Cade

A mobile-first page for playing game files you already own. It runs in Safari on iPhone and iPad, and in a desktop browser. Cartridges are chosen from the device. They are cached in that browser's IndexedDB so a cabinet can start them again. Nothing is uploaded, and this repository does not contain ROMs, BIOS files, or saves.

The emulator is [EmulatorJS](https://emulatorjs.org/) (GPL-3.0). Cores are loaded in the browser from `https://cdn.emulatorjs.org/stable/data/`. They are not vendored here. The first time you power on a system, the page needs a network connection to fetch that core. The game file itself is never fetched from a server.

## Pages URL

GitHub Pages publishes **only** the `/player` folder, via Actions.

For this repository the site is:

**https://ewanders1-web.github.io/retro-counter-cade/**

The pattern for a project site is `https://<owner>.github.io/<repository>/`.

## What to click in GitHub

1. Open the repository **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge the player to `main`. The **Pages** workflow uploads `/player` and deploys it.
4. If the first run sits at **Waiting for review**, open the **Actions** tab and approve the `github-pages` environment.

Do not switch Pages to **Deploy from a branch**. That would publish the whole repository. The Actions workflow is what keeps game files, if any are ever added outside `/player`, off the site. The workflow also fails if a ROM-like file is inside `/player`.

## On an iPhone or iPad

1. Open the Pages URL in **Safari** (the share sheet used below is Safari's, not Chrome's).
2. Tap **Share → Add to Home Screen**, then open Counter-Cade from the icon. That gives you a full-screen icon and makes local saves more likely to stick around. iOS can still delete website data after a long time; export `.sav` files you care about.
3. Tap a cabinet, then **Insert** (or tap an empty screen). Pick a file from **Files** or iCloud Drive.
4. You can select a matching `.sav` in the same picker. Battery saves and save states stay in IndexedDB on the device. **Export .sav** / **Import .sav** are on the play screen and on each cartridge's **•••** menu. On iOS, export shows a link because Safari will only save a file from a tap.
5. Tap **POWER**, then play with the on-screen pad. **Cabinet** returns to the floor. iPhone does not support the browser Fullscreen API; the player already fills the screen.

Accepted files: `.gb`, `.gbc`, `.gba`, `.md`, `.gen`, `.bin`, `.smd`, `.32x`, and `.zip`. A loose `.bin` is treated as Genesis / Mega Drive. A `.zip` uses the cabinet you dropped or inserted it on. Dropping a file on a desktop cabinet does the same thing.

## Cabinets

| Cabinet | Core | Files |
| --- | --- | --- |
| Game Boy | `gb` (Gambatte) | `.gb`, `.zip` |
| Game Boy Color | `gb` (Gambatte) | `.gbc`, `.zip` |
| Game Boy Advance | `gba` (mGBA) | `.gba`, `.zip` |
| Genesis / Mega Drive | `segaMD` (Genesis Plus GX) | `.md`, `.gen`, `.bin`, `.smd`, `.zip` |
| Sega 32X | `sega32x` (PicoDrive) | `.32x`, `.zip` |

BIOS files are not included. Gambatte, mGBA, and Genesis Plus GX boot commercial games without one. PicoDrive's 32X BIOS is optional; the core has a high-level replacement, so 32X games are not given a BIOS by this site.

**Arcade / MAME is not included.** EmulatorJS's arcade core is MAME 2003. A useful arcade cabinet needs per-game ROM sets and, for Neo Geo and several other boards, BIOS zips. This site will not ship BIOS files, so that cabinet is left off the floor.

## Local preview

From the repository root:

```bash
python3 -m http.server 8765
```

Open `http://127.0.0.1:8765/player/`. The root `index.html` only points at `/player` and does not load an emulator.

## Files that were already in the repo

When this player was added, the repository contained `index.html` and an empty `roms.json` and no `.gb`, `.gba`, `.md`, `.bin`, `.zip`, `.sav`, or other game data. `roms.json` was removed so the site has no ROM catalog.
