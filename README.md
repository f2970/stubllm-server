# stubllm-server

Canned LLM responses for local prompt tests. The server is deterministic: no model calls, no network, no tokenizer.

## Behavior

- Reads fixtures from a JSON file.
- Matches the last user message, or the `prompt` field for `/v1/completions`.
- First matching fixture wins; an empty `match` object is the fallback.
- `stream: true` returns newline-delimited JSON chunks.
- `GET /health` returns ok plus the fixture count.
- Response ids are fixed as `stub-<fixture-id>` and `created` is `0`.

## Run

```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json
```

## Request

```sh
curl -s localhost:8787/v1/chat/completions \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"hello"}]}'
```

## Fixture file

```json
{"fixtures":[{"id":"hello","match":{"contains":"hello"},"response":{"content":"Hi"},"chunks":["Hi"]}]}
```

Match rules:
- `contains` is lowercased before comparison.
- `regex` uses case-insensitive matching.
- Unknown paths return 404 JSON; malformed JSON returns 400.

## Stream format

Each line is a JSON object. Chunks arrive in fixture order. The final line is `{"done":true}`.

## Caveats

- No token accounting beyond character counts.
- No auth, CORS, or TLS.
- Fixtures are loaded once at startup.

## Tests

```sh
npm test
```

MIT.
