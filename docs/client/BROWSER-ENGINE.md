# Browser engine: `meaat-engine.browser.mjs`

`client/browser/dist/meaat-engine.browser.mjs` is the engine and the SDK in
**one ES module** that runs in a browser with no server and no build step.
The client (MEAAT-CA) copies it into its `vendor/` folder and imports it.

It is packaging only. The source entry, `client/browser/entry.mjs`, re-exports
the in-page engine host (`client/demo/browserApi.mjs`: `createDemoApi`,
`DEMO_CHART`) and the SDK (`client/sdk/index.mjs`: `meaat`, `MeaatError`), plus
`openEngine` to wire the two together and `BROWSER_ENGINE_FORMAT`
(`'meaat-browser-engine'`) / `BROWSER_ENGINE_VERSION` (`1`). The engine's own
modules (`core/ledger.mjs`, `core/cards`, `server/routes/lib/*`) run unchanged;
only `node:crypto` (a byte-identical sha256 stand-in) and `node:fs`/`node:url`
(unused stubs) are swapped, exactly as in the browser demo.

## Rebuild

```bash
npm ci && npm run client:browser-build
```

`scripts/client/build-engine-browser.mjs` runs Vite in library mode (one
unminified file), fails if the output imports any other file or mentions
`node:`, and prepends a header with the engine version, build time and the
sha256 of the body. It prints one line:
`client:browser-build: OK -> client/browser/dist/meaat-engine.browser.mjs (<KB> KB, sha256 <first 12>)`.

## How the client uses it

```js
import { openEngine } from './vendor/meaat-engine.browser.mjs';
const { sdk } = openEngine({ accounts });   // replay the books' entries through sdk, then:
const bundle = await sdk.export({ format: 'bundle' });
```

## The proof

`test/client/browser-engine.test.mjs` replays the client's tuck-shop books
("Maun tuck shop, April 2026": 16 entries and one reversal) through the SDK,
first against the source entry and then against the built file. Both give
head `{ seq: 17, hash: 45080542…a1ea53 }`, identical to the bundle the client
verifies: a full hash re-check, done by the engine's own code in the browser.

## Server-only (not in the browser)

`verify`, `command`, `plan`, `strip`, `events`, `trails.list/get/save`. Calls to
these answer 404 `NOT_IN_DEMO` (as a `MeaatError`).

## The rule

Copy the file **byte-for-byte** into the client's `vendor/`. Never edit it
there; change the engine here and rebuild.
