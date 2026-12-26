# Hazlo Mexa website

A static, responsive landing page. Node.js 20 or later is used only to build and preview; there are no dependencies, API keys, trackers, or server-side services.

From this directory:

```sh
npm run build
npm test
npm run dev
```

The preview opens at http://127.0.0.1:4173. It serves only the page's public assets. Stop it with Ctrl+C.

## GitHub Pages

`.github/workflows/website.yml` tests and publishes the site to https://siskomx.github.io/HazloMX/ whenever `website/` changes on `main`. It needs **Settings → Pages → Source: GitHub Actions**, once. Keep links between the site's own files relative, because the site lives under `/HazloMX/`. GitHub Pages ignores `public/_headers`.

## Cloudflare Pages (alternative)

Connect the GitHub repository in Cloudflare Pages and use:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | `website` |
| Build command | `npm run build` |
| Build output directory | `dist` |

No environment variables or runtime Node server are needed. Cloudflare serves the generated static files and applies `public/_headers`.

See [Cloudflare's build configuration documentation](https://developers.cloudflare.com/pages/configuration/build-configuration/).

Edit `public/index.html` (English) and `public/es/index.html` (Spanish) together for copy, and `public/styles.css` for design. `public/app.png` shows the current interface with example data. Say only what the current release does; its limits are in the [guide](../docs/guide.md). This website is covered by the repository's MIT license.
