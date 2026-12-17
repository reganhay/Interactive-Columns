# Interactive Columns

Live site: https://timetable.reganhay.com

## Deployment

The site is hosted on **Cloudflare Pages** and deploys automatically from GitHub.

- Everything in `public/` is served as the website (no build step).
- Each push to `main` updates the live site.
- Each push to any other branch gets its own preview URL.

### Cloudflare Pages settings

| Setting                | Value      |
| ---------------------- | ---------- |
| Production branch      | `main`     |
| Framework preset       | None       |
| Build command          | *(empty)*  |
| Build output directory | `public`   |
| Custom domain          | `timetable.reganhay.com` |
