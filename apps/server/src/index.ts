// Needs to be the first import, so that all output is colored
import './colors';
import { getAgentSocket } from '@dashdot/config-loader';
import { createLogger, section } from '@dashdot/log';
import { runAgent } from './agent';
import { AgentClient } from './agent/client';
import { CONFIG, logConfigLoad } from './config';
import { createLocalSource } from './local-source';
import { ROLE } from './role';
import { tearDownHostSpecific } from './setup';
import { printBanner, VERSION_FILE } from './version';
import { startWebServer } from './web';

const log = createLogger(ROLE === 'agent' ? 'agent' : 'server');

printBanner(ROLE === 'single' ? undefined : ROLE);

section('Config');
logConfigLoad();

const logServer = () => {
  section('Server');
  if (CONFIG.server.enable_integrations) {
    log.info('Integrations (API and CORS) are enabled');
  }
};

/**
 * Serves the dashboard and the API, with the data it collects itself
 * (`single`), or with the data of the agent (`web`)
 */
const runServer = async () => {
  const web = await startWebServer(CONFIG.server, VERSION_FILE);

  if (ROLE === 'web') {
    logServer();
    section('Agent');
    const client = new AgentClient({
      socketPath: getAgentSocket(process.env),
      serverConfig: CONFIG.server,
      version: VERSION_FILE.version,
    }).start();
    web.attach(client);
    return;
  }

  const source = await createLocalSource();
  web.attach(source);
  logServer();
  await source.startSpeedTests();
};

// The agent's socket file stays, the next start of the agent removes it
const shutdown = (code: number) => {
  tearDownHostSpecific();
  process.exit(code);
};

(ROLE === 'agent' ? runAgent() : runServer()).catch((e) => {
  log.error('Could not start:', e);
  shutdown(1);
});

process.on('uncaughtException', (e) => {
  log.error('Uncaught exception:', e);
  shutdown(1);
});

process.on('unhandledRejection', (e) => {
  log.error('Unhandled promise rejection:', e);
  shutdown(1);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log.info(`Received ${signal}, shutting down.`);
    shutdown(0);
  });
}
