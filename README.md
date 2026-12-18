# Wire

A terminal-inspired, **local-first** API client. It runs on your machine, needs no account, sends no telemetry and makes no external requests of its own (fonts are bundled, and a strict Content-Security-Policy keeps page code from phoning home). Collections, environments and history live in your browser's IndexedDB.

## Run it locally

```bash
npm install
npm run build
npm run start:local        # http://localhost:3000, bound to 127.0.0.1
npm run dev:local          # development
```

`start:local` / `dev:local` set `WIRE_LOCAL_MODE=1`. Docker:

```bash
docker build -t wire . && docker run --rm -p 127.0.0.1:3000:3000 wire
```

Always publish the port on `127.0.0.1`: local mode intentionally disables the proxy's SSRF protection.

## Local mode vs. hosted mode

|                                                                | Local mode (`WIRE_LOCAL_MODE=1`) | Default (hosted)           |
| -------------------------------------------------------------- | -------------------------------- | -------------------------- |
| Proxy can reach localhost / private IPs                        | yes                              | no (DNS-pinned SSRF guard) |
| Rate limit                                                     | none                             | 60 req/min per client      |
| Mock server, skip-TLS-verify, Set-Cookie headers, 50 MB bodies | yes                              | no                         |
| Optional local LLM assistant                                   | yes (needs `WIRE_OLLAMA_MODEL`)  | no                         |

Local mode also rejects requests whose `Host` isn't a loopback name (defeats DNS rebinding) or whose `Origin` doesn't match. Every API call needs an `x-wire-client` header, so other websites can't drive your proxy. Extra hostnames: `WIRE_ALLOWED_HOSTS=a.local,b.local`.

## Features

- Methods GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS; params (repeated keys kept), headers, auth (Bearer, Basic, API key)
- Bodies: JSON, text, x-www-form-urlencoded, GraphQL
- Request tabs; history of the last 50 requests that restores the full request
- Environments with `{{var}}` and dynamic `{{$uuid}} {{$timestamp}} {{$isoTimestamp}} {{$randomInt}} {{$randomString}} {{$randomEmail}}`
- Scripts in an isolated Web Worker (no DOM, storage or network; 3 s hard timeout): `env.get/set/unset`, `test()`/`expect()` with many matchers incl. `toMatchSchema`. `env.set()` in a test script chains values (e.g. a token) into later requests
- Collection runner with pass/fail report
- Response viewer: JSON tree, JSONPath filter, search, image preview, download, diff vs. previous response, redirect chain, timing breakdown (DNS/connect/TLS/TTFB/download)
- Follow-redirects toggle with spec-correct handling; credentials stripped on cross-origin hops
- Code generation: cURL, fetch, axios, Python, Go; cURL import
- Import/export: Wire backup (optionally AES-256-GCM encrypted), Postman v2.x collections and environments, OpenAPI 3 / Swagger 2 (JSON or YAML)
- Local mock server (local mode) at `/api/mock/...`; the Mock button turns any response into a rule
- Offline app shell via a service worker (production builds)
- Optional local assistant via Ollama: set `WIRE_OLLAMA_MODEL` (and `OLLAMA_URL` if needed). Off by default.

## Tests

`npm test` covers the SSRF guard, the proxy HTTP client (against a real local server), the script sandbox, importers, codegen and sanitizers.

## Notes

- Saved auth tokens and passwords are stored unencrypted in your browser profile; encrypt backups before sharing.
- Postman `pm.*` scripts and multipart/file bodies are not imported.
