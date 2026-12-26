#!/bin/sh
set -eu

cd "$(dirname "$0")"
"${CLEARCELL_CLANG:-clang}" --target=wasm32 -std=c11 -Wall -Wextra -Werror -O2 \
    -ffreestanding -nostdlib -Wl,--no-entry,--strip-all \
    clearcell.c wasm.c -o clearcell.wasm
chmod a-x clearcell.wasm
