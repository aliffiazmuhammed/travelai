// Opt-in only from the isolated MongoDB journey. Each browser origin has its
// own device storage and a fixed synthetic identity. Never mount in production.
import express from 'express';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import type { Types } from 'mongoose';

export async function previewChat(api: express.Express, id: string,
  identities: Record<string, Types.ObjectId>, sign: (id: string) => string) {
  const servers: Server[] = [];
  const dist = resolve('../frontend/dist');
  let finish!: () => void;
  const done = new Promise<void>(resolveDone => { finish = resolveDone; });
  const timer = setTimeout(finish, 600000);
  try {
    for (const [name, oid] of Object.entries(identities)) {
      const port = 5071 + servers.length;
      const origin = 'http://127.0.0.1:' + port;
      const app = express();
      const token = sign(String(oid));
      app.use((req, res, next) => {
        if (req.headers.host !== '127.0.0.1:' + port ||
            (req.headers.origin && req.headers.origin !== origin)) {
          res.sendStatus(403);
          return;
        }
        req.headers.authorization = 'Bearer ' + token;
        next();
      });
      app.post('/__finish', (_req, res) => { res.sendStatus(204); finish(); });
      app.get('/api/auth/me', (_req, res) => {
        res.json({ success: true, user: { _id: String(oid), name, ...(process.env.PREVIEW_STYLE === '1' && { handle: 'trail_' + name }), email: name + '@example.test' } });
      });
      app.get('/api/health', (_req, res) => { res.json({ collab: { sse: true } }); });
      app.use(api);
      app.use('/api', (_req, res) => { res.sendStatus(404); });
      app.use(express.static(dist));
      app.use((_req, res) => { res.sendFile(resolve(dist, 'index.html')); });
      const server = app.listen(port, '127.0.0.1');
      servers.push(server);
      await once(server, 'listening');
      console.log(name, origin + '/fellowships/' + id + '/chat');
    }
    await done;
  } finally {
    clearTimeout(timer);
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  }
}
