# Interactive Columns

Live site: https://timetable.reganhay.com

## Deployment

The site is a **Cloudflare Worker** (static assets only) connected to this GitHub repo.

- Everything in `public/` is served as the website (no build step).
- `wrangler.jsonc` tells Cloudflare where the files are.
- Each push to `main` updates the live site.

### Cloudflare settings

| Setting           | Value                    |
| ----------------- | ------------------------ |
| Worker name       | `timetable`              |
| Production branch | `main`                   |
| Build command     | *(empty)*                |
| Deploy command    | `npx wrangler deploy`    |
| Custom domain     | `timetable.reganhay.com` |

## Project files

| Path | What it is |
|---|---|
| `public/index.html` | The subject choice builder (source). Course data is in its `DATA` block; "Pick subjects" logic in `FINDER`. |
| `embed/embed.html` | Compact copy to paste into Google Sites (see `docs/google-sites.md`). |
| `sheet/Choices.csv` | Tab to import into the form's response spreadsheet (see `docs/sheet-setup.md`). |
| `sheet/Pupil Choices.csv` | Tab that joins Choices to the Pull Through Info tab by email (see `docs/sheet-setup.md`). |
| `tools/` | Scripts that rebuild the data, the embed file and the sheet. |
| `tests/` | `node --test 'tests/*.test.js'` |

After changing `public/index.html`, run `node tools/build_embed.js` (first time:
`cd tools && npm install`).
