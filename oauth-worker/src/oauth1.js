/**
 * OAuth 1.0a (RFC 5849) con HMAC-SHA1, sobre WebCrypto: corre igual en Cloudflare Workers y en Node 20+.
 * Sin dependencias.
 */

// Codificación de RFC 5849 §3.6: como encodeURIComponent, pero también ! * ' ( ).
export function percentEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/[!*'()]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function bytesToBase64(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin);
}

// URL base de la firma (§3.4.1.2): esquema y host en minúscula, sin puerto por defecto, sin query.
function baseUri(url) {
  const u = new URL(url);
  const port = (u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443') ? '' : (u.port ? ':' + u.port : '');
  return `${u.protocol}//${u.hostname.toLowerCase()}${port}${u.pathname}`;
}

// Cadena base de la firma (§3.4.1): método, URL base y parámetros (query + oauth_*), ordenados y codificados.
export function signatureBaseString(method, url, oauthParams) {
  const u = new URL(url);
  const pairs = [];
  u.searchParams.forEach((v, k) => pairs.push([percentEncode(k), percentEncode(v)]));
  Object.entries(oauthParams).forEach(([k, v]) => pairs.push([percentEncode(k), percentEncode(v)]));
  pairs.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : (a[0] < b[0] ? -1 : 1)));
  const normalized = pairs.map(([k, v]) => `${k}=${v}`).join('&');
  return [method.toUpperCase(), percentEncode(baseUri(url)), percentEncode(normalized)].join('&');
}

export async function hmacSha1Base64(key, text) {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return bytesToBase64(await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(text)));
}

export function randomNonce(bytes = 16) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Encabezado Authorization firmado.
 * extra: parámetros oauth_* adicionales (oauth_callback, oauth_verifier).
 * now / nonce se pueden fijar para tests.
 */
export async function buildAuthorizationHeader({ method, url, consumerKey, consumerSecret, token = '', tokenSecret = '', extra = {}, timestamp, nonce }) {
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: nonce || randomNonce(),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(timestamp || Math.floor(Date.now() / 1000)),
    oauth_version: '1.0',
    ...extra
  };
  if (token) oauth.oauth_token = token;
  const base = signatureBaseString(method, url, oauth);
  const signature = await hmacSha1Base64(`${percentEncode(consumerSecret)}&${percentEncode(tokenSecret)}`, base);
  const header = Object.entries({ ...oauth, oauth_signature: signature })
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${percentEncode(k)}="${percentEncode(v)}"`)
    .join(', ');
  return `OAuth ${header}`;
}
