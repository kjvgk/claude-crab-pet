// Local endpoint Claude Code's hooks and status line talk to. Loopback only, token required.
const http = require('node:http');
const { timingSafeEqual } = require('node:crypto');
const { MARK } = require('./settings');

const MAX_BODY = 50 * 1024 * 1024;

function authorised(req, token) {
  const given = Buffer.from(String(req.headers['x-claude-crab'] || ''));
  const want = Buffer.from(token);
  return given.length === want.length && timingSafeEqual(given, want);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// `statusText(event)` returns the text to print in Claude Code's status line.
function createServer({ state, getToken, statusText }) {
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      if (!res.writableEnded && !res.destroyed) res.writeHead(code, { 'Content-Type': type }).end(body);
    };
    if (req.method !== 'POST' || !authorised(req, getToken())) return send(403, '{}');
    try {
      const event = await readJson(req);
      if (req.url === `${MARK}statusline`) {
        state.statusLine(event);
        return send(200, await statusText(event), 'text/plain; charset=utf-8');
      }
      if (req.url !== `${MARK}hook`) return send(404, '{}');
      if (event.hook_event_name !== 'PermissionRequest') {
        state.handle(event);
        return send(200, '{}');
      }
      const withdraw = state.ask(event, (answer) => send(200, JSON.stringify(answer)));
      res.on('close', withdraw); // answered in Claude instead, or timed out
    } catch (err) {
      console.error('Bad request from Claude Code:', err.message);
      send(400, '{}');
    }
  });
  server.requestTimeout = 0; // permission requests stay open until the user clicks
  return server;
}

// Resolves with the port. Tries the next few when another program has the preferred one.
function listen(server, port, tries = 10) {
  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && tries > 0) listen(server, port + 1, tries - 1).then(resolve, reject);
      else reject(err);
    });
    server.listen(port, '127.0.0.1', () => {
      server.removeAllListeners('error');
      resolve(server.address().port);
    });
  });
}

module.exports = { createServer, listen };
