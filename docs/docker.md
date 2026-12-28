# Running Vitta in Docker

One command starts everything: the public site, the user portal, the admin portal, the API, the document reader, the database, Redis, and a proxy in front.

| Part | Built from | Reached at |
|---|---|---|
| `proxy` (Caddy) | ready-made image, `deploy/Caddyfile` | the only part open to the internet |
| `site`, `web`, `admin` | `Frontend/Dockerfile` | http://localhost, http://localhost:8080, http://localhost:8081 |
| `api` | `Backend/api/Dockerfile` | `/api/...` on each address above |
| `migrate` | same image as `api` | runs once at every start, then stops |
| `parser` | `Backend/parser/Dockerfile` | only from `api` |
| `postgres`, `redis` | ready-made images | only from `api` and `migrate` |

## On your computer

You need Docker Desktop (or Docker Engine) and nothing else. On Windows, run these in Git Bash.

```bash
sh deploy/make-env.sh .env.docker      # once: makes the settings file with random passwords
# open .env.docker and set FIRST_ADMIN_EMAIL to your email
docker compose -f docker-compose.prod.yml --env-file .env.docker up -d --build
```

The first build takes several minutes. Then open http://localhost:8081 and sign in with `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_PASSWORD` from `.env.docker`.

To look around with sample companies, on your own computer only:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.docker run --rm migrate node --import tsx src/db/seeds/index.ts
```

**Never do that on a server.** The sample logins all share a password that is printed in the public README. For a server there is `deploy/sample-data.sh`, see [deploy.md](deploy.md#sample-companies-and-test-sign-ins).

## On the server

The server needs Docker and a copy of this repository. It reads its settings from `.env`, so no `--env-file` is needed.

```bash
sh deploy/make-env.sh                  # once: writes .env
# open .env: set FIRST_ADMIN_EMAIL, MAIL_FROM and the addresses
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d --no-build
```

`pull` needs images that were already built and uploaded. To build on the server instead, use `up -d --build`; building needs far more memory than running, so a small server may not manage it.

After the first sign-in, clear `FIRST_ADMIN_PASSWORD` in `.env`. It is only used while there is no Super Admin.

### With a domain name

Point three names at the server, for example `example.com`, `app.example.com` and `admin.example.com`, open ports 80 and 443, and set:

```
SITE_ADDRESS=example.com
WEB_ADDRESS=app.example.com
ADMIN_ADDRESS=admin.example.com
SITE_URL=https://example.com
WEB_APP_URL=https://app.example.com
ADMIN_URL=https://admin.example.com
PLATFORM_BASE_DOMAIN=example.com
```

The proxy gets and renews the HTTPS certificates by itself. The three `_URL` values are compiled into the front ends, so rebuild those images after changing them. Partner addresses such as `partner.example.com` are not set up in the proxy yet.

Without a domain the site runs on plain HTTP, so passwords travel unprotected. That is fine for a first try, not for real books.

## Everyday commands

Add `--env-file .env.docker` after the file name on your own computer.

| To | Run |
|---|---|
| See what is running | `docker compose -f docker-compose.prod.yml ps` |
| Read the API's log | `docker compose -f docker-compose.prod.yml logs -f api` |
| Stop, keeping all data | `docker compose -f docker-compose.prod.yml down` |
| Back up now | `docker compose -f docker-compose.prod.yml exec api node --import tsx src/scripts/backup.ts run` |

`down -v` also deletes the database, uploads and backups. Do not use it on a server.

## Data and backups

Data lives in Docker volumes and survives a restart, an update and `down`: `postgres-data`, `redis-data`, `files` (uploads), `backups`, `caddy-data` (certificates).

An encrypted backup is written every night at 01:30 India time (`docs/backups.md`). It sits on the same disk as the data, so copy the `backups` volume somewhere else, and keep `BACKUP_KEY` in a safe place off the server.

## Good to know

- The app does not send email yet. Invitations and password links are written as files under `mail-outbox` in the `files` volume.
- Nothing secret is inside the images, so they can be public.
