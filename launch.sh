#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "[MultiAI Hub] First-time setup: installing dependencies..."
  npm install
fi

npm start
