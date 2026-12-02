# Changelog

Versions 1.0.0 through 1.6.0 were developed before the project moved into this repository; what is recorded here comes from that history, and the exact number of some of the early ones may not be right. From 1.7.0 onwards each change is written down here as it is made.

## 1.7.0

The profile id is configured per machine, and nothing else gets exported.

- `src/config.js` + `setup.sh` (shipped inside the zip): the id goes in by running `./setup.sh 123456` after unzipping, instead of living in the source. The repository copy stays empty and `scripts/validate.mjs` fails if a value is committed, so nobody's profile id ends up published.
- Until it is configured, the popup's button is disabled and says what to run. Exporting is refused when the open tab belongs to a different profile: previously the only thing stopping somebody else's profile from being exported was that it was not the tab you had open.
- The downloaded file is named after the configured profile, not after the URL that happened to be open.
- Everything around the code is in English now (README, this file, templates, script output, workflow names). The extension's interface stays in Spanish.

## 1.6.0

Adjustments for the real size of a large profile (~1954 games).

- The scroll round limit goes from 250 to 700. At about 8 new games per round, reaching 2000 takes more than 250 rounds, and the old limit cut out just before finishing.
- Downloads move to **6 games in parallel** instead of one at a time with a pause: from 15-20 minutes to 3-5.
- The final PGN keeps collection order by writing to `pgns[idx]` instead of pushing, since downloads no longer arrive in order.
- Lighter log: card details only for the first 15 rounds, and the summary every 3 rounds after the first 30. With thousands of lines the popup got slow.

## 1.5.0

- The safety limit goes from 400 to 3000 games. 400 was a made-up number and it was cutting real profiles short.
- An estimate of the time left during the download, so it does not look stuck.

## 1.4.0

- A log line for every scroll round, with how many new games it brought, the running total, how many are in the DOM at that moment, and the container's `scrollTop`/`scrollHeight`. Without this there was no way to tell "it is stuck" from "it is still going, slowly".
- Shows the text of up to two new cards per round (opponent, opening, date), so a human can eyeball that these are real, distinct games.
- The popup's log area grows to cope with the volume.

## 1.0.0 - 1.3.0

- First version: a popup with one button, window scrolling, and a search for PGN inside each game's HTML.
- The HTML is replaced by the **API** (`api.worldchess.com/api/online/gaming/{board_id}/`): the PGN is built from `moves[].san` and the result is inferred from `game_end_reason` and `ms_left`. A fallback for the `board_id` is added: if the link's id does not work, the real one is pulled from the game page's HTML.
- Scrolling moves from the window to the **list's own container**, which is what triggers the next batch, and is scoped to the profile's list so unrelated carousels are not dragged in.
- **Ids accumulate in a `Set`.** The list is virtualised and the DOM unmounts cards that scroll out of view: counting the DOM each round made the total go up and down (15 -> 16 -> 15) and 15 games out of hundreds got exported.
- A cancel button, which reports what had been collected so far.
