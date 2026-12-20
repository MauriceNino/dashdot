import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { HardwareInfo, ServerInfo } from '@dashdot/common';
import { type Config, getDefaultConfig } from '@dashdot/config';
import { BehaviorSubject, map } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgentClient, MetricHistory } from '../src/agent/client';
import {
  type AgentMessage,
  encodeMessage,
  LineDecoder,
  PROTOCOL_VERSION,
  parseMessage,
} from '../src/agent/protocol';
import {
  type AgentServer,
  type AgentServerOptions,
  startAgentServer,
} from '../src/agent/server';
import { getLoadOptions } from '../src/config';
import { type DataSource, METRICS, type Metric } from '../src/data-source';

const HARDWARE: HardwareInfo = {
  os: {
    arch: 'x64',
    distro: 'Test',
    kernel: '6.0',
    platform: 'linux',
    release: '1',
    uptime: 100,
    dash_buildhash: '',
    dash_version: '',
  },
  cpu: {
    brand: 'Test',
    model: 'CPU',
    cores: 4,
    ecores: 0,
    pcores: 0,
    threads: 8,
    frequency: 3,
  },
  ram: { size: 1024, layout: [] },
  storage: [],
  network: {
    interfaceSpeed: 0,
    speedDown: 0,
    speedUp: 0,
    lastSpeedTest: 0,
    type: '',
    publicIp: '',
  },
  gpu: { layout: [] },
};

const waitFor = async (check: () => boolean, timeoutMs = 2000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error('Timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** A data source with fixed data, that counts the metric subscriptions */
const createFakeSource = (config: Config) => {
  const hardware = new BehaviorSubject<HardwareInfo>(HARDWARE);
  const metrics = Object.fromEntries(
    METRICS.map((m) => [m, new MetricHistory(3)]),
  ) as Record<Metric, MetricHistory>;
  let subscribers = 0;
  const counted = Object.fromEntries(
    METRICS.map((m) => [
      m,
      {
        getCurrentValue: () => metrics[m].getCurrentValue(),
        subscribe: (observer: any) => {
          subscribers++;
          const sub = metrics[m].subscribe(observer);
          return {
            unsubscribe: () => {
              subscribers--;
              sub.unsubscribe();
            },
          };
        },
      },
    ]),
  ) as DataSource['metrics'];

  const source: DataSource = {
    getConfig: () => config,
    getStaticInfo: () => ({ ...hardware.getValue(), config }),
    staticInfo: hardware.pipe(map((info): ServerInfo => ({ ...info, config }))),
    metrics: counted,
  };
  return { source, hardware, metrics, subscribers: () => subscribers };
};

/** A raw connection to the agent that collects the received messages */
const connectRaw = (socketPath: string) => {
  const socket = net.connect(socketPath);
  const messages: AgentMessage[] = [];
  let closed = false;
  const decoder = new LineDecoder(
    16 * 1024 * 1024,
    (line) => messages.push(parseMessage(line)),
    (e) => {
      throw e;
    },
  );
  socket.on('data', (chunk: Buffer) => decoder.push(chunk));
  socket.on('error', () => {});
  socket.on('close', () => {
    closed = true;
  });
  return { socket, messages, closed: () => closed };
};

describe('Agent', () => {
  let dir: string;
  let socketPath: string;
  let config: Config;
  const cleanup: (() => unknown)[] = [];

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dashdot-agent-'));
    socketPath = path.join(dir, 'run', 'agent.sock');
    config = getDefaultConfig();
    config.server.port = 1234;
    config.cpu.widget.shown_datapoints = 2;
  });

  afterEach(async () => {
    for (const fn of cleanup.splice(0).reverse()) await fn();
    rmSync(dir, { recursive: true, force: true });
  });

  const startAgent = async (
    source: DataSource,
    options: Partial<AgentServerOptions> = {},
  ): Promise<AgentServer> => {
    const agent = await startAgentServer({
      socketPath,
      source,
      config,
      version: '1.0.0',
      ...options,
    });
    cleanup.push(() => agent.close());
    return agent;
  };

  const raw = (path = socketPath) => {
    const conn = connectRaw(path);
    cleanup.push(() => conn.socket.destroy());
    return conn;
  };

  const startClient = () => {
    const client = new AgentClient({
      socketPath,
      serverConfig: getDefaultConfig().server,
      minReconnectMs: 10,
      maxReconnectMs: 20,
    }).start();
    cleanup.push(() => client.stop());
    return client;
  };

  describe('Protocol', () => {
    it('splits chunks into lines, also within multi-byte characters', () => {
      const lines: string[] = [];
      const decoder = new LineDecoder(
        100,
        (l) => lines.push(l),
        () => {},
      );
      const data = Buffer.from('ab€c\n\nde\nf');
      for (const byte of data) decoder.push(Buffer.from([byte]));
      decoder.push(Buffer.from('g\n'));
      expect(lines).to.deep.equal(['ab€c', 'de', 'fg']);
    });

    it('fails on lines longer than the limit and stops reading', () => {
      const lines: string[] = [];
      const errors: Error[] = [];
      const decoder = new LineDecoder(
        5,
        (l) => lines.push(l),
        (e) => errors.push(e),
      );
      decoder.push(Buffer.from('1234'));
      decoder.push(Buffer.from('56'));
      decoder.push(Buffer.from('\nok\n'));
      expect(errors).to.have.length(1);
      expect(lines).to.deep.equal([]);
    });

    it('accepts the known messages', () => {
      const messages: AgentMessage[] = [
        {
          type: 'hello',
          protocol: PROTOCOL_VERSION,
          version: '1',
          config: {} as any,
        },
        { type: 'static', info: HARDWARE },
        { type: 'load', metric: 'cpu', data: [{ load: 1 }] },
      ];
      for (const message of messages) {
        expect(parseMessage(encodeMessage(message).trim())).to.deep.equal(
          message,
        );
      }
    });

    it('rejects invalid messages', () => {
      const invalid = [
        'not json',
        '[]',
        '{"type":"other"}',
        '{"type":"load","metric":"disk","data":1}',
        '{"type":"load","metric":"cpu"}',
        '{"type":"reset"}',
        '{"type":"hello","protocol":"1","config":{}}',
        '{"type":"hello","protocol":1}',
        '{"type":"static","info":{}}',
        `{"type":"static","info":${JSON.stringify({ ...HARDWARE, storage: {} })}}`,
      ];
      for (const line of invalid) {
        expect(() => parseMessage(line), line).to.throw();
      }
    });
  });

  describe('Socket', () => {
    it('is accessible by any user', async () => {
      await startAgent(createFakeSource(config).source);
      expect(statSync(socketPath).isSocket()).to.equal(true);
      expect(statSync(socketPath).mode & 0o777).to.equal(0o666);
      // Others can reach the socket in the created folder
      expect(statSync(path.dirname(socketPath)).mode & 0o005).to.equal(0o005);
    });

    it('replaces the socket of an agent that crashed', async () => {
      socketPath = path.join(dir, 'crashed.sock');
      // The socket file stays when the process is killed
      spawnSync(process.execPath, [
        '-e',
        `require('node:net').createServer().listen(${JSON.stringify(socketPath)}, () => process.kill(process.pid, 'SIGKILL'))`,
      ]);
      expect(statSync(socketPath).isSocket()).to.equal(true);

      await startAgent(createFakeSource(config).source);
      const conn = raw();
      await waitFor(() => conn.messages.length > 0);
    });

    it('refuses to replace a socket another agent listens on', async () => {
      await startAgent(createFakeSource(config).source);
      await expect(
        startAgentServer({
          socketPath,
          source: createFakeSource(config).source,
          config,
        }),
      ).rejects.toThrow(/already listening/);
    });

    it('refuses to replace a file that is not a socket', async () => {
      socketPath = path.join(dir, 'file');
      writeFileSync(socketPath, 'data');
      await expect(
        startAgentServer({
          socketPath,
          source: createFakeSource(config).source,
          config,
        }),
      ).rejects.toThrow(/not a socket/);
    });

    it('refuses a path that is too long for a socket', async () => {
      socketPath = path.join(dir, 'x'.repeat(120));
      await expect(
        startAgentServer({
          socketPath,
          source: createFakeSource(config).source,
          config,
        }),
      ).rejects.toThrow(/too long/);
    });

    it('removes the socket when closed', async () => {
      const agent = await startAgent(createFakeSource(config).source);
      await agent.close();
      expect(() => statSync(socketPath)).to.throw();
    });
  });

  describe('Server', () => {
    it('sends hello, static info and the latest values to a new client', async () => {
      const fake = createFakeSource(config);
      fake.metrics.cpu.push('cpu-1');
      fake.metrics.cpu.push('cpu-2');
      fake.metrics.cpu.push('cpu-3');
      fake.metrics.ram.push(42);
      await startAgent(fake.source);

      const conn = raw();
      await waitFor(() => conn.messages.length >= 4);
      const [hello, staticInfo, ...loads] = conn.messages;

      expect(hello).to.include({
        type: 'hello',
        protocol: PROTOCOL_VERSION,
        version: '1.0.0',
      });
      // The web server uses its own server section
      expect((hello as any).config.server).to.equal(undefined);
      expect((hello as any).config.cpu.widget.shown_datapoints).to.equal(2);
      expect(staticInfo).to.deep.equal({ type: 'static', info: HARDWARE });
      // Not the whole history, the web server keeps its own
      expect(loads).to.deep.equal([
        { type: 'load', metric: 'cpu', data: 'cpu-3' },
        { type: 'load', metric: 'ram', data: 42 },
      ]);

      fake.metrics.gpu.push('gpu');
      fake.hardware.next({ ...HARDWARE, ram: { size: 2048, layout: [] } });
      await waitFor(() => conn.messages.length >= 6);
      expect(conn.messages.slice(4)).to.deep.equal([
        { type: 'load', metric: 'gpu', data: 'gpu' },
        {
          type: 'static',
          info: { ...HARDWARE, ram: { size: 2048, layout: [] } },
        },
      ]);
    });

    it('closes the connection when the client sends anything', async () => {
      const fake = createFakeSource(config);
      await startAgent(fake.source);
      const conn = raw();
      await waitFor(() => fake.subscribers() === METRICS.length);
      conn.socket.write('1');
      await waitFor(conn.closed);
      await waitFor(() => fake.subscribers() === 0);
    });

    it('refuses more clients than allowed', async () => {
      await startAgent(createFakeSource(config).source, { maxClients: 1 });
      const first = raw();
      await waitFor(() => first.messages.length > 0);
      const second = raw();
      await waitFor(second.closed);
      expect(second.messages).to.deep.equal([]);
      expect(first.closed()).to.equal(false);
    });

    it('drops a client that does not read the data', async () => {
      const fake = createFakeSource(config);
      await startAgent(fake.source, { maxBufferedBytes: 64 * 1024 });
      const conn = raw();
      await waitFor(() => conn.messages.length > 0);
      conn.socket.pause();
      const payload = 'x'.repeat(256 * 1024);
      for (let i = 0; i < 64 && !conn.closed(); i++) {
        fake.metrics.cpu.push(payload);
        await new Promise((r) => setTimeout(r, 1));
      }
      await waitFor(() => fake.subscribers() === 0);
    });
  });

  describe('Client', () => {
    it('feeds the data of the agent, with its own server section', async () => {
      const fake = createFakeSource(config);
      for (const v of [1, 2, 3]) fake.metrics.cpu.push(v);
      await startAgent(fake.source);

      let now = 1_000_000;
      const client = new AgentClient({
        socketPath,
        serverConfig: { ...getDefaultConfig().server, port: 5555 },
        now: () => now,
      }).start();
      cleanup.push(() => client.stop());

      const received: ServerInfo[] = [];
      client.staticInfo.subscribe((info) => received.push(info));
      await waitFor(() => received.length > 0);

      const clientConfig = client.getConfig() as Config;
      expect(clientConfig.server.port).to.equal(5555);
      expect(clientConfig.cpu.widget.shown_datapoints).to.equal(2);
      expect(received[0]?.config).to.equal(clientConfig);
      expect(received[0]?.cpu).to.deep.equal(HARDWARE.cpu);

      // The uptime goes on between the updates of the agent
      now += 30_000;
      expect(client.getStaticInfo()?.os.uptime).to.equal(130);

      const history = () => {
        const values: unknown[] = [];
        client.metrics.cpu.subscribe((v) => values.push(v)).unsubscribe();
        return values.join();
      };

      // Only the latest value of the agent, the client builds the history
      await waitFor(() => history() === '3');
      fake.metrics.cpu.push(4);
      await waitFor(() => history() === '3,4');
      // The history has the size of the agent's config
      fake.metrics.cpu.push(5);
      await waitFor(() => history() === '4,5');
      expect(await client.metrics.cpu.getCurrentValue()).to.equal(5);
    });

    it('waits for the agent and reconnects when it restarts', async () => {
      const client = startClient();
      await new Promise((r) => setTimeout(r, 50));
      expect(client.isConnected()).to.equal(false);

      const agent = await startAgent(createFakeSource(config).source);
      await waitFor(() => client.isConnected());

      await agent.close();
      await waitFor(() => !client.isConnected());

      config.cpu.widget.shown_datapoints = 7;
      await startAgent(createFakeSource(config).source);
      await waitFor(() => client.isConnected());
      expect(client.getConfig()?.cpu.widget.shown_datapoints).to.equal(7);
    });

    it('closes the connection to an agent with another protocol version', async () => {
      let closed = false;
      const server = net.createServer((socket) => {
        socket.on('close', () => {
          closed = true;
        });
        socket.write(
          encodeMessage({
            type: 'hello',
            protocol: PROTOCOL_VERSION + 1,
            config: config as any,
          }),
        );
      });
      await new Promise<void>((r) => server.listen(path.join(dir, 's'), r));
      cleanup.push(() => new Promise((r) => server.close(r)));
      socketPath = path.join(dir, 's');

      const client = startClient();
      await waitFor(() => closed);
      expect(client.isConnected()).to.equal(false);
      expect(client.getConfig()).to.equal(undefined);
    });

    it('closes the connection on an invalid message', async () => {
      let closed = false;
      const server = net.createServer((socket) => {
        socket.on('close', () => {
          closed = true;
        });
        socket.write('{"type":"load","metric":"cpu","data":1}\n');
      });
      await new Promise<void>((r) => server.listen(path.join(dir, 's'), r));
      cleanup.push(() => new Promise((r) => server.close(r)));
      socketPath = path.join(dir, 's');

      startClient();
      await waitFor(() => closed);
    });

    it('serves nothing while the agent is disconnected', async () => {
      const fake = createFakeSource(config);
      const agent = await startAgent(fake.source);
      const client = startClient();
      const states: boolean[] = [];
      client.agentConnected.subscribe((c) => states.push(c));

      fake.metrics.cpu.push(1);
      await waitFor(() => client.getStaticInfo() !== undefined);
      await waitFor(() => {
        let value: unknown;
        client.metrics.cpu.subscribe((v) => (value = v)).unsubscribe();
        return value === 1;
      });
      expect(client.getConfig()).to.not.equal(undefined);

      await agent.close();
      await waitFor(() => !client.isConnected());
      expect(client.getConfig()).to.equal(undefined);
      expect(client.getStaticInfo()).to.equal(undefined);
      expect(await client.metrics.cpu.getCurrentValue()).to.equal(undefined);
      expect(states).to.deep.equal([false, true, false]);
    });
  });

  describe('Config', () => {
    it('does not write the config file of the web server', () => {
      expect(getLoadOptions({}, '/', 'web').writeFile).to.equal(false);
      expect(getLoadOptions({}, '/', 'agent').writeFile).to.equal(true);
      expect(getLoadOptions({}, '/', 'single').writeFile).to.equal(true);
    });
  });
});
