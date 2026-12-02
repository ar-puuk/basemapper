# webR (R compiled to WebAssembly) has no sockets, so the compiled core
# cannot download anything itself. There, .onLoad() points the core's
# downloads (styles, TileJSON, tiles, PMTiles ranges, glyphs, sprites,
# fonts) at host_fetch(). Under webR that sends a synchronous
# XMLHttpRequest from webR's worker (webr::eval_js()): unlike webR's url(),
# it reports the real HTTP status, the URL after redirects and the
# response headers (cache lifetimes, content type), so an error page is
# never drawn as a tile. The browser makes the request, so only servers
# that allow cross-origin requests (CORS) answer; most public tile servers
# do.

# One HTTP GET for the core: an unnamed list of the status, the URL
# answered, the response headers ("name: value" lines), the body, and why
# it failed. It never throws (the core would print the R error): an HTTP
# error is its status, anything else status 0 and the message.
# Natively this is only called by tests (host_fetch_raw).
host_fetch <- function(url, header_names, header_values) {
  if (in_webr()) return(xhr_fetch(url, header_names, header_values))
  failed <-function(status, why) list(status, url, character(), raw(), why)
  headers <- if (length(header_names)) stats::setNames(as.character(header_values), header_names)
  # url() warns why it could not open ("... HTTP status was '404 Not
  # Found'"), then fails with a generic error.
  why <- NULL
  con <- tryCatch(
    withCallingHandlers(
      url(url, open = "rb", headers = headers),
      warning = function(w) {
        why <<- conditionMessage(w)
        invokeRestart("muffleWarning")
      }
    ),
    error = function(e) c(why, conditionMessage(e))
  )
  if (!inherits(con, "connection")) {
    status <- http_status(con)
    return(failed(if (is.na(status)) 0L else status, paste(con, collapse = ": ")))
  }
  on.exit(close(con))
  chunks <- list()
  read <- tryCatch(
    repeat {
      bytes <- readBin(con, "raw", 1048576L)
      if (!length(bytes)) break
      chunks[[length(chunks) + 1L]] <- bytes
    },
    error = function(e) conditionMessage(e)
  )
  if (is.character(read)) return(failed(0L, read))
  list(200L, url, character(), if (length(chunks)) unlist(chunks, use.names = FALSE) else raw(), "")
}

# The HTTP status in url()'s messages, or NA.
http_status <- function(messages) {
  m <- regmatches(messages, regexec("HTTP status was '([0-9]{3})", messages))
  m <- Filter(function(x) length(x) == 2L, m)
  if (length(m)) as.integer(m[[1L]][2L]) else NA_integer_
}

# Is this R running in webR?
in_webr <- function() {
  grepl("emscripten", R.version$platform, fixed = TRUE) && nzchar(system.file(package = "webr"))
}

# webr::eval_js(), wrapped so tests can stand in for it natively.
eval_js <- function(code) {
  getExportedValue("webr", "eval_js")(code)
}

# host_fetch() under webR: a synchronous XMLHttpRequest (allowed in webR's
# worker). The status, final URL and headers come back as JSON, the body
# as a Uint8Array (a raw vector in R) from a second call. Never throws.
xhr_fetch <- function(url, header_names, header_values) {
  failed <- function(why) list(0L, url, character(), raw(), why)
  request <- sprintf(
    '{"url":%s,"names":%s,"values":%s}',
    jsonlite::toJSON(url, auto_unbox = TRUE),
    jsonlite::toJSON(as.character(header_names)),
    jsonlite::toJSON(as.character(header_values))
  )
  js <- paste0("(() => {
    const req = ", request, ";
    globalThis.__basemapper_body = new Uint8Array(0);
    const x = new XMLHttpRequest();
    try {
      x.open('GET', req.url, false);
      x.responseType = 'arraybuffer';
      req.names.forEach((name, i) => x.setRequestHeader(name, req.values[i]));
      x.send();
    } catch (e) {
      return JSON.stringify({status: 0, url: req.url, headers: '', error: String((e && e.message) || e)});
    }
    if (x.response) globalThis.__basemapper_body = new Uint8Array(x.response);
    return JSON.stringify({status: x.status, url: x.responseURL || req.url, headers: x.getAllResponseHeaders(),
      error: x.status ? '' : 'the browser could not reach the server, or blocked the response (no CORS)'});
  })()")
  meta <- tryCatch(jsonlite::fromJSON(eval_js(js)), error = function(e) conditionMessage(e))
  if (is.character(meta)) return(failed(meta))
  if (!meta$status) return(failed(meta$error))
  body <- tryCatch(eval_js("globalThis.__basemapper_body"), error = function(e) raw())
  headers <- strsplit(meta$headers, "\r\n", fixed = TRUE)[[1L]]
  list(as.integer(meta$status), meta$url, headers[nzchar(headers)], if (is.raw(body)) body else raw(), "")
}
