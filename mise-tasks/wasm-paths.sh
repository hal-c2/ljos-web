# shellcheck shell=bash
# Sourced by the tasks that build a page's wasm, not a task (it is not
# executable). A panic's location names its file by the path it was built
# from: /home/<user>/.cargo/git/checkouts/…, a toolchain's rust-src. On a page
# those say only where the wasm was built, and made the same source weigh
# more on one machine than another (CI's /home/runner against a checkout's
# own). Each is cut to the path below it, as `trim-paths` would (unstable in
# cargo 1.98). Sets `remap` to a --config argument for cargo build: rustflags
# for the wasm32 target, which cargo uses in place of any `build.rustflags`
# (this repository sets none).
wasm_paths_remap() {
  local cargo_home=${CARGO_HOME:-$HOME/.cargo} sysroot dir
  sysroot=$(rustc --print sysroot)
  local prefixes=("$cargo_home/git/checkouts/" "$sysroot/lib/rustlib/src/rust/")
  for dir in "$cargo_home"/registry/src/*/; do
    [ -d "$dir" ] && prefixes+=("$dir")
  done
  # Each is a TOML basic string, so a `\` or `"` in a path (a CARGO_HOME
  # anywhere) is escaped, or the --config would not parse or name another path.
  local flags="" prefix
  for prefix in "${prefixes[@]}"; do
    prefix=${prefix//\\/\\\\}
    prefix=${prefix//\"/\\\"}
    flags+="${flags:+, }\"--remap-path-prefix=$prefix=\""
  done
  # shellcheck disable=SC2034 # the task that sources this passes it to cargo
  remap="target.wasm32-unknown-unknown.rustflags=[$flags]"
}
wasm_paths_remap
