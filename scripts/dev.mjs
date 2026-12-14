import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { localDatabase } from './local-db.mjs';
import worker from '../dist/server/index.js';

const db = localDatabase(process.env.TDV_DB_PATH ?? 'tdv-local.sqlite');
const demo = process.env.DEMO_AUTH ?? JSON.stringify({
  key: randomBytes(32).toString('base64url'),
  accounts: { operario: 'Operario-demo', supervisor: 'Supervisor-demo', planeamiento: 'Planeamiento-demo', cliente: 'Cliente-demo' }
});
const { values } = parseArgs({ options: { port: { type: 'string' }, host: { type: 'string' }, strictPort: { type: 'boolean' } } });
const port = Number(values.port ?? process.env.PORT ?? 4173);
const host = values.host ?? '127.0.0.1';
createServer(async (req, res) => {
  try {
    const buffers = [];
    for await (const chunk of req) buffers.push(chunk);
    const body = buffers.length ? Buffer.concat(buffers) : undefined;
    const request = new Request('http://' + (req.headers.host ?? host + ':' + port) + req.url, { method: req.method, headers: req.headers, body });
    const response = await worker.fetch(request, { DB: db, DEMO_AUTH: demo });
    const headers = Object.fromEntries(response.headers.entries());
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error.message);
    res.writeHead(500);
    res.end();
  }
}).listen(port, host, () => console.log('Demo local: http://' + host + ':' + port));
