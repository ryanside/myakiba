#!/usr/bin/env bash
# Usage: scripts/image-smoke.sh [--redis unreachable | --postgres unreachable] [db-push[=IMAGE]] [server[=IMAGE]]
# Runs each image in order against throwaway Postgres and Redis. Builds it from this checkout unless IMAGE is given.
# --redis or --postgres unreachable points the server at an address that drops packets for that dependency
# and expects /health to answer 503 naming it.
# Env: SMOKE_PREFIX, SMOKE_TIMEOUT, SMOKE_REQUIRED_CLIENT_VARS (names, skips the checker), SMOKE_SERVER_ENV (extra K=V for the server).
set -euo pipefail

prefix=${SMOKE_PREFIX:-image-smoke-$$}
label=image-smoke.run=$prefix-$$-$RANDOM
timeout=${SMOKE_TIMEOUT:-10}
read -ra server_env <<<"${SMOKE_SERVER_ENV:-}"
network=$prefix-net
postgres=$prefix-postgres
redis=$prefix-redis
database_url=postgres://smoke:smoke@$postgres:5432/smoke
redis_password=image-smoke-redis-password
unreachable_host=10.255.255.1
unreachable=
vite_args=(VITE_SERVER_URL=http://vite-server-url.image-smoke.invalid VITE_TURNSTILE_SITE_KEY=vite-turnstile-site-key-image-smoke)

now() { perl -MTime::HiRes=time -e 'printf "%.2f", time'; }
elapsed() { perl -e 'printf "%.2f", $ARGV[1] - $ARGV[0]' "$1" "$(now)"; }
before() { perl -e 'exit !($ARGV[1] - $ARGV[0] < $ARGV[2])' "$1" "$(now)" "$2"; }
left() { perl -e '$l = $ARGV[2] - ($ARGV[1] - $ARGV[0]); printf "%.3f", $l > 2 ? 2 : $l < 0.001 ? 0.001 : $l' "$1" "$(now)" "$2"; }

fail() {
  echo "image smoke: FAIL $1"
  if [ -n "${2:-}" ]; then docker logs --tail 40 "$2" 2>&1 | cut -c1-400; fi
  exit 1
}

cleanup() {
  for id in $(docker ps -aq --filter "label=$label"); do docker rm -fv "$id" >/dev/null 2>&1 || true; done
  for id in $(docker images -q --filter "label=$label"); do docker rmi -f "$id" >/dev/null 2>&1 || true; done
  for id in $(docker network ls -q --filter "label=$label"); do docker network rm "$id" >/dev/null 2>&1 || true; done
}

wait_until() {
  local limit=$1 start
  shift
  start=$(now)
  until "$@" >/dev/null 2>&1; do
    before "$start" "$limit" || return 1
    sleep 0.25
  done
}

exited() { [ "$(docker inspect -f '{{.State.Status}}' "$1")" = exited ]; }

crashed() {
  docker logs "$1" 2>&1 | grep 'Invalid environment variables' >/dev/null &&
    fail "$1 rejected its environment: a variable below is missing or invalid. If it is new, also set it in docker-compose.production.yml and on the production host before you deploy. Then add or fix its placeholder in smoke_server in scripts/image-smoke.sh." "$1"
  fail "$1 exited with code $(docker inspect -f '{{.State.ExitCode}}' "$1")" "$1"
}

answer() {
  local container=$1 path=$2 start=$3 address=$4 want=${5:-200} body=${6:-} reply code content last=none
  while :; do
    before "$start" "$timeout" ||
      fail "$container: $path did not answer within ${timeout}s. Expected $want${body:+ with body $body}, last answer: $last" "$container"
    if reply=$(curl -sS -m "$(left "$start" "$timeout")" -w '\n%{http_code}' "http://$address$path" 2>/dev/null); then
      code=${reply##*$'\n'}
      content=
      [ "$reply" = "$code" ] || content=${reply%$'\n'*}
      last="$code${content:+ $content}"
      if [ "$code" = "$want" ] && { [ -z "$body" ] || [ "$content" = "$body" ]; }; then
        before "$start" "$timeout" || fail "$container: $path answered after $(elapsed "$start")s, over ${timeout}s" "$container"
        break
      fi
    fi
    [ "$(docker inspect -f '{{.State.Running}}' "$container")" = true ] || crashed "$container"
    sleep 0.25
  done
  echo "server: $path answered $want after $(elapsed "$start")s"
}

html_guarded() {
  local container=$1 address=$2 path=$3 must=${4:-} reply
  reply=$(curl -sS -m 5 -o /dev/null -D - -H 'accept: text/html' "http://$address$path" | tr -d '\r' | tr '[:upper:]' '[:lower:]') ||
    fail "$container: $path did not answer" "$container"
  if ! grep -q '^content-type: text/html' <<<"$reply"; then
    [ -z "$must" ] || fail "$container: $path is not the web app, it answered: $(head -1 <<<"$reply")" "$container"
    return 0
  fi
  grep -qx 'x-frame-options: deny' <<<"$reply" && grep -q "^content-security-policy: .*frame-ancestors 'none'" <<<"$reply" ||
    fail "$container: $path serves HTML without X-Frame-Options: DENY and a CSP with frame-ancestors 'none'" "$container"
}

smoke_html() {
  local container=$1 address=$2 path file url folder pages=0
  for path in / /index.html '/index.html?x=1' /index.html/ /dashboard; do
    html_guarded "$container" "$address" "$path" must
  done
  while IFS= read -r file; do
    url=${file#"$work/dist"}
    html_guarded "$container" "$address" "$url"
    case $url in
      */index.html)
        folder=${url%index.html}
        html_guarded "$container" "$address" "$folder"
        [ -z "${folder%/}" ] || html_guarded "$container" "$address" "${folder%/}"
        ;;
    esac
    pages=$((pages + 1))
  done < <(find "$work/dist" -name '*.html')
  [ "$pages" -gt 0 ] || fail "the web bundle in $container has no .html file" "$container"
  echo "server: the web app and the bundle's $pages .html files carry X-Frame-Options and the CSP"
}

cached_as() {
  local container=$1 address=$2 path=$3 code=$4 caching=$5 reply
  reply=$(curl -sS -m 5 -o /dev/null -D - "http://$address$path" | tr -d '\r' | tr '[:upper:]' '[:lower:]') ||
    fail "$container: $path did not answer" "$container"
  grep -q "^http/[0-9.]* $code" <<<"$reply" && grep -qx "cache-control: $caching" <<<"$reply" ||
    fail "$container: $path should answer $code with Cache-Control: $caching. It answered: $reply" "$container"
}

smoke_assets() {
  local container=$1 address=$2 id file holders
  file=$(find "$work/dist/assets" -name '*.js' -print -quit)
  cached_as "$container" "$address" "${file#"$work/dist"}" 200 'public, max-age=31536000, immutable'
  cached_as "$container" "$address" /assets/gone-image-smoke.js 404 no-store
  id=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$container" | sed -n 's/^BUILD_ID=//p')
  [ -n "$id" ] && [ "$id" != dev ] ||
    fail "$container has no build id. Build its image with --build-arg SOURCE_COMMIT=<an id>."
  for file in index.html home.html; do
    grep -qF "<meta name=\"build-id\" content=\"$id\">" "$work/dist/$file" ||
      fail "$file in $container does not name the build $id, so an open tab cannot tell that a new version is out"
  done
  holders=$(grep -rlF "$id" "$work/dist/assets") || [ $? = 1 ] || fail "could not search the bundle of $container"
  [ -z "$holders" ] ||
    fail "these files hold the build id, so each deploy renames them and every file that imports them: ${holders//"$work/dist"/}"
  echo "server: hashed files are cached for good, a missing one is not cached, and none holds the build id"
}

dockerfile() {
  case $1 in
    db-push) echo packages/db/Dockerfile ;;
    server) echo apps/server/Dockerfile ;;
    *) return 1 ;;
  esac
}

build() {
  docker build --load --label "$label" -f "$(dockerfile "$1")" -t "$prefix-$1" --build-arg SOURCE_COMMIT=image-smoke-build-id \
    "${vite_args[@]/#/--build-arg=}" . >"$work/build.log" 2>&1 || {
    tail -n 30 "$work/build.log"
    fail "$1 image did not build from $(dockerfile "$1")"
  }
}

smoke_db_push() {
  local container=$prefix-db-push start code tables
  start=$(now)
  docker run -d --label "$label" --name "$container" --network "$network" -e DATABASE_URL="$database_url" "$1" >/dev/null
  wait_until 120 exited "$container" || fail "db-push still running after 120s" "$container"
  code=$(docker inspect -f '{{.State.ExitCode}}' "$container")
  [ "$code" = 0 ] || fail "db-push exited with code $code" "$container"
  tables=$(docker exec "$postgres" psql -U smoke -d smoke -tAc \
    "select count(*) from information_schema.tables where table_schema = 'public'")
  [ "$tables" -gt 0 ] || fail "db-push exited 0 but created no tables" "$container"
  echo "db-push: exit 0 after $(elapsed "$start")s, $tables tables"
}

smoke_server() {
  local container=$prefix-server start address redis_host=$redis server_database_url=$database_url
  case $unreachable in
    redis) redis_host=$unreachable_host ;;
    postgres) server_database_url=postgres://smoke:smoke@$unreachable_host:5432/smoke ;;
  esac
  start=$(now)
  docker run -d --label "$label" --name "$container" --network "$network" -p 127.0.0.1::3000 \
    -e DATABASE_URL="$server_database_url" -e REDIS_HOST="$redis_host" -e REDIS_PORT=6379 \
    -e REDIS_PASSWORD="$redis_password" \
    -e CORS_ORIGIN=http://localhost:3000 -e BETTER_AUTH_URL=http://localhost:3000 \
    -e BETTER_AUTH_SECRET=image-smoke-secret-0123456789abcdef \
    -e TURNSTILE_SECRET_KEY=image-smoke -e RESEND_API_KEY=re_image_smoke \
    -e RESEND_FROM_EMAIL=smoke@example.invalid \
    -e GOOGLE_CLIENT_ID=image-smoke -e GOOGLE_CLIENT_SECRET=image-smoke \
    -e AWS_BUCKET_REGION=us-east-1 -e AWS_BUCKET_NAME=image-smoke \
    ${server_env[@]+"${server_env[@]/#/--env=}"} "$1" >/dev/null
  echo "server: docker run returned after $(elapsed "$start")s"
  start=$(now)
  address=$(docker port "$container" 3000/tcp | head -1) || true
  if [ -z "$unreachable" ]; then
    answer "$container" /health "$start" "$address"
    answer "$container" /api/auth/ok "$start" "$address"
  else
    answer "$container" /health "$start" "$address" 503 "{\"status\":\"$unreachable unavailable\"}"
  fi
  docker logs "$container" 2>&1 | grep '"environment":"production"' >/dev/null ||
    fail "$container does not log in production mode. Set ENV NODE_ENV=production before bun build --compile." "$container"
  docker cp "$container:/app/dist" "$work/dist" >/dev/null || fail "$container has no web bundle at /app/dist"
  for name in $required; do
    value=$(printf '%s\n' "${vite_args[@]}" | sed -n "s/^$name=//p")
    [ -n "$value" ] ||
      fail "$name is required in packages/env but has no placeholder. Add $name=<placeholder> to vite_args in scripts/image-smoke.sh and to the server build_args in .github/workflows/ci.yml."
    grep -rqF "$value" "$work/dist" ||
      fail "the web bundle in $1 lacks $name=$value. Vite inlines VITE_* at the web build, so pass it as a build arg to the stage that runs that build. A prebuilt image must use the placeholder from vite_args in scripts/image-smoke.sh, as .github/workflows/ci.yml does."
  done
  smoke_html "$container" "$address"
  smoke_assets "$container" "$address"
  [ "$(docker inspect -f '{{.State.Running}}' "$container")" = true ] || crashed "$container"
  echo "server: web bundle has" $required
}

main() {
  cd "$(dirname "$0")/.."
  case ${1:-} in
    --redis | --postgres)
      [ "${2:-}" = unreachable ] || fail "the $1 option takes one value, unreachable."
      unreachable=${1#--}
      shift 2
      ;;
  esac
  case ${1:-} in
    --*) fail "unknown option $1. Use one of --redis unreachable or --postgres unreachable, before the images." ;;
  esac
  [ $# -gt 0 ] || set -- db-push server
  for target in "$@"; do
    dockerfile "${target%%=*}" >/dev/null || fail "unknown image ${target%%=*}. Use db-push or server."
  done
  case $prefix in
    myakiba*) fail "SMOKE_PREFIX=$prefix would name smoke resources like the operator's myakiba-* containers. Choose another prefix." ;;
  esac
  [ -z "$(docker ps -aq --filter "name=^$prefix-")$(docker network ls -q --filter "name=^$prefix-")$(docker images -q --filter "reference=$prefix-*")" ] ||
    fail "containers, networks or images named $prefix-* already exist, and this run did not create them. Set SMOKE_PREFIX to a name no other run uses."
  required=${SMOKE_REQUIRED_CLIENT_VARS:-}
  if [[ " $* " == *" server"* && -z "$required" ]]; then
    command -v bun >/dev/null || fail "the server smoke needs bun on PATH to read the required VITE_* names."
    required=$(bun scripts/check-deploy-config.ts --required-client-vars) ||
      fail "found no required VITE_* variable. Run bun scripts/check-deploy-config.ts for the reason."
  fi

  work=$(mktemp -d)
  trap 'cleanup; rm -rf "$work"' EXIT
  docker network create --label "$label" "$network" >/dev/null
  docker run -d --label "$label" --name "$postgres" --network "$network" \
    -e POSTGRES_USER=smoke -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=smoke postgres:18.6 >/dev/null
  docker run -d --label "$label" --name "$redis" --network "$network" redis:8.8.0 \
    redis-server --requirepass "$redis_password" >/dev/null

  for target in "$@"; do
    name=${target%%=*}
    image=${target#*=}
    if [ "$image" = "$target" ]; then
      build "$name"
      image=$prefix-$name
    fi
    wait_until 60 docker exec "$postgres" pg_isready -h 127.0.0.1 -U smoke || fail "Postgres did not start" "$postgres"
    wait_until 60 docker exec -e REDISCLI_AUTH="$redis_password" "$redis" redis-cli ping || fail "Redis did not start" "$redis"
    "smoke_${name//-/_}" "$image"
  done
  [ -z "$unreachable" ] || set -- "$@" "with $unreachable unreachable"
  echo "image smoke ok: $*"
}

[ "${BASH_SOURCE[0]}" != "$0" ] || main "$@"
