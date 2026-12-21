import http from 'node:http';
import path from 'node:path';
import { urlJoin } from '@dashdot/common';
import type { Config } from '@dashdot/config';
import { createLogger } from '@dashdot/log';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import { lookup as mimeLookup } from 'mime-types';
import type { Unsubscribable } from 'rxjs';
import { Server } from 'socket.io';
import type { DataSource, Metric } from './data-source';
import type { VersionFile } from './version';

const log = createLogger('server');

/** The socket.io events of the metrics */
const EVENTS: Record<Metric, string> = {
  cpu: 'cpu-load',
  ram: 'ram-load',
  storage: 'storage-load',
  network: 'network-load',
  gpu: 'gpu-load',
};

export type WebServer = {
  /** Starts serving the data of `source` to the frontend and the API */
  attach(source: DataSource): void;
};

/**
 * Starts the web server, which serves the frontend right away and the data
 * once a data source is attached.
 */
export const startWebServer = (
  serverConfig: Config['server'],
  version: VersionFile,
): Promise<WebServer> => {
  const app = express();
  const router = express.Router();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: serverConfig.enable_integrations ? { origin: '*' } : {},
    path: `/${urlJoin(serverConfig.routing_path, '/socket')}`,
  });
  let source: DataSource | undefined;
  /** Stays `true` for sources that do not depend on the agent */
  let agentConnected = true;

  if (serverConfig.enable_integrations) {
    app.use(cors());
  }

  app.use(compression());
  app.use(serverConfig.routing_path, router);

  if (process.env.NODE_ENV === 'production') {
    // Serve static files from the React app
    router.use(
      express.static(path.join(import.meta.dirname, '../../view/dist'), {
        maxAge: '1y',
        setHeaders: (res, path) => {
          if (mimeLookup(path) === 'text/html') {
            res.setHeader('Cache-Control', 'public, max-age=0');
          }
        },
      }),
    );
  }

  // Allow integrations
  if (serverConfig.enable_integrations) {
    const unavailable = (res: express.Response) =>
      res.status(503).send({
        error: agentConnected
          ? 'The data is not available yet'
          : 'The Dashdot agent is not connected',
      });

    router.get('/config', (_, res) => {
      const config = agentConnected ? source?.getConfig() : undefined;
      if (!config) return unavailable(res);
      res.send({
        config,
        version: version.version,
        buildhash: version.buildhash,
      });
    });

    router.get('/info', (_, res) => {
      const info = agentConnected ? source?.getStaticInfo() : undefined;
      if (!info) return unavailable(res);
      res.send({ ...info, config: undefined });
    });

    const load = (metric: Metric, wrap = (v: unknown) => v) =>
      router.get(`/load/${metric}`, async (_, res) => {
        if (!source || !agentConnected) return unavailable(res);
        res.send(wrap(await source.metrics[metric].getCurrentValue()));
      });
    load('cpu');
    load('ram', (load) => ({ load }));
    load('storage');
    load('network');
    load('gpu');
  }

  const attach = (dataSource: DataSource) => {
    source = dataSource;
    dataSource.agentConnected?.subscribe((connected) => {
      agentConnected = connected;
      // Tells the frontend to show an error instead of the outdated data,
      // and to drop that data once the agent is back
      io.emit('agent-status', { connected });
    });

    // Send current system status
    io.on('connection', (socket) => {
      if (dataSource.agentConnected) {
        socket.emit('agent-status', { connected: agentConnected });
      }

      const subscriptions: Unsubscribable[] = [
        dataSource.staticInfo.subscribe((staticInfo) => {
          socket.emit('static-info', staticInfo);
        }),
        ...Object.entries(EVENTS).map(([metric, event]) =>
          dataSource.metrics[metric as Metric].subscribe((data) => {
            socket.emit(event, data);
          }),
        ),
      ];

      socket.on('disconnect', () => {
        for (const sub of subscriptions) sub.unsubscribe();
      });
    });
  };

  server.on('error', (e) => log.error('Server error:', e));

  return new Promise((resolve) => {
    server.listen(serverConfig.port, () => resolve({ attach }));
  });
};
