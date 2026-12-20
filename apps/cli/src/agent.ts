import { lstat } from 'node:fs/promises';
import net from 'node:net';

export type SocketStatus =
  | { state: 'listening'; version?: string }
  | { state: 'missing' | 'not-socket' | 'refused' | 'denied' }
  | { state: 'error'; message: string };

const MAX_HELLO_BYTES = 1024 * 1024;

const errorStatus = (e: NodeJS.ErrnoException): SocketStatus => {
  switch (e.code) {
    case 'ENOENT':
      return { state: 'missing' };
    case 'EACCES':
    case 'EPERM':
      return { state: 'denied' };
    case 'ECONNREFUSED':
      return { state: 'refused' };
    default:
      return { state: 'error', message: e.message };
  }
};

/**
 * Checks whether the agent listens on the socket, and reads its version from
 * its first message. Sends nothing, as the agent closes the connection then.
 */
export const checkAgentSocket = async (
  path: string,
  timeoutMs = 2000,
): Promise<SocketStatus> => {
  try {
    if (!(await lstat(path)).isSocket()) return { state: 'not-socket' };
  } catch (e) {
    return errorStatus(e as NodeJS.ErrnoException);
  }

  return new Promise((resolve) => {
    const socket = net.connect(path);
    let connected = false;
    let received = '';
    let done = false;

    const finish = (status: SocketStatus) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(status);
    };
    // Something listens, but sent no (complete) message
    const timer = setTimeout(() => finish({ state: 'listening' }), timeoutMs);

    socket.setEncoding('utf8');
    socket.on('connect', () => {
      connected = true;
    });
    socket.on('data', (chunk: string) => {
      received += chunk;
      const end = received.indexOf('\n');
      if (end === -1 && received.length < MAX_HELLO_BYTES) return;
      let version: string | undefined;
      try {
        const hello = JSON.parse(received.slice(0, end));
        if (hello?.type === 'hello' && typeof hello.version === 'string') {
          version = hello.version;
        }
      } catch {
        // Not the agent, or an incomplete message
      }
      finish({ state: 'listening', version });
    });
    socket.on('error', (e) => finish(errorStatus(e)));
    socket.on('close', () =>
      finish(
        connected
          ? { state: 'listening' }
          : { state: 'error', message: 'connection closed' },
      ),
    );
  });
};
