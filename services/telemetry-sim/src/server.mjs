import http from 'node:http';
import { createRack, tick, injectFault, clearFaults, alarms, FAULT_TYPES } from './state.mjs';

const PORT = Number(process.env.PORT ?? 8080);
const TICK_MS = Number(process.env.TICK_MS ?? 1000);

const rack = createRack();
tick(rack);
setInterval(() => tick(rack), TICK_MS).unref();

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type',
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});
    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });
    if (req.method === 'GET' && url.pathname === '/telemetry') {
      return send(res, 200, { ...rack, alarms: alarms(rack) });
    }
    if (req.method === 'GET' && url.pathname === '/faults') {
      return send(res, 200, { types: FAULT_TYPES, active: rack.faults });
    }
    if (req.method === 'POST' && url.pathname === '/faults') {
      const fault = injectFault(rack, await readJson(req));
      return send(res, 201, fault);
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/faults')) {
      const id = url.pathname.split('/')[2];
      clearFaults(rack, id);
      return send(res, 200, { active: rack.faults });
    }
    return send(res, 404, { error: 'No encontrado' });
  } catch (err) {
    return send(res, 400, { error: err.message });
  }
});

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => console.log(`telemetry-sim escuchando en :${PORT}`));
}
