# Checks Relay Configuration

The relay uses [`@app-config`](https://app-config.dev/) to load and validate YAML configuration. Config files live in `apps/relay/`.

## File Layout

| File                                  | Purpose                            | Committed?          |
| ------------------------------------- | ---------------------------------- | ------------------- |
| `.app-config.schema.yml`              | JSON Schema (validation)           | yes                 |
| `.app-config.development.yml`         | Dev environment non-secrets        | yes                 |
| `.app-config.secrets.development.yml` | Dev environment secrets            | **no** (gitignored) |
| `.app-config.secrets.sample.yml`      | Template for secrets file          | yes                 |
| `.app-config.test.yml`                | Test environment non-secrets       | yes                 |
| `.app-config.secrets.test.yml`        | Test environment secrets (fixture) | yes                 |

To set up local dev secrets:

```bash
cp .app-config.secrets.sample.yml .app-config.secrets.development.yml
# then edit with your actual keys
```

The environment is selected via `APP_CONFIG_ENV`, `NODE_ENV`, or `ENV`. The `bun run dev` script sets `NODE_ENV=development`.

## Configuration Reference

### Top-level

| Field                | Type     | Required          | Secret? | Description                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------- | -------- | ----------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `port`               | integer  | yes               | no      | HTTP listen port (1–65535)                                                                                                                                                                                                                                                                                                                                                                                       |
| `apiKey`             | string   | yes               | **yes** | Relay API key. Clients send this as `Authorization: Bearer <apiKey>` to authenticate against the relay. This is **not** a provider key.                                                                                                                                                                                                                                                                          |
| `clientKeys`         | object   | no                | **yes** | Additional named client keys, `{ <client name>: <key> }`. The bearer check accepts any of them as well as `apiKey`, with the same timing-safe comparison, and logs the client name (never the key) that authenticated. Use one per client so keys can be rotated or revoked separately. |
| `publicBaseUrl`      | string   | no                | no      | Public origin of this relay (e.g. `https://relay.example.com`). Used to resolve root-relative plugin logos into absolute URLs in service list responses.                                                                                                                                                                                                                                                         |
| `webhookBaseUrl`     | string   | no                | no      | Origin that external providers should call for webhooks (e.g. a tunnel URL). When set, `/configure` uses this instead of `publicBaseUrl` to build the ingest webhook URL registered with the provider.                                                                                                                                                                                                           |
| `notifyUrlAllowlist` | string[] | yes (in practice) | no      | Needed only by clients that send `notify_url`; an upload without one skips this check. Callback base URLs accepted for `notify_url` (an origin, or origin + path prefix; protocol, host, port and path prefix must match). Unset or empty refuses every `notify_url`: uploads answer 400 `notify_url allowlist is not configured`, and ingest webhooks are not forwarded. List each client SCMS's exact text-integrity `notifyBaseUrl`, e.g. `https://scms.example.com/v1/hooks/text-integrity/notify`. |
| `fileUrlAllowlist` | string[] | no (yes for some plugins) | no | Base URLs accepted for `files[].url` at upload (an origin, or origin + path prefix; protocol, host, port and path prefix must match, as for `notifyUrlAllowlist`). When set, an upload with any file URL outside it answers 400 `files[].url is not in the configured allowlist` before a plugin is called, for every plugin: list each origin your clients store files on (for the SCMS, its storage origin). When unset, any file URL is accepted, so set it in production. A plugin that fetches the file itself can refuse to run without it. |
| `instances`          | object   | yes               | mixed   | Map of **service instances** (at least one required). Keys are **instance ids** used in URLs.                                                                                                                                                                                                                                                                                                                    |

### Service instance (`instances.<instanceId>`)

Each entry configures credentials and routing for one linked provider account (one row per integration you want to call).

| Field                | Type   | Required | Secret? | Description                                                        |
| -------------------- | ------ | -------- | ------- | ------------------------------------------------------------------ |
| `serviceName`        | string | yes      | no      | Plugin name this instance routes to                                |
| `apiKey`             | string | yes      | **yes** | Provider API key                                                   |
| `apiUrl`             | string | yes      | no      | Provider API base URL                                              |
| `signingSecret`      | string | no       | **yes** | Base64-encoded webhook signing secret for HMAC-SHA256 verification. Leave it out for a provider that sends no webhooks: ingest (`404`) and `configure` (`400`) are then refused for the instance. |
| `model`              | string | no       | no      | Provider model selector, passed to the plugin as `credentials.model`. |
| `options`            | object | no       | no      | Plugin-specific settings, passed to the plugin as `credentials.options`. |
| `integrationName`    | string | yes      | no      | Integration name sent to the provider (e.g. `checks-relay`)        |
| `integrationVersion` | string | yes      | no      | Integration version sent to the provider (e.g. `1.0.0`)            |

### Secret vs Non-Secret Split

Non-secret fields go in the environment config file (e.g. `.app-config.development.yml`):

```yaml
port: 4041
publicBaseUrl: http://localhost:4041
webhookBaseUrl: https://relay-dev.example.com

instances:
  default:
    serviceName: external-service
    apiUrl: 'https://app.external-service.com'
    integrationName: 'checks-relay'
    integrationVersion: '1.0.0'
```

Secrets go in the secrets file (e.g. `.app-config.secrets.development.yml`):

```yaml
apiKey: your-relay-api-key

# Optional: one key per named client
clientKeys:
  client-a: a-long-random-key

instances:
  default:
    apiKey: 'your-extrnal-api-key'
    signingSecret: 'base64-encoded-signing-secret'
```

The two files are deep-merged at load time. The schema validates the merged result.

## Multiple provider accounts

Add additional entries under `instances` when one SCMS uses several provider credential sets (e.g. two Turnitin accounts):

```yaml
instances:
  org-alpha:
    serviceName: image-checks
    apiUrl: 'https://app.image-checks'
    integrationName: 'checks-relay'
    integrationVersion: '1.0.0'
  org-beta:
    serviceName: external-service
    apiUrl: 'https://app.external-service.com'
    integrationName: 'checks-relay'
    integrationVersion: '1.0.0'
```

The **instance id** appears in client API paths: `/api/v1/services/:serviceName/instances/:instanceId/...`. Ingest webhooks use the same id: `/api/v1/ingest/:instanceId`.

---

See also [api-reference.md](api-reference.md) (REST and notifies) and [plugin-interface.md](plugin-interface.md) (implementing providers).
