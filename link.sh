#!/bin/sh
set -eu
if [ -n "${ZIG:-}" ]; then exec "$ZIG" wasm-ld "$@"; fi
if command -v wasm-ld >/dev/null; then exec wasm-ld "$@"; fi
local_zig="$(dirname "$0")/node_modules/@ryoppippi/zig-darwin-arm64/zig"
if [ -x "$local_zig" ]; then exec "$local_zig" wasm-ld "$@"; fi
if command -v zig >/dev/null; then exec zig wasm-ld "$@"; fi
echo "Install wasm-ld or Zig, or set ZIG to the Zig executable" >&2
exit 1
