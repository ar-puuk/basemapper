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
