# extendr-ffi 0.9.0, patched for webR

A copy of [extendr-ffi](https://crates.io/crates/extendr-ffi) 0.9.0
(MIT license, © the extendr authors, <https://github.com/extendr/extendr>).
`Cargo.toml` (`[patch.crates-io]`) uses it in place of the crates.io release.

**One change**, in `src/backports.rs`: `R_getVar` and `R_getVarEx` are
declared the way R >= 4.5 defines them:

```c
SEXP R_getVar(SEXP sym, SEXP rho, Rboolean inherits);
SEXP R_getVarEx(SEXP sym, SEXP rho, Rboolean inherits, SEXP ifnotfound);
```

0.9.0 declares both with 2 arguments. A native linker doesn't check C
signatures, but WebAssembly checks every import's type when it loads a module.
So under webR, `basemapper.so` failed to load ("imported function does not
match the expected type", #23). The change copies extendr's own fix,
extendr/extendr@e13bf82 (extendr/extendr#1129).

**Remove this copy and the `[patch.crates-io]` entry** once an extendr
release includes that fix.
