import net from 'node:net';
import type { HardwareInfo, ServerInfo } from '@dashdot/common';
import type { Config } from '@dashdot/config';
import { c, createLogger } from '@dashdot/log';
import {
  BehaviorSubject,
  concat,
  distinctUntilChanged,
  filter,
  map,
  type Observable,
  type Observer,
  of,
  Subject,
  type Unsubscribable,
} from 'rxjs';
import {
  type DataSource,
  METRICS,
  type Metric,
  type MetricSource,
} from '../data-source';
import {
  type AgentMessage,
  type HelloMessage,
  LineDecoder,
  PROTOCOL_VERSION,
  parseMessage,
} from './protocol';

const log = createLogger('agent');

/** Keeps the last `size` values, which new subscribers receive first */
export class MetricHistory<T = unknown> implements MetricSource<T> {
  private values: T[] = [];
  private live = new Subject<T>();

  constructor(private size = 1) {}

  reset(size: number) {
    this.size = Math.max(1, size);
    this.values = [];
  }

  push(value: T) {
    this.values.push(value);
    if (this.values.length > this.size) {
      this.values.splice(0, this.values.length - this.size);
    }
    this.live.next(value);
  }

  subscribe(
    observer: Partial<Observer<T>> | ((value: T) => void),
  ): Unsubscribable {
    return concat(of(...this.values), this.live).subscribe(observer);
  }

  async getCurrentValue(): Promise<T | undefined> {
    return this.values.at(-1);
  }
}

export type AgentClientOptions = {
  socketPath: string;
  /** The `server` section of the web server's own config */
  serverConfig: Config['server'];
  /** The version of the web server, to warn if the agent's is different */
  version?: string;
  /** A larger message from the agent closes the connection */
  maxMessageBytes?: number;
  minReconnectMs?: number;
  maxReconnectMs?: number;
  now?: () => number;
};

const historySize = (config: Config, metric: Metric) =>
  metric === 'storage' ? 1 : config[metric].widget.shown_datapoints;

/**
 * A data source fed by the Dashdot agent over its Unix socket. Keeps the
 * history of each metric for the browsers, and reconnects when the connection
 * is lost (e.g. when the agent restarts).
 */
export class AgentClient implements DataSource {
  readonly metrics: Record<Metric, MetricHistory>;
  readonly staticInfo: Observable<ServerInfo>;
  readonly agentConnected: Observable<boolean>;

  private config?: Config;
  private connected$ = new BehaviorSubject(false);
  private static$ = new BehaviorSubject<
    { info: HardwareInfo; receivedAt: number } | undefined
  >(undefined);
  private socket?: net.Socket;
  private stopped = false;
  private reconnectMs: number;
  private reconnectTimer?: NodeJS.Timeout;
  private waitingLogged = false;
  private now: () => number;

  constructor(private options: AgentClientOptions) {
    this.metrics = Object.fromEntries(
      METRICS.map((m) => [m, new MetricHistory()]),
    ) as Record<Metric, MetricHistory>;
    this.staticInfo = this.static$.pipe(
      map(() => this.getStaticInfo()),
      filter((info): info is ServerInfo => info !== undefined),
    );
    this.agentConnected = this.connected$.pipe(distinctUntilChanged());
    this.reconnectMs = this.minReconnectMs;
    this.now = options.now ?? Date.now;
  }

  private get minReconnectMs() {
    return this.options.minReconnectMs ?? 1000;
  }

  start(): this {
    this.stopped = false;
    this.connect();
    return this;
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.socket?.destroy();
  }

  /** Whether the connection to the agent is up (after its hello message) */
  isConnected() {
    return this.connected$.getValue();
  }

  getConfig(): Config | undefined {
    return this.isConnected() ? this.config : undefined;
  }

  getStaticInfo(): ServerInfo | undefined {
    const current = this.static$.getValue();
    if (!current || !this.config || !this.isConnected()) return undefined;
    const elapsed = (this.now() - current.receivedAt) / 1000;
    return {
      ...current.info,
      os: {
        ...current.info.os,
        uptime: Math.round(current.info.os.uptime + elapsed),
      },
      config: this.config,
    };
  }

  private resetHistories() {
    if (!this.config) return;
    for (const metric of METRICS) {
      this.metrics[metric].reset(historySize(this.config, metric));
    }
  }

  private connect() {
    if (this.stopped) return;

    const socket = net.connect(this.options.socketPath);
    this.socket = socket;
    let connected = false;
    let lastError: Error | undefined;

    const fail = (reason: string) => {
      log.warn(`Closing the connection to the agent: ${reason}`);
      decoder.fail();
      socket.destroy();
    };

    const decoder = new LineDecoder(
      this.options.maxMessageBytes ?? 16 * 1024 * 1024,
      (line) => {
        let message: AgentMessage;
        try {
          message = parseMessage(line);
        } catch (e) {
          return fail(`invalid message (${(e as Error).message})`);
        }

        if (!connected) {
          if (message.type !== 'hello') {
            return fail('it did not start with a hello message');
          }
          if (message.protocol !== PROTOCOL_VERSION) {
            return fail(
              `it uses protocol version ${message.protocol}, but this web server uses ${PROTOCOL_VERSION}. Use the same version of Dashdot for both.`,
            );
          }
          connected = true;
          this.onHello(message);
          return;
        }

        switch (message.type) {
          case 'hello':
            return fail('unexpected hello message');
          case 'static':
            this.static$.next({ info: message.info, receivedAt: this.now() });
            return;
          case 'load':
            this.metrics[message.metric].push(message.data);
            return;
        }
      },
      (e) => fail(e.message),
    );

    socket.on('data', (chunk: Buffer) => decoder.push(chunk));
    socket.on('error', (e) => {
      lastError = e;
    });
    socket.on('close', () => {
      if (this.socket === socket) {
        this.socket = undefined;
        // Nothing of the old connection is served, it would be outdated
        this.resetHistories();
        this.static$.next(undefined);
        this.connected$.next(false);
      }
      if (connected && !this.stopped) {
        log.warn('Lost the connection to the agent, reconnecting...');
      } else if (!connected && !this.waitingLogged && !this.stopped) {
        this.waitingLogged = true;
        log.warn(
          `Could not connect to the agent at ${c.value(this.options.socketPath)}${lastError ? ` (${lastError.message})` : ''}, retrying until it is available...`,
        );
      }
      this.scheduleReconnect();
    });
  }

  private onHello(hello: HelloMessage) {
    this.config = {
      ...hello.config,
      server: this.options.serverConfig,
    } as Config;
    this.resetHistories();
    this.connected$.next(true);
    this.reconnectMs = this.minReconnectMs;
    this.waitingLogged = false;

    log.success(
      `Connected to the agent at ${c.value(this.options.socketPath)}${hello.version ? ` ${c.dim(`(v${hello.version})`)}` : ''}`,
    );
    if (
      this.options.version &&
      hello.version &&
      this.options.version !== hello.version
    ) {
      log.warn(
        `The agent runs v${hello.version}, but this web server runs v${this.options.version}. Use the same version for both.`,
      );
    }
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), this.reconnectMs);
    this.reconnectMs = Math.min(
      this.reconnectMs * 2,
      this.options.maxReconnectMs ?? 30_000,
    );
  }
}
