# Amelia Parental Schedule

A home-screen web app for iPhone. Hosted free on GitHub Pages. No App Store.

## How it's put together

| File | Job |
|---|---|
| `index.html`, `app.js` | The app: Today, Calendar, Days, Events, Rules |
| `data.enc.json` | The schedule, encrypted (AES-256-GCM, key from the family passcode) |
| `sw.js` | Lets the app open offline and pick up updates on the next open |
| `tools/seal.mjs` | Locks and unlocks the schedule data |

The readable schedule (`data/schedule.json`) and the passcode (`.passcode`) are never committed. Only the encrypted file is public.

## Updating the schedule

1. `node tools/seal.mjs decrypt` turns `data.enc.json` back into `data/schedule.json`.
2. Edit `data/schedule.json` and bump `"updated"`.
3. `node tools/seal.mjs encrypt` locks it again.
4. Commit and push `data.enc.json`. Phones pick it up the next time the app opens.

The passcode is read from a `.passcode` file in this folder, or the `AMELIA_PASSCODE` environment variable.

## Installing

iPhone or iPad: open the family link in Safari, tap Share, tap Add to Home Screen, tap Add.

Laptop: open the family link in any browser and bookmark it. Wide screens get every month on one page.

The link carries the passcode, so there is nothing to type.

## Changing the passcode

Put the new one in `.passcode`, then run `node tools/seal.mjs decrypt` with the old one first and `node tools/seal.mjs encrypt --new-salt` with the new one. Everyone needs the new link afterwards.
