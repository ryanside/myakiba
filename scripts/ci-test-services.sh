#!/usr/bin/env bash
# Usage: scripts/ci-test-services.sh <postgres|redis|minio>...
# Starts throwaway services for a CI test job, all at once, and returns when each one answers.
# Postgres skips its disk flushes: the tests create and drop a database per file or per test, each
# drop waits for a checkpoint, and nothing outlives the runner.
set -euo pipefail

minio=cgr.dev/chainguard/minio@sha256:ad134b2dd572ae0d989d6807c3e45516cc75a34883a8021db2ff04be5d1d496a
minio_client=cgr.dev/chainguard/minio-client@sha256:2fc4412391f1ce7372db8dd8bee17b38d76f7bb898bac195915bfe6979aa5784

wait_until() {
  timeout 60 bash -c 'until "$@" >/dev/null 2>&1; do sleep 0.25; done' _ "$@"
}

start_postgres() {
  docker run -d --name postgres -p 5432:5432 \
    -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:18.6 \
    -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=300
  wait_until docker exec postgres pg_isready -h 127.0.0.1 -U test
}

start_redis() {
  docker run -d --name redis -p 6379:6379 redis:8.8.0
  wait_until docker exec redis redis-cli ping
}

start_minio() {
  docker pull -q "$minio_client" &
  local client=$!
  docker run -d --name minio -p 9000:9000 -e MINIO_ROOT_USER=test -e MINIO_ROOT_PASSWORD=test-password \
    "$minio" server /data
  wait_until curl -sf http://localhost:9000/minio/health/live
  wait "$client"
  docker run --rm --network host -e MC_HOST_s3=http://test:test-password@localhost:9000 \
    "$minio_client" mb s3/myakiba-test
}

pids=()
for service in "$@"; do
  declare -F "start_$service" >/dev/null || { echo "unknown service $service" >&2; exit 1; }
  "start_$service" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
