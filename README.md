# WorldChess PGN Exporter

A Chrome extension that exports every game of a [worldchess.com](https://worldchess.com) profile into a single `.pgn` file.

Open your profile, press one button, and the browser downloads a `.pgn` with everything in it, ready to open in ChessBase, Lichess, SCID or whatever you use to analyse.

The interface is in Spanish — it was built as a personal tool. Everything around the code (this file, `CLAUDE.md`, the changelog) is in English.

## Install

It is not on the Chrome Web Store, so it gets loaded unpacked.

1. Download the zip from the [latest release](../../releases/latest) and unzip it (or clone this repository).
2. **Run the setup script and give it your profile id.** From the folder you just unzipped:

   ```bash
   ./setup.sh 123456
   ```

   `123456` is the number in your own profile URL: `worldchess.com/profile/123456/games`. Run it with no argument and it asks for the id. From a clone of the repository, run `./setup.sh` at the root instead.

   **This step is not optional.** The extension refuses to export until it is done: the configured id is the only profile it will ever touch, so somebody else's profile cannot be exported by accident just because it happens to be the open tab. (No bash? Edit `config.js` by hand and put your id in `window.WC_PROFILE_ID`.)
3. Open `chrome://extensions`.
4. Turn on **Developer mode**, top right.
5. Press **Load unpacked** and pick the folder that contains `manifest.json` — the folder you unzipped, or **`src`** in a clone.

To update: download the new version, run `./setup.sh` again (a fresh zip ships with an empty id), and press the reload button on the extension's card.

## Use

1. Open your games page, `https://worldchess.com/profile/<your-id>/games`, signed in.
2. Open the extension popup and press **Exportar partidas a PGN**.
3. Let it run. There are two phases and the popup reports both:
   - **Collection**: it scrolls the list until it has gathered every game. On a profile with ~2000 games this takes several minutes.
   - **Download**: it fetches each game and builds the PGN, six downloads in parallel, with an estimate of the time left.
4. When it finishes, the `.pgn` downloads.

You can cancel halfway; the popup says how many games it had.

**Do not close the profile tab** while it runs. Closing the popup is fine, but then you stop seeing progress.

### If it does not export every game

The WorldChess list is virtualised and sensitive to network speed. If the total it exports falls short:

1. Open the popup log and note **the number it stalls at** and how many scroll rounds it got through.
2. Check whether `scrollTop` was still moving or stuck.
3. Open an issue with the log pasted in.

If `429` errors show up in the log the site is rate-limiting, and the download concurrency needs to come down.

## What it exports

One PGN per game, concatenated in the order they were found (most recent first, the way the profile lists them). Moves come from the WorldChess API in SAN; the result is inferred from the game-end reason and each player's remaining time.

## Development

Plain JavaScript, Manifest V3, no dependencies and no build step.

```bash
node scripts/validate.mjs   # manifest, referenced files, committed profile id, syntax
bash scripts/package.sh     # builds dist/worldchess-exporter-vX.Y.Z.zip
```

To cut a release: bump the version in `src/manifest.json`, write it down in `CHANGELOG.md`, and push the tag.

```bash
git tag v1.7.0 && git push origin v1.7.0
```

The release workflow builds the zip and attaches it to the release. It can also be started from the **Actions** tab (**Release** -> **Run workflow**), which needs no terminal at all.

If you work on this repository with Claude Code, [`CLAUDE.md`](CLAUDE.md) has the architecture, the design decisions with the reason behind each one, and the repository's rules.

## Notice

A personal tool for exporting **your own** games using your own browser session. Not affiliated with or endorsed by WorldChess. It paces its requests and limits how many run in parallel, but use it sensibly: it is not meant for scraping other people's profiles in bulk — and by design it will not, since it only exports the profile id you configured.

## Licence

MIT. See [LICENSE](LICENSE).
