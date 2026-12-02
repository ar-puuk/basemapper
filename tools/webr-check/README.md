# webR check

Checks basemapper's webR build (R compiled to WebAssembly) in a real browser.
It opens webR in Microsoft Edge or Chrome with Playwright, installs basemapper,
and checks that:

- the package loads, and its download bridge reports the status, final URL and
  headers;
- a vector style (OpenFreeMap Liberty), raster imagery (Esri World Imagery)
  and an SVG (OpenFreeMap Positron) render as real maps;
- core errors arrive as classed R conditions (`basemapper_validation_error`,
  `basemapper_error`), failed tiles become a note, and R keeps running;
- every wasm function the package imports from R has the type webR's
  `R.wasm` exports (#23: one mismatch stops the package from loading).

It exits 1 if a check fails, and writes `report.txt`, the rendered maps and a
screenshot to `out/` (or `--out DIR`).

```sh
cd tools/webr-check
npm install
node check.mjs                      # the binary R-universe publishes
node check.mjs --tgz basemapper_0.5.2.tgz   # a local webR build
```

To check a pull request's webR build before merging, download it from the
PR's R-universe workflow run, then point `--tgz` at it:

```sh
gh run download <run id> -n package-wasm-release -D wasm
node check.mjs --tgz wasm/basemapper_*.tgz
```

## Options

| Option | |
|---|---|
| `--tgz FILE` | Install this webR binary (`.tgz`) instead of R-universe's. |
| `--browser NAME` | `msedge` (default), `chrome`, or `chromium` (Playwright's own: `npx playwright install chromium`). |
| `--headed` | Show the browser window. |
| `--webr URL` | webR to load (default `https://webr.r-wasm.org/latest/`). |
| `--self-hosted DIR` | Serve webR from the page's own origin, from `DIR`: a webR release's browser distribution (`gh release download v0.6.1 --repo r-wasm/webr -p 'webr-*.tar.gz'`, then extract it). |
| `--timeout MINUTES` | How long the page may take (default 15). |
| `--out DIR` | Where to write the report, maps and screenshot. |

Set `WEBR_CHECK_VERBOSE=1` to see the page's and webR worker's console and
failed requests as they happen.

## OpenStreetMap under webR

The report also says whether OpenStreetMap's tile servers serve real tiles.
This is reported, not checked. OSM answers a browser request that has no
`Referer` with HTTP 200 and an "Access blocked" image. No client can tell that
image from a tile, except that it isn't cacheable.

webR loaded from another origin, such as its CDN, sends no `Referer`: it
starts its worker from a `blob:` URL, and browsers never send those as a
`Referer`. Scripts can't set the header themselves.

So **on a page that loads webR from its CDN, OSM's standard tiles are
blocked**. Other providers work. Served from the page's own origin
(`--self-hosted`), webR sends the page as `Referer`, and OSM answers.
