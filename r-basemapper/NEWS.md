# basemapper (development version)

## Fixes

- **webR: the package works in the browser** (#23). Under webR (R in the
  browser) it now loads, renders, and reports errors. Before:
  - The webR binary installed but did not load ("imported function does not
    match the expected type"). extendr-ffi 0.9.0 declares R's `R_getVarEx`
    with the wrong arguments, and WebAssembly, unlike native linkers, checks
    them. The package now builds with a copy of extendr-ffi that has
    extendr's fix, until an extendr release includes it.
  - Any error from the Rust core (a bad argument, a failed download) aborted
    R. Errors raised from Rust unwind through code that cannot unwind under
    WebAssembly, so the core now returns its errors and R raises them. The
    errors and their classes are unchanged.
  - Downloads went through webR's `url()`, which hands back the body of an
    HTTP error page as if the request had succeeded: a tile server's
    "403 Access blocked" image was drawn as the map. Downloads are now a
    synchronous `XMLHttpRequest`, with the real status, the URL after
    redirects, and the response headers (so cache lifetimes are kept too).

- **webR and OpenStreetMap:** OSM's standard tiles (`OpenStreetMap.*`)
  work under webR only when the page serves webR from its own origin. webR
  loaded from its CDN runs from a `blob:` URL and sends no `Referer`, and
  OSM answers that with an "Access blocked" image, which no client can tell
  from a tile. Other providers work either way.
  `tools/webr-check/` in the repository checks the webR build in a real
  browser (#25).

# basemapper 0.5.1

## Installation

- **Prebuilt binaries from [R-universe](https://ar-puuk.r-universe.dev/basemapper).**
  The README, the getting-started article and the website now show how to
  install them, before building from GitHub. They need no Rust toolchain or
  Rtools:
  `install.packages("basemapper", repos = c("https://ar-puuk.r-universe.dev", "https://cloud.r-project.org"))`,
  or `pak::repo_add("https://ar-puuk.r-universe.dev"); pak::pak("basemapper")`.

No changes to the package's code.

# basemapper 0.5.0

basemapper now builds on every R-universe platform: Windows on Arm and webR
join Linux, macOS and Windows on x86_64, and `R CMD check` is clean on all of
them.

## New platforms

- **Windows on Arm.** The package installs from source on arm64 Windows, with
  Rtools45 for aarch64 and the `aarch64-pc-windows-gnullvm` Rust target.
  `configure.win` is gone: the R import library it generated is not needed.
- **webR (experimental).** The package builds for WebAssembly
  (`wasm32-unknown-emscripten`). webR has no sockets, so there every download
  (styles, tiles, PMTiles ranges, glyphs, sprites, fonts) goes through R's
  `url()`, which fetches through the browser: only servers that allow
  cross-origin requests (CORS) can be used. It builds, but has not yet been
  tried in a browser (#17).

## Minor improvements and fixes

- `R CMD check` no longer warns about non-ASCII R code (the degree sign in a
  basemap's alt text is written as an escape) or notes stray braces in
  `geom_basemap()`'s documentation.
- An HTTP error fetching a PMTiles range or probing a tile's type reads
  "HTTP 404", as other download errors do (it was "HTTP 404 Not Found").

# basemapper 0.4.0

Each setting now has one meaning everywhere: `zoom` is the detail,
`symbol_scale` the size of lines, labels and icons, and `dpi` the sharpness.

## Breaking changes

- **A basemap's `dpi` is an error in a plot.** The device sets the sharpness
  (`ggsave(dpi = )`, `png(res = )`, 300 dpi for PDF / SVG), and changes nothing else. In 0.3,
  `geom_basemap(dpi = 168)` on a 200 dpi device also set the size of the map's lines and
  labels, and through it the zoom. Use `symbol_scale = d / D` for that now:
  `dpi = 168` saved at 200 dpi is `symbol_scale = 0.84`.
- **Extent, zoom and a size used to be over-determined; now they give the
  symbol scale.** `basemap(s, bounds =, zoom =, width = 6, height = 4, units = "in")` was an error in 0.3; it now derives the
  symbol scale (a *decided* note), as a plot with a chosen zoom does.

## New features

- **`symbol_scale` in `basemap()` and `set_view()`** (and so in
  `geom_basemap()` and `tm_basemap()`): lines, labels and icons as a multiple of the style's designed
  size. At 1, the default, a CSS pixel is 1/96 inch, so a label the style
  sizes at 12 px prints at 9 pt. The rule is now: any three of extent, zoom,
  printed size and symbol scale give the fourth, and the dpi turns the
  printed size into pixels. A size in pixels is a printed size through the
  dpi (`px / dpi` inches).
- **In a plot, give `zoom` or `symbol_scale`.** The plot fixes the extent and
  printed size, so each sets the other: a larger symbol scale means a lower
  zoom (fewer roads and labels), a smaller one more detail. With neither, the
  map is the same at any device dpi.
- **`zoom_for(bounds, width, units = "in", symbol_scale = 1)`**: the zoom at
  which `bounds` drawn `width` wide has that symbol scale, by the same rules
  as `basemap()`, in any CRS. Give it as the zoom to make a page map and its
  thumbnail the same picture.
- **`last_rendering()`** returns the rendering a plot last drew, to read its
  `zoom`, `symbol_scale` and `dpi`. Renderings and views carry
  `symbol_scale`, and in a plot a rendering's `dpi` is the device's and its
  1:N `scale` the printed one.
- **A chosen zoom in a plot is a decided note**, "zoom 13.1 draws lines,
  labels and icons at 0.84x their designed size", no longer an "effective
  dpi" adjustment.

## Unchanged

- **Renders on their own are the same as 0.3's** with `symbol_scale` left out
  (it is 1): every 0.3 view resolves identically, which the contract cases
  check in R, Python and Rust.

# basemapper 0.3.2

SVG output has no seams in PDFs, and every output is now checked against
MapLibre GL JS at the dpis plots use.

- **SVG tiles meet without hairlines.** Each vector tile's paths are
  clipped to the tile, and PDF viewers (Typst, poppler, pdf.js, Acrobat)
  antialias clip edges, so 0.3.1 showed a faint light line at every tile
  boundary. Opaque paths are now clipped a little past their tile, so
  neighbouring tiles overlap by one CSS pixel. A layer whose paths share
  one opacity (most basemap fills and lines, such as UGRC's hillshade) is
  drawn opaque in a group that carries the opacity, so the overlap does not
  darken it. Lines cross tile edges without a notch, and labels and icons
  were never clipped to tiles.
- **Raster layers in SVG are embedded at the output's dpi** (raster,
  hillshade, patterned lines and extrusions), instead of at 96 dpi and
  enlarged by the viewer.
- **tmap draws the basemap without smoothing**, pixel for pixel like
  ggplot2, matplotlib and plotnine.
- **Tests:**
  - Renders at 168, 200 and 300 dpi, at fractional zooms, of the stacked
    UGRC Lite basemap and of OpenFreeMap Liberty, match MapLibre GL JS to
    within 0.02% of pixels.
  - A Web Mercator plot panel shows the rendering's pixels unchanged, with
    a 1-pixel line centred to within 0.1 px, in ggplot2, tmap, matplotlib
    and plotnine.
  - Rasterised as a PDF viewer draws it, the SVG has no seam at tile edges
    and matches the PNG.

# basemapper 0.3.1

Maps are sharp again at any dpi. When an image's size at its dpi was not a
whole number of CSS pixels (720 px at 168 dpi is 411.43), 0.3.0 drew it one
pixel smaller and stretched it to the size asked for, which softened every
road edge and label by about a pixel. The map is now drawn a little larger on
the image's own pixel grid and cropped, so the pixels are never resampled; a
Web Mercator plot panel is the same image, pixel for pixel. Maps warped into
another CRS also sample their source exactly (they were off by up to a tenth
of a pixel), and raster tiles are laid on the same pixel grid as vector
layers at fractional pixel ratios.

# basemapper 0.3.0

basemapper 0.3 replaces the 0.2 API with one model shared by R, Python and
Rust: a **basemap** of **styles**, whose **view** is any three of extent,
zoom, image size and dpi, rendered to a **rendering** or placed in a plot.
Every rule lives in the Rust core. Removed names and arguments are errors
that name their replacement: see
[Migrating to 0.3](https://ar-puuk.github.io/basemapper/migrating-to-0.3.html)
for every change.

## Breaking changes

* `render()` returns a rendering (pixels, bounds, CRS, zoom, dpi, scale,
  notes), converted with `write_png()`, `as_array()`, `as_raster()` or
  `plot()`. `render_png()`, `render_array()`, `render_raster()` and
  `render_basemap_raw()` are removed.
* `basemap(style, ..., bounds, center, zoom, width, height, units, dpi, crs,
  clip, fetch)`: `width` / `height` are the image's size and are named;
  `pixel_ratio` is `dpi` (96 x the ratio). Any three of extent, zoom, size
  and dpi give the fourth; giving all four is an error.
* Styles are values: `style(source, layers =, features =, key =)`, with
  the source helpers `provider()`, `tiles()`, `wms()` and `wmts()`.
  Filters and keys belong to each style of a stack. `basemap_provider()`,
  `tile_style()`, `wms_style()` and `wmts_style()` are removed, as are the
  `labels`, `layers`, `features`, `auth_token` and `api_key` arguments
  (labels are the feature `"labels"`: `features = "-labels"`).
* `crs` is the map's CRS. Numbers in `bounds` are always longitude /
  latitude; projected coordinates come as an `sf` object.
  `get_bounds(lonlat =)` is removed: `get_bounds()` is in the map's CRS,
  `get_center()` in longitude / latitude.
* Plot layers take `zoom` (the MapLibre zoom) in place of `tile_zoom`, and
  `tm_basemap()` no longer takes `width` / `height`.
* The 0.2 download arguments (`tile_timeout_ms`, `max_tiles`,
  `tile_concurrency`, `fail_on_tile_error`) are removed: use
  `fetch = fetch_options()`.
* lifecycle is no longer a dependency.

## New features

* Maps in any CRS: `crs`, or a projected `sf` layer as `bounds`, draws the
  map in that CRS, warped from Web Mercator.
* `clip = layer` draws only inside a layer's polygons; `clip =
  outside(layer)` only outside.
* `around(center, span, units)`: an area of a ground distance.
* A basemap is a ggplot2 layer itself: `ggplot(nc) + basemap(...)`.
  `geom_basemap()` and `tm_basemap()` also take a basemap.
* `print()` shows the view, and where each value came from (given, derived,
  default).
* In R Markdown and Quarto, a basemap or rendering shown by a chunk gets
  alt text describing the map (its styles, centre, zoom, scale and CRS)
  unless the chunk sets `fig.alt`.
* Notes: what basemapper decided, adjusted or could not draw. Adjustments
  are `basemapper_adjustment` messages; problems (failed tiles, missing
  glyphs, unsupported style features, filter names that match nothing) are
  `basemapper_problem` warnings, every time, and errors with
  `fetch_options(on_error = "fail")`. They were logged or dropped in 0.2.
* A style is checked when it is made (unknown names, missing keys, bad
  filters), and a basemap that cannot go in a plot is an error when added.

## Bug fixes

* Plots are aligned in their CRS. 0.2 stretched the Web Mercator image over
  the panel, which misplaced it outside Web Mercator (by tens of pixels on a
  longitude / latitude plot). The basemap is now warped into the plot's CRS
  in ggplot2 and tmap, and tmap no longer forces Web Mercator.
* A box crossing the date line (west > east) renders as one map.
* `alpha` fades the basemap on every graphics device; some (the one knitr
  uses on Windows) ignored it.
* In PDF and SVG exports the basemap is drawn at 300 dpi; in raster exports
  at the device's dpi.
* A view never reaches past the poles, as in MapLibre: when the world is
  smaller than the view the zoom rises until the world fills it, and a
  centre near a pole moves so the view stops at it.
* SVG text reads fonts with skrifa (Google Fonts' fontations) instead of
  the unmaintained ttf-parser; the SVGs written are the same.

# basemapper 0.2.0

## New interface for download settings

* New `fetch_options()` gathers how tiles download: `timeout` (now in
  seconds), `max_tiles`, `concurrency` and `on_error` (`"skip"` or
  `"fail"`). `basemap()`, `render_basemap_raw()`, `geom_basemap()` and
  `tm_basemap()` take it as `fetch = fetch_options(...)`, which shortens
  their argument lists by four.
* `tile_timeout_ms`, `max_tiles`, `tile_concurrency` and
  `fail_on_tile_error` are deprecated: they still work, with a warning
  saying what to write instead.
* Arguments after the first ones must now be named (`basemap(style, 800,
  600, zoom = 12)`); an unknown argument name is an error rather than being
  ignored. `geom_basemap()` and `tm_basemap()` now take `...` right after
  `style`.
* Errors carry classes, the same kinds as Python's exceptions:
  `basemapper_validation_error`, `basemapper_style_error`,
  `basemapper_network_error` and `basemapper_render_error`, each also a
  `basemapper_error` (see `?basemapper-errors`).
* `labels` takes `"all"`, `"none"` or `"only"`, with `TRUE` and `FALSE` as
  shorthand (as before).
* sf and terra are now suggested rather than required: views, bounds in
  EPSG:4326 or EPSG:3857, and `get_bounds(lonlat = TRUE)` work without
  them. Bounds in another CRS or as `sf` objects need sf; `render_raster()`
  needs terra. You are offered to install them when needed. On Linux this
  saves installing GDAL, GEOS and PROJ.

## Performance

* Redrawing a plot (resizing it, `ggsave()`, re-knitting) no longer
  downloads the style, TileJSON, glyphs, sprite or PMTiles directories
  again: they are kept in memory for as long as the server's caching
  headers allow (at most an hour; never for servers on the local machine,
  as for the disk cache). Decoded tiles are kept too, so a redraw makes no
  requests and skips decoding.
* Tiles are decoded on all cores, raster layers and raster basemaps are
  resized in parallel, and the styles of a stacked basemap (`"UGRC.Lite"`)
  download and render concurrently. Connections and TLS sessions are reused
  across renders.
* `plot()` and `geom_basemap()` draw the basemap as a `nativeRaster`: a
  4000 x 3000 px map (e.g. `ggsave(dpi = 300)`) no longer builds an 800 MB
  intermediate array, and the conversion takes milliseconds instead of
  about 8 seconds.

## Bug fixes

* `max_tiles` now limits vector tiles too. It used to be checked against the
  raster tile grid only, so a large vector view (or `render_svg()`, or a
  style's extra raster, hillshade or vector sources) could fetch many more
  tiles than the limit. Raster layers in vector styles drop to coarser tiles
  to fit, as raster basemaps do; vector sources that need more tiles than
  the limit are an error.
* Out-of-range integers are errors instead of wrapping: `tile_zoom = 256`
  used to render at zoom 0, and a negative `max_tiles` or `tile_timeout_ms`
  turned the limit off.
* A failed attribution lookup (a network blip) is retried after a minute,
  rather than leaving every later plot of the session without its credit
  line.
* An invalid `pixel_ratio` or `tile_zoom` is reported as such, not as an
  "invalid bbox".
* PMTiles archives honour `fail_on_tile_error` and `tile_concurrency`.
* A broken sprite index is skipped instead of stopping the render.

## Security

* Access tokens (`auth_token`) are sent only to the origin the style came
  from (and to the tile servers a TileJSON from there names), no longer to
  every server a style mentions, such as a third-party overlay. Styles given
  as JSON or a local file are yours: their servers all get the token, as
  before.
* API keys in URLs (`key=`, `api_key=`, `access_token=`, UGRC's quad word,
  ...) are replaced by `***` in error messages and logs.
* Downloads have size limits, counted after decompression (tiles 32 MB,
  styles 64 MB, GeoJSON 512 MB, glyphs, sprites and fonts 32 MB), and
  gzip-compressed tiles may inflate to at most 64 MB.
* A style downloaded from the web can no longer read local PMTiles files.
* Downloaded fonts are cached in the tile cache's folder
  (`tools::R_user_dir("basemapper", "cache")`), so turning the cache off
  turns the font cache off too.
* The Rust library is built with `cargo build --locked`, from the exact
  dependency versions in `Cargo.lock`.

## Documentation

* The install instructions name no version: `pak::pak("ar-puuk/basemapper/r-basemapper")`
  installs the latest release, and `@dev` the development version.

# basemapper 0.1.1

* The install instructions in the README, the getting-started article and
  the site name the release (`pak::pak("ar-puuk/basemapper/r-basemapper@v0.1.1")`),
  so an install gets a tested version rather than the development branch.
* No change to the package's code.

# basemapper 0.1.0

The first numbered release (2026-11-22).

## One API across R, Python and Rust

The R and Python packages (and the Rust core's `Basemap`) share function
names, argument names and defaults; R's `verb(m, ...)` is `m.verb(...)` in
Python. See `docs/api.md` in the repository.

* Shared arguments: `style`, `width` / `height` (CSS px), `center` + `zoom`
  or `bounds` + `crs`, `pixel_ratio`, `layers`, `auth_token`,
  `tile_timeout_ms`, `max_tiles`, `tile_concurrency`, `fail_on_tile_error`
  (default `FALSE` everywhere), `tile_zoom` (tile detail override) and
  `path` (output file).
* Providers and `list_layers()` are implemented once in the Rust core, so
  both languages return the same styles; `list_layers()` returns a data
  frame of `id` and `type` in drawing order; `list_providers()` is new.

## Rendering

* Vector styles are drawn by an in-house CPU port of MapLibre GL JS's
  renderer, tested pixel by pixel against MapLibre GL JS (168 reference
  views: CARTO Positron, Dark Matter and Voyager and the UGRC basemap at
  zooms 1-22, fractional zoom, pixel ratio 2, OSM raster tiles). No GPU,
  browser or display is needed; the earlier maplibre-rs/wgpu engine is gone.
* Basemaps render at any fractional zoom and pixel ratio (MapLibre's
  devicePixelRatio): the same view and labels, drawn at the output
  resolution.
* Several styles can be stacked bottom to top, e.g. a basemap published as
  separate hillshade, base and label services.
* True vector SVG output: fills and lines as paths, icons embedded, labels
  as editable `<text>` at MapLibre's glyph positions with the style's fonts
  embedded (subset; open fonts from Google Fonts or your `font_dirs`), or as
  traced glyph outlines with `render_svg(text = "paths")`.
* Views crossing the anti-meridian render MapLibre's world copies.
* Tile URLs are requested as MapLibre requests them: all `tiles` templates
  (spread over subdomains), `scheme: "tms"`, and the `{quadkey}`, `{prefix}`,
  `{ratio}` and `{bbox-epsg-3857}` tokens. `wms_style()` uses
  `{bbox-epsg-3857}` and sends `SRS` for WMS 1.1.x.

## New functions

* `basemap()` creates a map view from a centre and zoom or from bounds;
  `set_view()` and `set_bounds()` change it, `get_bounds()`, `get_center()`,
  `get_zoom()` and `get_size()` read it.
* `render_png()`, `render_svg()`, `render_array()` and `render_raster()`
  (a `terra` SpatRaster) render a view.
* `render_basemap_raw(bounds, width, height, style, ...)` renders bounds in
  one call; it accepts stacked styles and `pixel_ratio`.
* `style` accepts tile data as well as styles, building the style for it: a
  tile URL, TileJSON, PMTiles archive (URL or local file, raster or vector,
  read from the archive), ArcGIS MapServer or VectorTileServer, or a local
  style file. Vector data gets a default style drawing every source layer.
* Styles: `basemap_provider()` (named catalogue), `tile_style()` (a style for
  tile data, with overrides), `wms_style()` and `wmts_style()`;
  `list_layers()` inspects a style.
* Named basemaps are a hand-curated catalogue with leaflet-providers names
  (`CartoDB.Positron`, `Esri.WorldImagery`, `OpenStreetMap.HOT`, plus
  OpenFreeMap): 42 basemaps, each with a vector form, a raster form or both.
  A name works as `style` directly. `basemap_provider(name, type, api_key,
  tiles)` picks the form (vector by default; asking for a missing form is an
  error, never a fallback), reads API keys from `CARTO_API_KEY`,
  `MAPTILER_API_KEY` or `STADIA_API_KEY`, and draws your own tiles with a
  basemap's style. Unknown names suggest close ones. `list_providers()`
  returns a data frame of names, forms, key variables and attribution;
  `providers` completes names (`providers$CartoDB.Positron`). CARTO now
  needs a free API key.
* Tiles are cached on disk as long as the server's caching headers allow;
  `tile_cache()` shows, moves, disables or clears the cache (in
  `tools::R_user_dir("basemapper", "cache")` by default). Requests identify
  basemapper in their User-Agent.
* `labels` and `features` draw parts of a style, so basemaps can be
  stacked: `labels = FALSE` drops the labels, `labels = "only"` keeps just
  them on a transparent background, and `features` keeps (`c("water",
  "roads")`) or drops (`"-buildings"`) background, water, landcover, parks,
  buildings, roads, rail, boundaries, places, poi or terrain. They work on
  every renderer and plot layer (for the whole stack) and on
  `basemap_provider()` (for one basemap, e.g. imagery under a vector
  basemap's labels). Features come from tables for the OpenMapTiles,
  Protomaps and Shortbread schemas and keywords for Esri's layer names;
  catalogue raster basemaps switch to their label-free or label-only tiles
  (CARTO, Esri, Stamen). `list_layers()` gains a `feature` column.
* `get_attribution()` returns the attribution text a view or style asks
  maps to show, for a caption: every source's attribution (from the style,
  its TileJSON or PMTiles metadata) as plain text, without duplicates.
* Plot layers (`geom_basemap()`, `tm_basemap()`, `add_basemap()`) draw the
  basemap's credit line in the bottom-right corner: `attribution = TRUE` by
  default, `FALSE` to turn it off, or your own text.
* `layers` takes `*` and `?` wildcards (`"-label_*"`). Names in `layers` or
  `features` that match no layer of any style warn.
* `list_layers()` shows each layer's `source_layer`, and takes `layers`,
  `labels` and `features` to preview what a render draws.
* `render_svg()` takes raster basemaps too: raster tiles are embedded as
  images (vector layers stay paths and text).
* UGRC's vector basemaps of Utah: `"UGRC.Lite"`, `"UGRC.Dark"`,
  `"UGRC.Hybrid"` and `"UGRC.Outdoors"`. Each is published as separate
  services (hillshade, base and labels; Hybrid is Esri's imagery under UGRC's
  overlay), and its name stands for the stack anywhere a style goes;
  `basemap_provider()` returns its styles as a character vector.
* UGRC Discover's raster layers of Utah, with its quad word as the key
  (`api_key`, or the `UGRC_QUAD_WORD` environment variable), all 36 of its
  layers:
  - maps: `"UGRC.Terrain"`, `"UGRC.Topo"`, `"UGRC.LiteRaster"`,
    `"UGRC.HybridRaster"`, `"UGRC.Hillshade"`, and the transparent
    `"UGRC.Overlay"` (roads and names) and `"UGRC.AddressPoints"`, which
    draw without a background to go over another map;
  - imagery: `"UGRC.Imagery"` (the latest statewide imagery, 15 cm from
    Hexagon), `"UGRC.ImageryHexagon15cm"` / `30cm`, `"UGRC.ImageryGoogle"`
    and its archives `"UGRC.ImageryGoogle2011"` to `2018` (some years cover
    only parts of the state), NAIP 2006 to 2024 (`"UGRC.NAIP2024"`, and
    `"UGRC.NAIP2024NRG"` for false colour), `"UGRC.HRO2012"` (Wasatch Front)
    and `"UGRC.DOQ1990s"`; `labels = "only"` gives UGRC's overlay for them.

  A quad word opens the layers UGRC gives it, as an API key's plan does; a
  missing key's error names the variable and where to get one.
* A tile server that refuses every tile (HTTP 401 or 403, a key without
  access), or answers with a web page instead of tiles (as some do for a
  wrong key), is now an error that says to check the key, instead of an
  empty map. The message leaves out the tile URL, which may carry the key.
* The tile cache looks after itself: expired tiles are deleted, and past
  its size limit (250 MB; `tile_cache(max_size =)` or `BASEMAPPER_CACHE_MAX_SIZE` in
  MB) the least recently used tiles go first, in the background.
  `BASEMAPPER_CACHE_DIR` sets its folder for R and Python alike; the
  getting-started guide has a section on it. Tests use a temporary cache.
* `labels`, `features` and `layers` treat a stack of styles as one basemap
  (e.g. UGRC's hillshade, base and labels services): a style they leave
  nothing of is skipped, and it is an error only when they leave nothing of
  the whole stack. Before, `labels = "only"` failed on any stack with a
  style that has no labels.
* A view printed in R Markdown or Quarto (`m` on its own line) shows the map,
  at its CSS pixel size; `plot(m)` draws it on the current device.
* `geom_basemap()` and `tm_basemap()` no longer fail on a stack that includes
  inline style JSON (e.g. `basemap_provider(..., labels = "only")`): the
  attribution cache used the style as a variable name.
* Raster basemaps no longer show a one-pixel white line at tile seams when
  rendered at a fractional pixel ratio (as a figure's dpi gives).
* ArcGIS vector styles whose source names the `VectorTileServer` without a
  trailing slash (Esri's item styles) load their tiles.

## Plot layers

* `geom_basemap()` renders when the plot is drawn, for the panel's size at
  the device's resolution: `ggsave(dpi = 300)` gets a basemap rendered at
  300 dpi (PDF and SVG devices also use 300 dpi). The pixel ratio defaults to
  dpi / 96 so lines and labels keep their physical size; `pixel_ratio =`
  overrides.
* `tm_basemap()` (tmap v4) sizes its basemap from the map panel and device
  resolution, so `tmap_save(dpi = 300)` gets a native basemap too.
* Both accept a vector of styles to stack.
