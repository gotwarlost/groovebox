#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/.tools/blood/bin:$PATH"
export BLOOD_WASM_LD="$PWD/link.sh"
mkdir -p .tools
export HOME="$PWD/.tools"
# Fetch all locked workspace dependencies before checking a fresh checkout.
(cd browser && blood pkg fetch)
cd core
blood check
blood test
blood build core --dev --opt 3 --target wasm32 --emit cdylib -o ../core.wasm
