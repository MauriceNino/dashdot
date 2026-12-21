import { getAgentSocket } from '@dashdot/config-loader';
import { c, createLogger, section } from '@dashdot/log';
import { startAgentServer } from './agent/server';
import { CONFIG } from './config';
import { createLocalSource } from './local-source';
import { VERSION_FILE } from './version';

/**
 * The Dashdot agent (`DASHDOT_ROLE=agent`): collects the data with full access
 * to the host and streams it to the web server over a Unix socket, without
 * any port.
 */
export const runAgent = async () => {
  const log = createLogger('agent');
  const socketPath = getAgentSocket(process.env);
  const source = await createLocalSource();

  section('Agent');
  await startAgentServer({
    socketPath,
    source,
    config: CONFIG,
    version: VERSION_FILE.version,
    buildhash: VERSION_FILE.buildhash,
  });
  log.success(`Listening on ${c.value(socketPath)}`);
  if (!CONFIG.server.enable_background_stats_collection) {
    log.info(
      'Background collection is disabled: the agent collects while a web server is connected',
    );
  }

  await source.startSpeedTests();
};
