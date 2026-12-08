# Local development

## Curvenote Open Core Platform

You need Git, [Bun](https://bun.sh) (the version in the `packageManager` field of the root `package.json`), Node.js 22 or later, and Docker with Compose. Run commands from the repository root unless a step says otherwise.

### 1. Install

```bash
git submodule update --init --recursive
bun run install:workspace
```

Use `install:workspace` rather than a bare `bun install`: it first generates `platform/scms/package.json`, which a fresh clone doesn't have.

### 2. Config files

To create a valid configuration file set, start from the test config and the sample `.env` files (the copies are gitignored):

```bash
cp platform/scms/.app-config.test.yml platform/scms/.app-config.development.yml
cp platform/scms/.app-config.secrets.test.yml platform/scms/.app-config.secrets.development.yml
cp platform/scms/.env.sample platform/scms/.env
cp env.sample .env
```

The root `.env` holds `DATABASE_URL` for the Prisma commands you run from the root.

In `platform/scms/.app-config.development.yml`, add the `emulator` block under `auth.firebase:` (keep the keys already there), and set these two keys under `api:`:

```yaml
auth:
  firebase:
    # Sign in against the local Firebase Auth emulator (see Sign-in below)
    emulator:
      host: localhost:9099
      projectId: demo-curvenote
api:
  # The platform looks up each new user in a separate editor service that isn't in this
  # repository. Pointing at the platform itself makes the lookup return "not found".
  editorApiUrl: http://localhost:3031/v1
  # Lets workers running in Docker call back to the platform on your machine
  tasksCallbackUrl: http://host.docker.internal:3031/v1
```

In `platform/scms/.app-config.secrets.development.yml`, change `api.databaseUrl` to the development database (the test file points at `journals_test`):

```yaml
api:
  databaseUrl: 'postgresql://journals:curvenote@localhost:5432/journals?statement_cache_size=0'
```

The other values copied from the test config are placeholders that are enough to start the app; features that call outside services need real ones. This includes `auth.firebase.clientConfig` and `secretKeyfile`: the config schema requires both, but the emulator doesn't use them, so leave them as `'{}'`. All keys are described in [`.app-config.schema.yml`](.app-config.schema.yml).

### Sign-in

Local sign-in uses the **Firebase Auth emulator** (port **9099**, project `demo-curvenote`), which starts with the rest of the [infrastructure](#3-build-and-start-the-infrastructure). You don't need a Firebase project or a Google account. The `auth.firebase.emulator` block in your development config turns it on.

**Sign in with Google** on `/login` opens the emulator's own account chooser. Add an account there with any email address; no password is needed. Emulator accounts are kept when the containers restart. Open the app at `localhost`, not `127.0.0.1`: Google sign-in redirects through the emulator, and both need the same host name.

To use your own Firebase project instead, remove the `emulator` block, then:

1. Create a Firebase project and add a web app to it. Its config object, written as JSON, is `clientConfig`.
2. In Authentication, enable the Google provider, the email/password provider, or both, and check that `localhost` is an authorized domain.
3. Create a service account private key (a JSON file). Its contents are `secretKeyfile`.

Set both in `platform/scms/.app-config.secrets.development.yml`:

```yaml
auth:
  firebase:
    clientConfig: '<your web app config, as a JSON string>'
    secretKeyfile: '<your service account key, as a JSON string>'
```

For an email/password user that you added in the Firebase console, choose **Don't have a Google account?** on `/login`.

The config schema also has settings for other providers under `auth:` (`google`, `okta`, `orcid`, `github`, and `bluesky`), each needing your own app registration. This guide doesn't cover them.

### 3. Build and start the infrastructure

```bash
bun run build
bun run dx:reset
```

`dx:reset` points your config at local MinIO storage, starts Postgres, MinIO, the task converter, the Firebase Auth emulator, and Mailpit, creates the buckets, then resets and seeds the development database. Postgres listens on port **5432** (databases `journals` and `journals_test`, user `journals`, password `curvenote`), so stop any other Postgres using that port first.

The first run builds the task converter image, which is large and can take several minutes.

The seed is minimal: users, roles, and job queue settings, with no sites or works.

### 4. Run the app

```bash
cd platform/scms
bun run dev
```

The platform listens on **http://localhost:3031**. Sign in at `/login` with **Sign in with Google** (the Google button), as described in [Sign-in](#sign-in). The first sign-in creates your user and walks you through sign-up.

To make yourself a system administrator, run `bun run db:studio` from the root, set `system_role` to `ADMIN` on your row in `User`, then sign out and in again.

---

## Day to day

```bash
bun run dx:up          # if the containers are down
cd platform/scms
bun run dev
```

`bun run dx:reset` wipes and re-seeds the development database. `bun run dx:rebuild` also rebuilds the Postgres image without cache and deletes the Postgres, MinIO, and Firebase emulator volumes.

---

## Object storage

Local development uses **MinIO**. Its console is at http://127.0.0.1:9001 (`curvenote` / `curvenote`) and its S3 API at http://127.0.0.1:9000. `dx:reset` and `dx:rebuild` apply the MinIO settings to your two development config files.

To use Google Cloud Storage instead, you need your own project, buckets, and credentials: set `api.storage` and `api.knownBucketInfoMap` in your config to match, and reset the database so seeded addresses agree. See [`docs/storage/dx-local.md`](docs/storage/dx-local.md) for how the storage settings fit together.

---

## Running checks

```bash
bun run build
bun run typecheck
bun run test          # packages, without the platform's web app
bun run test:scms     # the web app's unit tests
```

---

## Useful commands

| Command                        | Purpose                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `bun run dx:up`                | Start Postgres, MinIO, the task converter, the Firebase Auth emulator, and Mailpit |
| `bun run db:down`              | Stop the containers (keep data)                                                    |
| `bun run db:down:clean`        | Stop the containers and **delete** their data                                      |
| `bun run db:logs`              | Follow the container logs                                                          |
| `bun run db:rebuild`           | Delete data and rebuild the stack without seeding                                  |
| `bun run dx:rebuild:converter` | Rebuild the task converter and recreate it                                         |
| `bun run dev:db:reset`         | Reset and seed the development database                                            |
| `bun run dev:db:migrate`       | Create and apply a Prisma migration                                                |
| `bun run db:studio`            | Open Prisma Studio                                                                 |

`psql` doesn't need installing on the host: run the one in the Postgres container, `scms-postgres`.

```bash
docker exec scms-postgres psql -U journals -d journals -c 'select count(*) from "User";'
docker exec -it scms-postgres psql -U journals -d journals_test   # an interactive prompt on the test database
```

## Local URLs

| What                   | URL                    |
| ---------------------- | ---------------------- |
| Platform               | http://localhost:3031  |
| MinIO S3 API           | http://127.0.0.1:9000  |
| MinIO console          | http://127.0.0.1:9001  |
| Task converter         | http://127.0.0.1:8080/ |
| Firebase Auth emulator | http://localhost:9099  |
| Mailpit (sent emails)  | http://localhost:8025  |

---

## Further reading

| Topic            | Doc                                                                              |
| ---------------- | -------------------------------------------------------------------------------- |
| Storage          | [`docs/storage/dx-local.md`](docs/storage/dx-local.md)                           |
| MinIO            | [`docker/minio/README.md`](docker/minio/README.md)                               |
| Job queue        | [`platform/scms/README.md`](platform/scms/README.md#job-queue-local-development) |
| Task converter   | [`services/task-converter/README.md`](services/task-converter/README.md)         |
| HTTPS with Caddy | [`platform/scms/README.md`](platform/scms/README.md#development-with-https)      |
| Check relay      | [`platform/relay/README.md`](platform/relay/README.md)                           |

---
