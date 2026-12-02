# webR (R compiled to WebAssembly) has no sockets, so the compiled core
# cannot download anything itself. There, .onLoad() points the core's
# downloads (styles, TileJSON, tiles, PMTiles ranges, glyphs, sprites,
# fonts) at host_fetch(), which uses R's url(). webR's url() fetches
# through the browser, so only servers that allow cross-origin requests
# (CORS) answer; most public tile servers do.

# One HTTP GET for the core: an unnamed list of the status, the URL
# answered, the response headers ("name: value" lines), the body, and why
# it failed. It never throws (the core would print the R error): an HTTP
# error is its status, anything else status 0 and the message.
# Natively this is only called by tests (host_fetch_raw).
host_fetch <- function(url, header_names, header_values) {
  failed <- function(status, why) list(status, url, character(), raw(), why)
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
