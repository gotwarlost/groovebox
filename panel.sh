#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/.tools/blood/bin:$PATH"
export BLOOD_WASM_LD="$PWD/link.sh"
mkdir -p .tools
export HOME="$PWD/.tools"
cd browser
blood check
blood test
blood build browser --dev --opt 2 --target wasm32 --emit cdylib -o ../panel.wasm
cd ..
node prepare-host.mjs
