#!/usr/bin/env bash
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo "this hides every image and container Docker has, so it runs only in CI" >&2; exit 1; }
sudo systemctl stop docker.socket docker containerd
sudo mount -t tmpfs tmpfs /var/lib/docker
sudo mount -t tmpfs tmpfs /var/lib/containerd
sudo systemctl start containerd docker
