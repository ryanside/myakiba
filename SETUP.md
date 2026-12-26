# Setup

## Prerequisites

You need these tools and services:

- [Bun](https://bun.sh) 1.4.4.
- Docker with Docker Compose.
- An S3 bucket with credentials for item pictures, on AWS S3 or an S3-compatible store such as MinIO. The browser loads pictures straight from the bucket's public URL, so allow public reads on the bucket.

## Local development

1. Clone the repository, install dependencies, and copy the example environment files:

   ```bash
   git clone https://github.com/ryanside/myakiba.git
   cd myakiba
   bun install
   cp apps/server/.env.example apps/server/.env
   cp apps/web/.env.example apps/web/.env
   ```

2. Fill in `apps/server/.env`:

   | Variable                                                                             | Local value                                                                                                                                       |
   | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`                                                                       | `postgresql://postgres:password@localhost:5432/myakiba`                                                                                           |
   | `REDIS_HOST`                                                                         | `localhost`                                                                                                                                       |
   | `REDIS_PORT`                                                                         | `6379`                                                                                                                                            |
   | `REDIS_PASSWORD`                                                                     | Leave empty.                                                                                                                                      |
   | `CORS_ORIGIN`                                                                        | `http://localhost:3001`                                                                                                                           |
   | `BETTER_AUTH_URL`                                                                    | `http://localhost:3000`                                                                                                                           |
   | `BETTER_AUTH_SECRET`                                                                 | At least 32 characters. Run `openssl rand -base64 32` to print one.                                                                               |
   | `TURNSTILE_SECRET_KEY`                                                               | `1x0000000000000000000000000000000AA`, [Cloudflare's always-pass test key](https://developers.cloudflare.com/turnstile/troubleshooting/testing/). |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                           | Required. If you do not need Google sign-in, use any non-empty placeholder.                                                                       |
   | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`                                                | Required. If you do not need email, use any non-empty placeholder.                                                                                |
   | `AWS_BUCKET_NAME`, `AWS_BUCKET_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Your bucket name, region, and credentials.                                                                                                        |
   | `AWS_BUCKET_URL`                                                                     | Optional. Set to the bucket's public base URL, such as a CDN or custom domain, when you do not use the default AWS URL.                           |
   | `S3_ENDPOINT_URL`                                                                    | Optional. Set only for an S3-compatible store other than AWS. If you set it, also set `AWS_BUCKET_URL`.                                           |
   | `CLIENT_IP_HEADER`                                                                   | Optional. Leave empty. A public site behind its own proxy needs it. See [Put the site on the internet](#put-the-site-on-the-internet).            |
   | `POSTHOG_API_KEY`, `BETTER_AUTH_API_KEY`                                             | Optional. Leave empty.                                                                                                                            |

3. Fill in `apps/web/.env`:

   | Variable                  | Local value                                                    |
   | ------------------------- | -------------------------------------------------------------- |
   | `VITE_SERVER_URL`         | `http://localhost:3000`                                        |
   | `VITE_TURNSTILE_SITE_KEY` | `1x00000000000000000000AA`, Cloudflare's always-pass test key. |

4. Start the local stack:

   ```bash
   bun dev
   ```

`bun dev` starts the Postgres and Redis containers, pushes the database schema, and runs the API, the web app, and Drizzle Kit Studio:

- The web app runs at [http://localhost:3001](http://localhost:3001).
- The API runs at [http://localhost:3000](http://localhost:3000).
- Drizzle Kit Studio is available at [https://local.drizzle.studio](https://local.drizzle.studio).

Run `bun stop` to stop the Postgres and Redis containers.

## Production build with Docker Compose

The root `docker-compose.yml` builds and runs Postgres, Redis, the schema push, and the server. The server also serves the web app.

1. From the repository root, copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

2. Fill in `.env` with the values from the two tables in [Local development](#local-development), except for these six lines:

   ```dotenv
   POSTGRES_DB=myakiba
   POSTGRES_USER=postgres
   POSTGRES_PASSWORD=password
   DATABASE_URL=postgresql://postgres:password@postgres:5432/myakiba
   REDIS_HOST=redis
   CORS_ORIGIN=http://localhost:3000
   ```

3. Build and start the stack:

   ```bash
   docker compose up -d --build
   ```

Open the app at [http://localhost:3000](http://localhost:3000). Run `docker compose down` to stop the stack.

## Put the site on the internet

Set `CORS_ORIGIN`, `BETTER_AUTH_URL`, and `VITE_SERVER_URL` in `.env` to the site's public `https` address, such as `https://myakiba.example.com`, and use your own [Turnstile](https://developers.cloudflare.com/turnstile/get-started/) keys. Then run `docker compose up -d --build`, because the web app is built with that address.

Put a reverse proxy in front of the server. Nobody may reach the server around the proxy, or they could send any address they like and avoid the sign-in limits. The compose file publishes port 3000 on `127.0.0.1` only, so a proxy on the same machine is the only way in. If you publish the port in another way, close it to everything but the proxy.

Sign-in limits count each visitor by address, and only the proxy can tell the server that address. `CLIENT_IP_HEADER` names the header the proxy puts it in:

- **Behind Cloudflare.** Leave `CLIENT_IP_HEADER` empty. The server reads `cf-connecting-ip`, which Cloudflare overwrites on every request. Let only Cloudflare reach your machine, such as with a [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/).
- **Behind your own proxy, without Cloudflare.** Set `CLIENT_IP_HEADER=x-real-ip`, and have the proxy overwrite that header as below. Without this, all visitors share one limit, so a few sign-ins lock everyone out for a while, and a visitor who sends their own `cf-connecting-ip` avoids it.

The proxy must overwrite the header on every request. If it passes on what the visitor sent, the visitor can avoid the limits. When a header lists several addresses, as `X-Forwarded-For` can, the server uses the last one.

nginx:

```nginx
server {
  listen 443 ssl;
  server_name myakiba.example.com;
  ssl_certificate /etc/ssl/myakiba.example.com.pem;
  ssl_certificate_key /etc/ssl/myakiba.example.com.key;

  # An Item's page and picture can be 12 MB together.
  client_max_body_size 13m;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

Caddy:

```caddy
myakiba.example.com {
  reverse_proxy 127.0.0.1:3000 {
    header_up X-Real-IP {remote_host}
  }
}
```

## Upgrade

You can go from v0.2.0 or later straight to the current release. Your accounts, Orders, Collection Items and their Items carry over. A v0.1.0 database cannot be upgraded: `db-push` stops before it changes anything, so keep v0.1.0 for it or start with an empty database.

1. Stop the server, so nothing is saved after the backup: `docker compose stop server`. On v0.10.0 or older, stop the worker too: `docker compose stop worker1`
2. Back up the database. This is the only way back to the old release.

   ```bash
   docker compose exec -T postgres pg_dump -U postgres -Fc myakiba > myakiba.dump
   ```

3. Get the new code, and add any variable that is new in `.env.example` to your `.env`.
4. Run `docker compose up -d --build --remove-orphans`, which also removes the old worker. The `db-push` service upgrades the database before the server starts.
5. Read `docker compose logs db-push`. It ends with `Item owner guards installed.` when the upgrade worked. If a step failed, the server does not start and the log says what was wrong and what to do.

## Email verification without Resend

Email and password sign-up requires a verified email, and no mail arrives with a placeholder Resend key. After you sign up, mark your account verified in Postgres:

- **With `bun dev`.** Open [Drizzle Kit Studio](https://local.drizzle.studio). Set `email_verified` to `true` on your row in the `user` table.
- **With Docker Compose.** To mark every account in the local database as verified, run this command from the repository root:

  ```bash
  docker compose exec postgres psql -U postgres -d myakiba -c 'UPDATE "user" SET email_verified = true;'
  ```

## Build the extension for your own site

The store extension connects only to [myakiba.app](https://myakiba.app), and you need the extension to add items. A site at any other address, on your computer or on the internet, needs its own build, and each person who uses the site loads that build in their browser.

1. Run `bun install` in the repository root, then build a copy that connects to your site. `WXT_WEB_ORIGIN` is the address in your browser's address bar, without a path: `http://localhost:3001` with `bun dev`, `http://localhost:3000` with the Docker Compose stack, or your public address, such as `https://myakiba.example.com`. Keep `--mode e2e`, because a build without it allows only production origins.

   - **Chrome.**

     ```bash
     cd apps/extension
     WXT_WEB_ORIGIN=http://localhost:3001 bunx wxt build --mode e2e
     ```

   - **Firefox.**

     ```bash
     cd apps/extension
     WXT_WEB_ORIGIN=http://localhost:3001 bunx wxt build -b firefox --mode e2e
     ```

2. Load the extension in your browser:

   - **Chrome.** Open `chrome://extensions` and turn on **Developer mode**. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3-e2e/`.
   - **Firefox.** Open `about:debugging#/runtime/this-firefox`. Click **Load Temporary Add-on…** and select `manifest.json` in `apps/extension/.output/firefox-mv3-e2e/`. Firefox removes a temporary add-on when it closes.

Build and load it again after you upgrade myakiba.
