#!/bin/sh
set -eu

cd "$(dirname "$0")/../../.."
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/999-event-engine.XXXXXXXX")
trap 'rm -rf -- "$build_dir"' EXIT

./node_modules/.bin/tsc --target es2022 --module commonjs --moduleResolution node \
  --strict --skipLibCheck --types node --outDir "$build_dir" src/game/engine/engine.test.ts
node --test "$build_dir/engine/engine.test.js"
