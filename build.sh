#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/.tools/blood/bin:$PATH"
export BLOOD_WASM_LD="$PWD/link.sh"
mkdir -p .tools
export HOME="$PWD/.tools"
cd core
blood check
blood test
blood build core --dev --opt 3 --target wasm32 --emit cdylib -o ../core.wasm
