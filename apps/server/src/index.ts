// Needs to be the first import, so that all output is colored
import './colors';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { urlJoin } from '@dashdot/common';
import { RUNTIME, setupHostCommands } from '@dashdot/host';
import { banner, c, createLogger, section } from '@dashdot/log';
import compression from 'compression';
import cors from 'cors';
import cronParser from 'cronstrue';
import express from 'express';
import { lookup as mimeLookup } from 'mime-types';
import cron from 'node-cron';
import type { Unsubscribable } from 'rxjs';
import { Server } from 'socket.io';
import { CONFIG, logConfigLoad } from './config';
import getNetworkInfo from './data/network';
import { logStorageReport } from './data/storage/report';
import { getDynamicServerInfo } from './dynamic-info';
import {
  setupHostSpecific,
  setupNetworking,
  tearDownHostSpecific,
} from './setup';
import {
  getStaticServerInfo,
  getStaticServerInfoObs,
  loadInfo,
  loadStaticServerInfo,
  logHardwareSummary,
} from './static-info';

const log = createLogger('server');

const getVersionFile = (): { version?: string; buildhash?: string } => {
  try {
    return JSON.parse(
      readFileSync(path.join(__dirname, '../../../version.json'), 'utf-8'),
    );
  } catch (_e) {
    // Missing on from-source builds
    return {};
  }
};
const versionFile = getVersionFile();

banner([
  c.dim(
    [
      versionFile.version
        ? `v${versionFile.version}${versionFile.buildhash ? ` (${versionFile.buildhash.slice(0, 7)})` : ''}`
        : 'development build',
      `node ${process.version}`,
      `${process.platform} ${process.arch}`,
      RUNTIME.running_in_docker ? 'docker' : 'native',
    ].join(' · '),
  ),
]);

section('Config');
logConfigLoad();

const app = express();
const router = express.Router();
const server = http.createServer(app);
const io = new Server(server, {
  cors: CONFIG.server.enable_integrations
    ? {
        origin: '*',
      }
    : {},
  path: `/${urlJoin(CONFIG.server.routing_path, '/socket')}`,
});

if (CONFIG.server.enable_integrations) {
  app.use(cors());
}

app.use(compression());
app.use(CONFIG.server.routing_path, router);

if (process.env.NODE_ENV === 'production') {
  // Serve static files from the React app
  router.use(
    express.static(path.join(__dirname, '../../view/dist'), {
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
if (CONFIG.server.enable_integrations) {
  router.get('/config', (_, res) => {
    res.send({
      config: CONFIG,
      version: versionFile.version,
      buildhash: versionFile.buildhash,
    });
  });

  router.get('/info', (_, res) => {
    res.send({ ...getStaticServerInfo(), config: undefined });
  });
}

// Launch the server
server.listen(CONFIG.server.port, async () => {
  section('Setup');
  await setupHostSpecific();
  await setupHostCommands();
  if (CONFIG.general.widgets.network) await setupNetworking();

  section('Hardware');
  await loadStaticServerInfo();
  logHardwareSummary();

  if (CONFIG.general.widgets.storage) {
    section('Storage');
    try {
      await logStorageReport(getStaticServerInfo().storage);
    } catch (e) {
      createLogger('storage').warn('Could not list the mounts:', e);
    }
  }

  const obs = getDynamicServerInfo();

  // Allow integrations
  if (CONFIG.server.enable_integrations) {
    router.get('/load/cpu', async (_, res) => {
      res.send(await obs.cpu.getCurrentValue());
    });
    router.get('/load/ram', async (_, res) => {
      res.send({ load: await obs.ram.getCurrentValue() });
    });
    router.get('/load/storage', async (_, res) => {
      res.send(await obs.storage.getCurrentValue());
    });
    router.get('/load/network', async (_, res) => {
      res.send(await obs.network.getCurrentValue());
    });
    router.get('/load/gpu', async (_, res) => {
      res.send(await obs.gpu.getCurrentValue());
    });
  }

  // Send current system status
  io.on('connection', (socket) => {
    const subscriptions: Unsubscribable[] = [];

    subscriptions.push(
      getStaticServerInfoObs().subscribe((staticInfo) => {
        socket.emit('static-info', staticInfo);
      }),
    );

    subscriptions.push(
      obs.cpu.subscribe((cpu) => {
        socket.emit('cpu-load', cpu);
      }),
    );

    subscriptions.push(
      obs.ram.subscribe((ram) => {
        socket.emit('ram-load', ram);
      }),
    );

    subscriptions.push(
      obs.storage.subscribe(async (storage) => {
        socket.emit('storage-load', storage);
      }),
    );

    subscriptions.push(
      obs.network.subscribe(async (network) => {
        socket.emit('network-load', network);
      }),
    );

    subscriptions.push(
      obs.gpu.subscribe(async (gpu) => {
        socket.emit('gpu-load', gpu);
      }),
    );
    socket.on('disconnect', () => {
      subscriptions.forEach((sub) => {
        sub.unsubscribe();
      });
    });
  });

  section('Server');
  if (CONFIG.server.enable_integrations) {
    log.info('Integrations (API and CORS) are enabled');
  }

  if (CONFIG.general.widgets.network) {
    const netLog = createLogger('network');
    const cronExpr = CONFIG.network.speed_test.interval_cron;
    if (cronExpr) {
      if (cron.validate(cronExpr)) {
        netLog.info(
          `Speed test schedule: ${c.value(cronExpr)} ${c.dim(`(${cronParser.toString(cronExpr)})`)}`,
        );
      } else {
        netLog.warn(
          `Invalid cron expression in network.speed_test.interval_cron: ${cronExpr}`,
        );
      }
    } else {
      netLog.info(
        `Speed test schedule: every ${c.value(`${CONFIG.network.speed_test.interval} minutes`)}`,
      );
    }

    try {
      netLog.info('Running speed test (this may take a few minutes)...');
      await loadInfo('network', () => getNetworkInfo.speedTest(true), true);
    } catch (e) {
      netLog.warn('Speed test failed:', e);
    }

    obs.speedTest.subscribe({
      error: (e) => netLog.warn('Speed test failed:', e),
    });
  }
});

server.on('error', (e) => log.error('Server error:', e));

process.on('uncaughtException', (e) => {
  log.error('Uncaught exception:', e);
  tearDownHostSpecific();
  process.exit(1);
});

process.on('unhandledRejection', (e) => {
  log.error('Unhandled promise rejection:', e);
  tearDownHostSpecific();
  process.exit(1);
});

process.on('SIGINT', () => {
  log.info('Received SIGINT, shutting down.');
  process.exit(0);
});

process.on('SIGTERM', () => {
  log.info('Received SIGTERM, shutting down.');
  process.exit(0);
});
