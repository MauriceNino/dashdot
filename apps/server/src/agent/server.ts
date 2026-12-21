import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  unlinkSync,
} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { Config } from '@dashdot/config';
import { createLogger } from '@dashdot/log';
import type { Unsubscribable } from 'rxjs';
import { type DataSource, METRICS } from '../data-source';
import {
  type AgentConfig,
  type AgentMessage,
  encodeMessage,
  PROTOCOL_VERSION,
} from './protocol';

const log = createLogger('agent');

export type AgentServerOptions = {
  socketPath: string;
  source: DataSource;
  /** The full config of the agent, sent without its `server` section */
  config: Config;
  version?: string;
  buildhash?: string;
  /** How many web servers may be connected at the same time */
  maxClients?: number;
  /** A client is dropped when this much data waits to be read by it */
  maxBufferedBytes?: number;
};

export type AgentServer = {
  close(): Promise<void>;
};

/** The length limit of Unix socket paths on Linux (without the null byte) */
const MAX_SOCKET_PATH_BYTES = 107;

export const stripServerConfig = ({
  server: _,
  ...rest
}: Config): AgentConfig => rest;

const isListening = (socketPath: string) =>
  new Promise<boolean>((resolve) => {
    const socket = net.connect(socketPath);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

/**
 * Creates the folder of the socket, and removes a socket left over by an
 * agent that did not stop cleanly. Never removes anything other than a socket
 * nobody listens on.
 */
const prepareSocketPath = async (socketPath: string) => {
  if (Buffer.byteLength(socketPath) > MAX_SOCKET_PATH_BYTES) {
    throw new Error(
      `The socket path "${socketPath}" is too long (at most ${MAX_SOCKET_PATH_BYTES} bytes)`,
    );
  }
  const dir = path.dirname(socketPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o755 });

  let stat: ReturnType<typeof lstatSync>;
  try {
    stat = lstatSync(socketPath);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  if (!stat.isSocket()) {
    throw new Error(`"${socketPath}" exists and is not a socket`);
  }
  if (await isListening(socketPath)) {
    throw new Error(
      `Another Dashdot agent is already listening on "${socketPath}"`,
    );
  }
  unlinkSync(socketPath);
};

/**
 * Streams the data of `source` to every web server that connects to the
 * socket. The web servers cannot send anything: any received byte closes the
 * connection.
 */
export const startAgentServer = async ({
  socketPath,
  source,
  config,
  version,
  buildhash,
  maxClients = 4,
  maxBufferedBytes = 1024 * 1024,
}: AgentServerOptions): Promise<AgentServer> => {
  await prepareSocketPath(socketPath);

  const hello: AgentMessage = {
    type: 'hello',
    protocol: PROTOCOL_VERSION,
    version,
    buildhash,
    config: stripServerConfig(config),
  };
  const clients = new Set<net.Socket>();

  const server = net.createServer({ allowHalfOpen: false }, (socket) => {
    clients.add(socket);
    log.info('Web server connected');

    const drop = (reason: string) => {
      if (socket.destroyed) return;
      log.warn(`Closing the connection to a web server: ${reason}`);
      socket.destroy();
    };

    const send = (message: AgentMessage) => {
      if (socket.destroyed) return;
      socket.write(encodeMessage(message));
      // A web server that does not read the data must not make the agent
      // buffer more and more of it
      if (socket.writableLength > maxBufferedBytes) {
        drop('it does not read the data');
      }
    };

    send(hello);
    const subscriptions: Unsubscribable[] = [
      source.staticInfo.subscribe(({ config: _, ...info }) => {
        send({ type: 'static', info });
      }),
      ...METRICS.map((metric) => {
        // The source replays its buffered values synchronously during
        // `subscribe`. Only the latest is sent: the web server keeps its own
        // history, and the full one could exceed `maxBufferedBytes` at once.
        // The latest still matters for slow metrics (storage polls every
        // minute), after the web server restarted.
        let live = false;
        let latest: { data: unknown } | undefined;
        const subscription = source.metrics[metric].subscribe((data) => {
          if (live) send({ type: 'load', metric, data });
          else latest = { data };
        });
        live = true;
        if (latest) send({ type: 'load', metric, data: latest.data });
        return subscription;
      }),
    ];

    socket.on('data', () => drop('it sent data'));
    // Followed by `close`
    socket.on('error', () => {});
    socket.on('close', () => {
      clients.delete(socket);
      for (const sub of subscriptions) sub.unsubscribe();
      log.info('Web server disconnected');
    });
  });

  server.maxConnections = maxClients;
  server.on('drop', () =>
    log.warn(
      `Refused a connection, already ${maxClients} web servers connected`,
    ),
  );

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, () => {
      server.off('error', reject);
      resolve();
    });
  });

  // Any user may connect: the web server can run as any user, and who can
  // reach the socket is decided by who can reach its path (e.g. the volume)
  chmodSync(socketPath, 0o666);
  server.on('error', (e) => log.error('Socket error:', e));

  return {
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of clients) socket.destroy();
        server.close(() => {
          try {
            unlinkSync(socketPath);
          } catch {
            // Already removed by Node
          }
          resolve();
        });
      }),
  };
};
