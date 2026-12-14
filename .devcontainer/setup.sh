#!/usr/bin/env bash
# Runs once when the Codespace is created: build tools for the optional C++
# twins, then the Node dependencies. The engine itself starts on attach
# (npm run engine), so every time you open the Codespace the system is
# checked, seeded if empty, and booted on port 4000.
set -euo pipefail
sudo apt-get update -y
sudo apt-get install -y --no-install-recommends cmake build-essential
if [ -f package-lock.json ]; then npm ci; else npm install; fi
echo "MEAAT: setup done. The engine starts when the terminal attaches (npm run engine)."
