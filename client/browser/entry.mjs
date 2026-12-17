// Entry for the one-file browser build of the engine + SDK.
//
// scripts/client/build-engine-browser.mjs bundles this module (and everything
// it imports) into client/browser/dist/meaat-engine.browser.mjs: one ES module
// that runs in a browser with no server and no build step. The client repo
// (MEAAT-CA) copies that file byte-for-byte into its vendor/ folder.
//
// This file adds no accounting logic. It re-exports the in-page engine host
// (client/demo/browserApi.mjs) and the SDK (client/sdk/index.mjs), plus one
// convenience function, openEngine, that wires the two together.
import { createDemoApi } from '../demo/browserApi.mjs';
import { meaat } from '../sdk/index.mjs';

export { createDemoApi, DEMO_CHART } from '../demo/browserApi.mjs';
export { meaat, MeaatError } from '../sdk/index.mjs';
export const BROWSER_ENGINE_FORMAT = 'meaat-browser-engine';
export const BROWSER_ENGINE_VERSION = 1;

// openEngine({ accounts, seed = [], engineVersion }) -> { api, sdk }
//   api: the in-page engine host (createDemoApi) for the given chart
//   sdk: the SDK talking to that host through its in-page fetch
export function openEngine({ accounts, seed = [], engineVersion } = {}) {
  const api = createDemoApi({ chart: accounts, seed, engineVersion: engineVersion || 'browser-engine' });
  const sdk = meaat({ baseUrl: '', fetch: api.makeFetch() });
  return { api, sdk };
}
