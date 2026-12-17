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
