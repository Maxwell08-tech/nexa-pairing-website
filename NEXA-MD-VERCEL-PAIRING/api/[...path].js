// NEXA MD public pairing API proxy for Vercel.
// Set NEXA_BACKEND_URL to the BWM allocation URL, e.g. http://panel.bwmxmd.co.ke:27219
const http = require('node:http');
const https = require('node:https');

module.exports = function handler(req, res) {
  let backend;
  try {
    backend = new URL(process.env.NEXA_BACKEND_URL || '');
    if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) throw new Error('Invalid backend URL');
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ ok: false, error: 'NEXA_BACKEND_URL is not configured correctly.' }));
  }

  const rawPath = Array.isArray(req.query.path) ? req.query.path.join('/') : String(req.query.path || '');
  // This deployment exposes pairing endpoints only. Never proxy admin or arbitrary paths.
  if (!rawPath.startsWith('public/')) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  const pathname = '/api/' + rawPath;
  const target = new URL(backend.origin);
  const transport = target.protocol === 'https:' ? https : http;
  const queryIndex = req.url.indexOf('?');
  const query = queryIndex >= 0 ? req.url.slice(queryIndex + 1).replace(/^path=[^&]*&?/, '') : '';
  const path = pathname + (query ? '?' + query : '');

  const headers = { ...req.headers };
  delete headers.host;
  delete headers.connection;
  delete headers['content-length'];
  // The upstream deliberately receives a same-origin Origin matching its own host.
  // Browser traffic only reaches this function on the Vercel origin.
  headers.origin = backend.origin;
  headers.host = target.host;
  headers['x-forwarded-host'] = target.host;
  headers['x-forwarded-proto'] = target.protocol.slice(0, -1);

  let outgoingBody = null;
  if (!['GET', 'HEAD'].includes(req.method)) {
    if (req.body !== undefined) {
      outgoingBody = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.from(JSON.stringify(req.body)));
    }
  }
  if (outgoingBody) headers['content-length'] = String(outgoingBody.length);

  const upstream = transport.request({
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port || (target.protocol === 'https:' ? 443 : 80),
    method: req.method,
    path,
    headers,
  }, (reply) => {
    res.statusCode = reply.statusCode || 502;
    for (const [key, value] of Object.entries(reply.headers)) {
      if (value === undefined || ['connection', 'transfer-encoding', 'keep-alive'].includes(key.toLowerCase())) continue;
      res.setHeader(key, value);
    }
    reply.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify({ ok: false, error: 'NEXA MD backend is unavailable. Check BWM server and port 27219.' }));
  });
  if (outgoingBody) upstream.end(outgoingBody);
  else if (['GET', 'HEAD'].includes(req.method)) upstream.end();
  else req.pipe(upstream);
};
