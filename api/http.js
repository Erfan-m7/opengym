/* Tiny HTTP helpers shared by the route modules. No framework. */

/** An error a route throws to answer with a specific status. `code` is the machine-readable
 *  reason the browser client branches on (only the AI routes use it). */
export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(res, status, obj, extraHeaders) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extraHeaders || {}) });
  res.end(JSON.stringify(obj));
}

export const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** Reads a JSON object body, refusing anything over `limit` bytes with a 413. */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    if (+req.headers['content-length'] > limit) return reject(new HttpError(413, 'body too large'));
    let size = 0, over = false;
    const chunks = [];
    req.on('data', d => {
      if (over) return;
      size += d.length;
      // Stop keeping bytes but let the stream drain: destroying the socket here would cut the
      // connection before the 413 can be written.
      if (size > limit) { over = true; chunks.length = 0; reject(new HttpError(413, 'body too large')); return; }
      chunks.push(d);
    });
    req.on('end', () => {
      if (over) return;
      let body = {};
      try { if (chunks.length) body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return reject(new HttpError(400, 'bad json')); }
      if (isPlainObject(body)) resolve(body); else reject(new HttpError(400, 'body must be a JSON object'));
    });
    req.on('error', reject);
  });
}
