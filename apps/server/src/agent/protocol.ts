import { StringDecoder } from 'node:string_decoder';
import type { HardwareInfo } from '@dashdot/common';
import type { Config } from '@dashdot/config';
import { isMetric, type Metric } from '../data-source';

/**
 * The protocol between the Dashdot agent and the web server: newline-delimited
 * JSON, sent by the agent only. The web server sends nothing: any byte closes
 * the connection.
 */
export const PROTOCOL_VERSION = 1;

/** The config sent to the web server, which uses its own `server` section */
export type AgentConfig = Omit<Config, 'server'>;

export type HelloMessage = {
  type: 'hello';
  protocol: number;
  version?: string;
  buildhash?: string;
  config: AgentConfig;
};

export type StaticMessage = {
  type: 'static';
  /** `os.uptime` is the uptime of the host when the message was sent */
  info: HardwareInfo;
};

export type LoadMessage = {
  type: 'load';
  metric: Metric;
  data: unknown;
};

export type AgentMessage = HelloMessage | StaticMessage | LoadMessage;

export const encodeMessage = (message: AgentMessage): string =>
  `${JSON.stringify(message)}\n`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const HARDWARE_KEYS = ['os', 'cpu', 'ram', 'network', 'gpu'] as const;

/**
 * Parses and checks the shape of a message. Throws if the line is not valid
 * JSON or no known message.
 */
export const parseMessage = (line: string): AgentMessage => {
  const msg: unknown = JSON.parse(line);
  if (!isObject(msg)) throw new Error('Message is not an object');

  switch (msg.type) {
    case 'hello':
      if (
        typeof msg.protocol !== 'number' ||
        !isObject(msg.config) ||
        (msg.version !== undefined && typeof msg.version !== 'string') ||
        (msg.buildhash !== undefined && typeof msg.buildhash !== 'string')
      ) {
        throw new Error('Invalid hello message');
      }
      return msg as HelloMessage;
    case 'static':
      if (
        !isObject(msg.info) ||
        !HARDWARE_KEYS.every((k) => isObject((msg.info as any)[k])) ||
        !Array.isArray(msg.info.storage) ||
        typeof (msg.info.os as any).uptime !== 'number'
      ) {
        throw new Error('Invalid static message');
      }
      return msg as StaticMessage;
    case 'load':
      if (!isMetric(msg.metric) || !('data' in msg)) {
        throw new Error('Invalid load message');
      }
      return msg as LoadMessage;
    default:
      throw new Error(`Unknown message type: ${String(msg.type)}`);
  }
};

/**
 * Splits a stream of chunks into lines. Fails once a line gets longer than
 * `maxLineBytes`, so that a peer cannot make the reader buffer endlessly.
 */
export class LineDecoder {
  private decoder = new StringDecoder('utf8');
  private pending = '';
  private pendingBytes = 0;
  private failed = false;

  constructor(
    private maxLineBytes: number,
    private onLine: (line: string) => void,
    private onError: (error: Error) => void,
  ) {}

  push(chunk: Buffer) {
    if (this.failed) return;

    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(0x0a, start);
      const part = chunk.subarray(start, end === -1 ? chunk.length : end);

      this.pendingBytes += part.length;
      if (this.pendingBytes > this.maxLineBytes) {
        this.failed = true;
        this.pending = '';
        this.onError(
          new Error(`Message is larger than ${this.maxLineBytes} bytes`),
        );
        return;
      }
      this.pending += this.decoder.write(part);

      if (end === -1) return;

      const line = this.pending + this.decoder.end();
      this.pending = '';
      this.pendingBytes = 0;
      start = end + 1;
      if (line.length > 0) this.onLine(line);
      if (this.failed) return;
    }
  }

  /** Stops processing further chunks (e.g. after an invalid message) */
  fail() {
    this.failed = true;
    this.pending = '';
  }
}
