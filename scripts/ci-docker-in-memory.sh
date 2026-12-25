#!/usr/bin/env bash
# Keeps Docker's images and containers in memory for the rest of a CI job, never on your own machine.
# The runner's disk slows image builds, and a container can wait 10 seconds to start while bun install
# writes to it.
set -euo pipefail

[ "${GITHUB_ACTIONS:-}" = true ] || { echo "this hides every image and container Docker has, so it runs only in CI" >&2; exit 1; }
sudo systemctl stop docker.socket docker containerd
sudo mount -t tmpfs tmpfs /var/lib/docker
sudo mount -t tmpfs tmpfs /var/lib/containerd
sudo systemctl start containerd docker
