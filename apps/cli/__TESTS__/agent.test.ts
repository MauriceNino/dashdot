import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getAgentSocket, getRole } from '@dashdot/config-loader';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkAgentSocket } from '../src/agent';

describe('Role', () => {
  it('is single by default', () => {
    expect(getRole({})).to.equal('single');
    expect(getRole({ DASHDOT_ROLE: '' })).to.equal('single');
  });

  it('is read from DASHDOT_ROLE', () => {
    expect(getRole({ DASHDOT_ROLE: 'single' })).to.equal('single');
    expect(getRole({ DASHDOT_ROLE: 'agent' })).to.equal('agent');
    expect(getRole({ DASHDOT_ROLE: ' Web ' })).to.equal('web');
  });

  it('rejects unknown values', () => {
    expect(() => getRole({ DASHDOT_ROLE: 'server' })).to.throw(
      'Unknown DASHDOT_ROLE "server"',
    );
  });

  it('uses the default socket, unless it is set', () => {
    expect(getAgentSocket({})).to.equal('/run/dashdot/agent.sock');
    expect(getAgentSocket({ DASHDOT_AGENT_SOCKET: '/tmp/a.sock' })).to.equal(
      '/tmp/a.sock',
    );
  });
});

describe('Agent socket', () => {
  let dir: string;
  const servers: net.Server[] = [];

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dashdot-cli-'));
  });

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map((s) => new Promise((r) => s.close(r))),
    );
    rmSync(dir, { recursive: true, force: true });
  });

  const listen = async (onConnection: (socket: net.Socket) => void) => {
    const socketPath = path.join(dir, 'agent.sock');
    const server = net.createServer(onConnection);
    servers.push(server);
    await new Promise<void>((r) => server.listen(socketPath, r));
    return socketPath;
  };

  it('reads the version of the agent, without sending anything', async () => {
    let received = 0;
    const socketPath = await listen((socket) => {
      socket.on('data', (d) => {
        received += d.length;
      });
      // Split, like it may arrive
      socket.write('{"type":"hello","protocol":1,');
      setTimeout(
        () => socket.write('"version":"6.1.0","config":{},"demand":false}\n'),
        10,
      );
    });

    expect(await checkAgentSocket(socketPath)).to.deep.equal({
      state: 'listening',
      version: '6.1.0',
    });
    expect(received).to.equal(0);
  });

  it('is listening without a hello message', async () => {
    const socketPath = await listen(() => {});
    expect(await checkAgentSocket(socketPath, 50)).to.deep.equal({
      state: 'listening',
    });
  });

  it('is listening if the agent closes the connection (too many clients)', async () => {
    const socketPath = await listen((socket) => socket.destroy());
    expect(await checkAgentSocket(socketPath)).to.deep.equal({
      state: 'listening',
    });
  });

  it('detects a missing socket', async () => {
    expect(await checkAgentSocket(path.join(dir, 'nope.sock'))).to.deep.equal({
      state: 'missing',
    });
  });

  it('detects a file that is not a socket', async () => {
    const file = path.join(dir, 'file');
    writeFileSync(file, '');
    expect(await checkAgentSocket(file)).to.deep.equal({
      state: 'not-socket',
    });
  });

  it('detects a socket nobody listens on', async () => {
    const socketPath = path.join(dir, 'crashed.sock');
    // The socket file stays when the process is killed
    spawnSync(process.execPath, [
      '-e',
      `require('node:net').createServer().listen(${JSON.stringify(socketPath)}, () => process.kill(process.pid, 'SIGKILL'))`,
    ]);
    expect(await checkAgentSocket(socketPath)).to.deep.equal({
      state: 'refused',
    });
  });
});
