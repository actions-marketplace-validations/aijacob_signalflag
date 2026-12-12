/**
 * Helpers for turning a captured request into a flat parameter map.
 * Tracking endpoints send data in the query string, in url-encoded or
 * multipart bodies, as JSON, or as several url-encoded lines (GA4 batches).
 */

/**
 * @param {string} url
 * @returns {URL|null}
 */
export function safeUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * @param {URLSearchParams} sp
 * @returns {Record<string, string>}
 */
export function searchParamsToObject(sp) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of sp) {
    if (!(k in out)) out[k] = v;
  }
  return out;
}

/**
 * Parse a multipart/form-data body without knowing the boundary up front.
 * @param {string} body
 * @returns {Record<string, string>|null}
 */
export function parseMultipart(body) {
  if (!/Content-Disposition:\s*form-data/i.test(body)) return null;
  /** @type {Record<string, string>} */
  const out = {};
  const re = /Content-Disposition:\s*form-data;\s*name="([^"]+)"[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n--/gi;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (!(m[1] in out)) out[m[1]] = m[2];
  }
  return out;
}

/**
 * @param {string|null|undefined} body
 * @returns {any}
 */
export function parseJson(body) {
  if (!body) return null;
  const t = body.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/**
 * Parse a body that is url-encoded or multipart into a flat object.
 * @param {string|null|undefined} body
 * @returns {Record<string, string>}
 */
export function parseFormBody(body) {
  if (!body) return {};
  const multipart = parseMultipart(body);
  if (multipart) return multipart;
  if (parseJson(body)) return {};
  if (!body.includes('=')) return {};
  return searchParamsToObject(new URLSearchParams(body.split(/\r?\n/)[0]));
}

/**
 * Query string merged with a url-encoded or multipart body. Body wins.
 * @param {string} url
 * @param {string|null|undefined} postData
 * @returns {Record<string, string>}
 */
export function allParams(url, postData) {
  const u = safeUrl(url);
  const q = u ? searchParamsToObject(u.searchParams) : {};
  return { ...q, ...parseFormBody(postData) };
}

/**
 * GA4 and similar batch endpoints put one event per line in the body.
 * @param {string|null|undefined} body
 * @returns {Record<string, string>[]}
 */
export function parseBodyLines(body) {
  if (!body || parseJson(body) || parseMultipart(body)) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('='))
    .map((line) => searchParamsToObject(new URLSearchParams(line)));
}

/**
 * Pick keys that start with a prefix, stripping it.
 * @param {Record<string, string>} params
 * @param {RegExp} pattern a regex with one capture group for the name
 * @returns {Record<string, string>}
 */
export function pickParams(params, pattern) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    const m = pattern.exec(k);
    if (m) out[m[1]] = v;
  }
  return out;
}

/**
 * True when host equals domain or is a subdomain of it.
 * @param {string} host
 * @param {string} domain
 */
export function hostIs(host, domain) {
  return host === domain || host.endsWith('.' + domain);
}
