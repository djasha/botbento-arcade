# Wave 24C: public 3D asset library (`/library`)

Captured in headless Chromium on SwiftShader (CPU only), served from `dist/` through `worker/site.js`, so the
routing and Content-Security-Policy are the ones the Worker sends.

| Proof | Viewport |
|---|---|
| [library-desktop.webp](library-desktop.webp) | 1920 × 1080 |
| [library-mobile.webp](library-mobile.webp) | 390 × 844 |

Measured on this build:

- 1,691 assets; `public/library/catalog.json` is 640 KB (about 205 KB gzipped).
- No console errors or HTTP errors, and no horizontal overflow at 1920, 1280 or 390 pixels wide.
- Filtering and sorting the whole catalog in Node: 0.14 ms median, 0.6 ms at the 95th percentile.
- All 1,691 preview URLs answered with an image when last exported with `--check-thumbs`.

## Refresh the catalog

```sh
node scripts/export-public-library.mjs --check-thumbs
```

It reads the local library (`~/botbento-asset-library`, or `$BOTBENTO_ASSET_LIBRARY`) and prints what it left out.
Left out on purpose: view-only items, offensive author names, adult content, and models ripped from commercial games.
Licences are as tagged by each uploader and do not clear third-party franchises or car brands.
