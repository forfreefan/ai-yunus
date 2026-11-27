#!/usr/bin/env bash
set -euo pipefail

if [[ "$EUID" -ne 0 ]]; then
  echo "Run with sudo: sudo bash deploy/oci/setup-ubuntu.sh"
  exit 1
fi

if [[ "$(uname -m)" != "aarch64" && "$(uname -m)" != "arm64" ]]; then
  echo "This setup expects an Oracle Always Free ARM instance (aarch64)."
  exit 1
fi

cd "$(dirname "$0")/../.."

if [[ ! -f docker-compose.yml ]]; then
  echo "Run this script from the Younes project files; docker-compose.yml is missing."
  exit 1
fi

if [[ ! -f .env ]]; then
  read -r -p "Public server hostname (<IPv4>.sslip.io): " domain
  if [[ ! "$domain" =~ ^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.sslip\.io$ ]]; then
    echo "Enter the server's public IPv4 followed by .sslip.io."
    exit 1
  fi
  printf 'YOUNES_DOMAIN=%s\nYOUNES_MODEL=qwen2.5:3b\n' "$domain" > .env
fi

apt-get update
apt-get install -y docker.io docker-compose-v2 ufw
systemctl enable --now docker
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

docker compose up -d --build
echo "Younes is starting. The first model download can take several minutes."
