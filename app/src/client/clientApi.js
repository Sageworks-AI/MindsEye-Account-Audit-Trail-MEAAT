// Small fetch wrapper for the user door. Same-origin /api only.
export class ClientApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

async function call(method, path, body) {
  const res = await fetch(path, body === undefined ? { method } : {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ClientApiError(res.status, data.code || 'HTTP_ERROR', data.error || `HTTP ${res.status}`);
  return data;
}

const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')).toString();

export const clientApi = {
  accounts: () => call('GET', '/api/accounts'),
  postEntry: (draft) => call('POST', '/api/entries', draft),
  cards: (params) => call('GET', `/api/cards?${q(params)}`),
  trace: (params) => call('GET', `/api/trace?${q(params)}`),
  exportJson: (params) => call('GET', `/api/export?${q({ format: 'json', ...params })}`),
  exportBundle: (params = {}) => call('GET', `/api/export?${q({ format: 'bundle', ...params })}`),
  importCsv: (body) => call('POST', '/api/import/csv', body),
};
