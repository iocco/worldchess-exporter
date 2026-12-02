# WorldChess PGN Exporter

A Chrome extension that exports every game of a `worldchess.com` profile into a single `.pgn`. Current version: **1.7.0**.

A personal tool: it exports the user's own games from their own browser session. Not affiliated with WorldChess.

## How it works, top to bottom

1. The user opens `https://worldchess.com/profile/<id>/games` signed in and presses the popup's button.
2. `popup.js` injects `content.js` into the active tab (`chrome.scripting`) and sends it `WC_START_EXPORT`.
3. `content.js` runs two phases:
   - **Collection**: automatic scrolling of the list, accumulating game ids.
   - **Download**: for each id, hit the WorldChess API and build the PGN.
4. `content.js` keeps messaging the popup (`chrome.runtime.sendMessage`) and sends the whole PGN when done.
5. `popup.js` triggers the download of a single `.pgn` file.

### Messages between content and popup

Popup to content: `WC_START_EXPORT`, `WC_CANCEL_EXPORT`. Content to popup: `WC_LOG`, `WC_FOUND_GAMES`, `WC_PROGRESS`, `WC_DONE`, `WC_NO_GAMES`, `WC_ERROR`, `WC_CANCELLED`.

The popup is the only interface: there is no service worker holding state. If the popup is closed mid-export its messages are lost, but `content.js` keeps running in the page.

**`content.js` guards against double injection** with `window.__wcExporterInjected`: every button press re-injects the file, and without that guard each press would register another `onMessage` listener — one `WC_START_EXPORT` would then fire several exports in parallel over the same page. So the listeners are registered once and the state (`cancelRequested`) is reset when the start message arrives, not when the file is injected.

## Per-machine configuration

`src/config.js` holds `window.WC_PROFILE_ID`, written by `setup.sh` (which lives at the repository root and is copied into the zip by `scripts/package.sh`, right next to `config.js`, so it can be run straight from an unzipped release). The copy committed here must stay empty, and `scripts/validate.mjs` fails if a value is committed: a profile id in the repository would publish whose profile it is, and would override the id on every machine that pulls.

The configured id is not decoration: `popup.js` disables the button while it is empty, and refuses to export when the open tab's profile id is a different one. That is what keeps somebody else's profile from being exported just because it is the open tab — the one real safeguard behind the README's "not meant for scraping other people's profiles". Do not weaken it into a warning.

## Design decisions and why

Nearly all of them come from a concrete failure. Do not undo one without understanding the case that caused it.

**The list is virtualised: ids accumulate in a `Set`.** The site only keeps the visible cards in the DOM and unmounts the ones that scroll out. The first version replaced the id array on every scroll round, so the counter went up and down (15 -> 16 -> 15) and 15 games out of hundreds got exported. The union of everything seen has to be accumulated, and scrolling must stop when no **new** ids show up, not when the DOM stops growing.

**Scrolling is scoped to the list's container, not the window.** The list has its own scrolling container (`ProfileGamesListItems-...`), so `window.scrollTo` never triggered the next batch. `findGamesListContainer()` locates it and `getScrollableContainers()` picks up the containers with their own scroll inside it. Scoping to the list also avoids dragging in "recommended games" carousels that have nothing to do with the profile. A manual `scroll` event is dispatched as well, in case the site listens for events instead of reading `scrollTop`.

**The data comes from the API, not the HTML.** `https://api.worldchess.com/api/online/gaming/{board_id}/`. The PGN is built by hand from `moves[].san`, numbering each time `is_white_move` is true. Scraping each game's HTML was fragile and the site has bot detection.

**The `board_id` has a fallback.** The id from the `/game/{id}` link is tried against the API first; if that fails, the page's HTML is fetched and the real `board_id` is pulled out of it.

**The result is inferred.** From `game_end_reason` plus each player's `ms_left` (for games won on time), with a numeric mapping as backup. This is the most fragile part: games lost by abandonment may come out wrong. If a case does not fit, look at that game's JSON.

**Downloads run in parallel, with the order preserved.** `DOWNLOAD_CONCURRENCY = 6`. Results are written to `pgns[idx]`, not pushed, so the final file keeps collection order rather than arrival order. A profile with ~1954 games went from 15-20 minutes to 3-5.

**There are three safety limits** in the scroll phase: `maxIterations = 700` (at ~8 new games per round, reaching ~2000 takes about 250 rounds), `requiredStableRounds = 8` rounds in a row without new ids before calling it done, and `SAFETY_CAP = 3000` games. Rounds are 900 ms apart. `SAFETY_CAP` used to be 400 and cut real profiles short: if it is touched again, make it larger.

**Logging is graded.** Card details (opponent, opening, date) only for the first 15 rounds, so a human can eyeball that these are real, distinct games; the summary for the first 30 rounds and every 3 rounds after that. With thousands of games, logging everything made the popup slow.

**It can be cancelled** in either phase (`cancelRequested`), and whatever was collected is reported.

## Invariants

- The final PGN keeps collection order. Do not swap `pgns[idx]` for `push`.
- Ids accumulate, they are never replaced.
- No requests outside `worldchess.com` and `api.worldchess.com`.
- `src/config.js` is committed empty. The profile id is per machine.
- The export is refused for any profile other than the configured one.
- No telemetry, no servers of our own, no external dependencies and no remote code: Manifest V3 forbids it and it is not needed anyway.
- If `DOWNLOAD_CONCURRENCY` goes up, watch for `429` in the log. On a 429, drop to 3-4 before adding retries.

## Layout

```
src/                 the extension, exactly as Chrome loads it
  manifest.json      MV3. Permissions: activeTab, scripting, downloads
                     Hosts: worldchess.com, api.worldchess.com
  popup.html         interface: button, progress bar, log area
  config.js          window.WC_PROFILE_ID, written by setup.sh (empty in git)
  popup.js           orchestrates, shows progress and ETA, starts the download
  content.js         scrolling, id collection, API and PGN assembly
setup.sh             writes the profile id into config.js; ships inside the zip
scripts/
  validate.mjs       manifest, referenced files, committed id, syntax; what CI runs
  package.sh         builds dist/worldchess-exporter-vX.Y.Z.zip (src/ + setup.sh)
  release-notes.mjs  pulls one version's section out of CHANGELOG.md
.github/workflows/
  validate.yml       on every push and PR
  release.yml        on a vX.Y.Z tag, or from the Actions tab: publishes the release
```

No build step and no `node_modules`. Plain JavaScript, loaded as is by the browser.

## Checking a change

```bash
node scripts/validate.mjs   # manifest, referenced files, committed id, syntax, changelog
bash scripts/package.sh     # the zip that gets installed
```

There are no real automated tests and there won't be easily: what matters depends on the DOM and the API of a site that needs a session and has bot detection. So **every change is tested by hand** against a real profile, and the popup log is what to ask the user for. When asking, always ask for: the number it stalls at, how many rounds it got through, and whether `scrollTop` was moving.

## When changing something

1. **Bump the version in `src/manifest.json`** with every delivery. This is an explicit request from the user: each new version gets a new number, so reloads of the extension don't get confusing.
2. Write it down in `CHANGELOG.md` under that number, saying **which failure it fixes**, not just what changed.
3. Run `node scripts/validate.mjs` before calling anything done.
4. If the change touches scrolling, the API or PGN assembly, update the decisions section of this file.

Versions are `MAJOR.MINOR.PATCH`: `PATCH` for fixes, `MINOR` for new behaviour, `MAJOR` if the way it is used changes.

## Conventions

- **Everything around the code in English**: this file, `README.md`, `CHANGELOG.md`, issue and PR templates, script comments and output, workflow names, commit messages.
- **The extension's own interface stays in Spanish** (`popup.html`, the strings in `popup.js`, the log lines in `content.js`). It is the user's tool, in the user's language; translating it would change strings they already know, with nothing gained.
- Code comments explain **why**, not what. If something is the way it is because of a failure, the failure goes in the comment.
- Commits in the imperative and concrete: `fix the id count on the virtualised list`, not `fix bug`.
- `main` protected where possible: changes land through a PR. The changelog is updated in the same PR as the change.
- `README.md` is for whoever arrives at the repository; this file is for whoever modifies it. Do not duplicate one in the other.

## User context

The user's profile has roughly 1954 games, mostly 1-minute bullet. The exported PGN feeds opening preparation and opponent analysis, so missing games and wrong results matter: a game lost in the export is a hole in the analysis. Never put the user's own profile id in anything committed — that is what `setup.sh` and `config.js` are for.

There is a second extension, for Chessable, in `iocco/chessable-chrome-exporter`, and the preparation tool in `iocco/chess-prep-tool` (which consumes the PGNs this one exports). Neither shares any code with this repository.
