# webR's downloads go Rust -> host_fetch() -> Rust. Natively the core
# keeps its own HTTP client, so the bridge is tested here directly.

test_that("host_fetch() hands the core the status, URL and body", {
  f <- withr::local_tempfile(fileext = ".bin")
  writeBin(as.raw(0:255), f)
  u <- paste0("file:///", sub("^/", "", normalizePath(f, winslash = "/")))
  out <- from_json(call_core("wrap__host_fetch_raw", u, character(), character()))
  expect_equal(out$status, 200)
  expect_equal(out$url, u)
  expect_equal(out$bytes, 256)
})

test_that("a failed download is an error, not an empty body", {
  missing <- "file:///no/such/basemapper/file.bin"
  expect_error(call_core("wrap__host_fetch_raw", missing, character(), character()), "cannot open")
})

test_that("natively the core keeps its own HTTP client", {
  expect_false(call_core("wrap__init_host_fetch"))
})

test_that("the core returns its errors to R rather than raising them (#23)", {
  # Raising an R error from Rust aborts R under webR.
  out <- .Call("wrap__around_raw", c(0, 0), c(1, 1), "no-such-unit", PACKAGE = "basemapper")
  expect_type(out, "list")
  expect_true(startsWith(out[[1L]], "[validation] "))
  expect_error(call_core("wrap__around_raw", c(0, 0), c(1, 1), "no-such-unit"), class = "basemapper_validation_error")
})

# Under webR, host_fetch() sends a synchronous XMLHttpRequest through
# webr::eval_js(): a stand-in for it here answers as the browser would.
local_browser <- function(status, headers = "", body = raw(), error = "", env = parent.frame()) {
  sent <- new.env()
  testthat::local_mocked_bindings(
    in_webr = function() TRUE,
    eval_js = function(code) {
      if (identical(code, "globalThis.__basemapper_body")) return(body)
      sent$code <- code
      as.character(jsonlite::toJSON(
        list(status = status, url = "https://tiles.example/final", headers = headers, error = error),
        auto_unbox = TRUE
      ))
    },
    .env = env
  )
  sent
}

test_that("under webR a download is an XMLHttpRequest, with its status, URL, headers and body", {
  sent <- local_browser(200, "cache-control: max-age=60\r\ncontent-type: image/png\r\n", as.raw(1:10))
  out <- from_json(call_core("wrap__host_fetch_raw", "https://tiles.example/0/0/0.png", "Authorization", "Bearer k"))
  expect_equal(out$status, 200)
  expect_equal(out$url, "https://tiles.example/final")
  expect_equal(out$headers, 2)
  expect_equal(out$bytes, 10)
  # The request (as JSON in the script): its URL and headers.
  expect_match(sent$code, '"url":"https://tiles.example/0/0/0.png"', fixed = TRUE)
  expect_match(sent$code, '"names":["Authorization"],"values":["Bearer k"]', fixed = TRUE)
})

test_that("under webR an HTTP error reaches the core as its status, not as a tile", {
  local_browser(403, "content-type: image/png\r\n", as.raw(1:10))
  out <- from_json(call_core("wrap__host_fetch_raw", "https://tiles.example/0/0/0.png", character(), character()))
  # The core (net::host_get) takes any status outside 2xx as a failure.
  expect_equal(out$status, 403)
})

test_that("under webR a request the browser could not make is an error", {
  local_browser(0, error = "NetworkError: Failed to load")
  expect_error(
    call_core("wrap__host_fetch_raw", "https://example.invalid/x", character(), character()),
    "NetworkError"
  )
})
