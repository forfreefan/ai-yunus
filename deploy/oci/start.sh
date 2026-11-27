#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

if [[ ! -f .env ]]; then
  echo "Missing .env. Copy deploy/oci/.env.example to .env and set YOUNES_DOMAIN."
  exit 1
fi

if grep -q 'YOUR_PUBLIC_IPV4' .env; then
  echo "Set YOUNES_DOMAIN to the server's public IPv4 hostname in .env."
  exit 1
fi

docker compose up -d --build
echo "Services started. The first model download may take several minutes."
