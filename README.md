# Counter-Cade

A mobile-first page for playing game files you already own. It runs in Safari on iPhone and iPad, and in a desktop browser. Games are chosen from the device and cached in that browser's IndexedDB, one tile per game. Nothing is uploaded, and this repository does not contain ROMs, BIOS files, or saves.

The emulator is [EmulatorJS](https://emulatorjs.org/) (GPL-3.0). Cores are loaded in the browser from `https://cdn.emulatorjs.org/stable/data/`. They are not vendored here. The first time you power on a system, the page needs a network connection to fetch that core. After that, the service worker keeps the loader and that core on the device, so the same system can power on offline. **Download for offline** fetches the legacy core for every system ahead of time. Games and saves stay in IndexedDB. Nothing is uploaded, and this repository does not contain ROMs or BIOS.

## Pages URL

**https://ewanders1-web.github.io/retro-counter-cade/**

The pattern for a project site is `https://<owner>.github.io/<repository>/`. That URL opens the player either way Pages is published:

- **Deploy from a branch** (what this repo uses today) serves the whole `main` branch. The repo-root `index.html` immediately sends the browser to `./player/` with a meta refresh and `location.replace`. A plain link is there if both of those are ignored.
- **GitHub Actions** uploads only the `/player` folder, so that folder *is* the site root. The redirect page is not in the upload. The same URL is the cabinet page, and it does not bounce to a nested `/player/player/` path.

## What to click in GitHub

Pages is already on for this repository. Nothing else is required for the link above.

To publish only `/player` later, open **Settings → Pages** and under **Build and deployment** set **Source** to **GitHub Actions**. The **Pages** workflow uploads `/player` and refuses the deploy if that folder contains a ROM, BIOS, or save. If a run sits at **Waiting for review**, open the **Actions** tab and approve the `github-pages` environment.

## On an iPhone or iPad

1. Open the Pages URL in **Safari** (the share sheet used below is Safari's, not Chrome's).
2. Tap **Share → Add to Home Screen**, then open Counter-Cade from the icon. That gives you a full-screen icon and makes local saves more likely to stick around. iOS can still delete website data after a long time; export `.sav` files you care about.
3. Tap **Add games** and pick one or more files from **Files** or iCloud Drive. Each game becomes its own tile, labeled from the filename (region tags, revision tags, and underscores removed) and sorted A to Z. Game Boy, Color, and Advance files with a junk filename use the title stored in the cartridge header.
4. You can select a `.sav` in the same picker. It is matched to a game by file name. Battery saves and save states stay in IndexedDB on the device, one set per game. **Export .sav** / **Import .sav** are on the play screen and on the tile's edit sheet. On iOS, export shows a link because Safari will only save a file from a tap.
5. Tap a tile to play. Tap **POWER**, then play with the on-screen pad. **Library** returns to the floor. Hold a tile, or tap **Edit**, to rename it or remove the cached copy. Removing a tile does not delete the file you picked. iPhone does not support the browser Fullscreen API; the player already fills the screen.

Games already cached by the earlier one-cabinet-per-system build are shown as tiles the next time the library opens. Their save-state keys are left as they were, so a rename does not drop an old state.

Accepted files: `.gb`, `.gbc`, `.gba`, `.md`, `.gen`, `.smd`, `.bin`, `.32x`, `.zip`, and `.sav` (`.srm` saves too). Each cartridge has to match its header: the Nintendo logo for Game Boy and Color, the GBA header byte `0x96`, `SEGA` at byte `0x100` for Genesis, and `SEGA 32X` for 32X. A zip of those cartridges is unpacked. A zip of MAME chip files is Arcade and is kept zipped under its original name. A zip of anything else, including a Commodore tape (`.tap`, `.t64`, `.d64`, `.prg`), is refused with "Not supported" and no tile is added. On a computer, drop files anywhere on the library.

## Systems

| System | Badge | Core | Files |
| --- | --- | --- | --- |
| Game Boy | GB | `gb` (Gambatte) | `.gb`, `.zip` |
| Game Boy Color | GBC | `gb` (Gambatte) | `.gbc`, `.zip` |
| Game Boy Advance | GBA | `gba` (mGBA) | `.gba`, `.zip` |
| Genesis / Mega Drive | Genesis | `segaMD` (Genesis Plus GX) | `.md`, `.gen`, `.smd`, `.bin` with a `SEGA` header, `.zip` |
| Sega 32X | 32X | `sega32x` (PicoDrive) | `.32x` with a `SEGA 32X` header, `.zip` |
| Arcade | Arcade | `mame` → `mame2003_plus` | A `.zip` of MAME chip files, passed to the core still zipped |

BIOS files are not included and are not downloaded. Gambatte, mGBA, and Genesis Plus GX boot commercial games without one. PicoDrive's 32X BIOS is optional; the core has a high-level replacement, so 32X games are not given a BIOS by this site. Arcade uses your own MAME 2003-Plus set zip. Known free sets (such as `topgunnr` → Top Gunner and `tempest` → Tempest) are titled on the tile. Other set names are shown as the zip's base name. Neo Geo and other boards that need a BIOS zip will not boot here, because this site will not fetch or ship BIOS files. The on-screen arcade pad has Coin and Start. If a core opens with no game (the RetroArch menu), the page covers it and offers Back to Library. A cached file that fails the header check is marked Unsupported and can be removed.

## Local preview

From the repository root:

```bash
python3 -m http.server 8765
```

Open `http://127.0.0.1:8765/`. The root page redirects to `/player/`. The player itself does not load an emulator until you tap a game.

## Files that were already in the repo

When this player was added, the repository contained `index.html` and an empty `roms.json` and no `.gb`, `.gba`, `.md`, `.bin`, `.zip`, `.sav`, or other game data. `roms.json` was removed so the site has no ROM catalog.
