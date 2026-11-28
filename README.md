# a2a-card-validator

Validate [A2A (Agent2Agent)](https://github.com/a2aproject/A2A) agent cards against the 0.3 and 1.0 layouts. Zero dependencies. Runs in Node 18+, Cloudflare Workers, Deno and Bun.

This is the validator behind [A2A Scout](https://a2ascout.com), a free hosted checker and directory of agents whose cards pass.

## Check a card from the command line

```sh
npx github:metaiio/a2a-card-validator example.com
npx github:metaiio/a2a-card-validator https://example.com/.well-known/agent-card.json
npx github:metaiio/a2a-card-validator ./agent-card.json --json
```

Given a domain, it looks for `/.well-known/agent-card.json` first, then the older `/.well-known/agent.json`.

```
https://example.com/.well-known/agent-card.json
Layout: A2A 1.0   Result: VALID
  warning  skills[0]: no "examples". Examples help callers phrase requests.
```

The exit code is `0` when the card has no errors, `1` when it has errors or cannot be fetched, and `2` for bad usage, so it can gate a CI job.

## Use it as a library

```js
import { validateCard, checkCard } from "a2a-card-validator";

// Validate a card you already have
const { shape, errors, warnings } = validateCard(card);

// Fetch and validate by domain or URL
const result = await checkCard("example.com");
// { ok, cardUrl, valid, shape, errors, warnings, summary }
```

## What it checks

**Errors** (the card is invalid):

- `name`, `description` or `version` missing or empty
- No endpoint: neither `supportedInterfaces` (1.0) nor a top-level `url` (0.3)
- A 1.0 interface without `url`, `protocolBinding` or `protocolVersion`
- A 0.3 card without `protocolVersion`
- An endpoint that is not a valid URL
- `skills` missing, or a skill without `id`, `name`, `description` or `tags`
- Two skills with the same `id`
- `capabilities`, `defaultInputModes` or `defaultOutputModes` present with the wrong type

**Warnings** (valid, but worth fixing):

- `capabilities`, `defaultInputModes` or `defaultOutputModes` not declared
- A skill with no `examples`
- An endpoint that is not HTTPS
- The 0.3 layout, or a 1.0 card that still carries a top-level `url`
- When fetched: served without a JSON content type, without a CORS header, or only at the older `/.well-known/agent.json` path

`checkCard` only fetches public `https://` hosts on the standard port. It refuses localhost, bare IP addresses and private host names.

## A minimal valid card

See [`test/valid-card.json`](test/valid-card.json). A longer walkthrough, with the common errors and their fixes, is at [a2ascout.com/guide/agent-card](https://a2ascout.com/guide/agent-card/).

## Scope

This checks the agent card document: structure, required fields and how it is served. It does not call the agent's endpoint or test protocol behavior. For conformance testing of a running agent, use the official [a2a-tck](https://github.com/a2aproject/a2a-tck).

## Tests

```sh
npm test
```

## License

MIT
