import type { ServerInfo } from '@dashdot/common';
import type { Config } from '@dashdot/config';
import type { Observable, Observer, Unsubscribable } from 'rxjs';

/** The metrics that are polled and sent to the frontend continuously */
export const METRICS = ['cpu', 'ram', 'storage', 'network', 'gpu'] as const;
export type Metric = (typeof METRICS)[number];

export const isMetric = (value: unknown): value is Metric =>
  typeof value === 'string' && (METRICS as readonly string[]).includes(value);

export type MetricSource<T = unknown> = {
  /** Emits the buffered values (history) first, then each new one */
  subscribe(
    observer: Partial<Observer<T>> | ((value: T) => void),
  ): Unsubscribable;
  getCurrentValue(): Promise<T | undefined>;
};

/**
 * Where the web server gets its data from: either collected by itself
 * (`local-source.ts`) or streamed from the Dashdot agent (`agent/client.ts`).
 */
export type DataSource = {
  /** The config shown to the frontend, `undefined` while it is not known yet */
  getConfig(): Config | undefined;
  /** The current static info, `undefined` while it is not known yet */
  getStaticInfo(): ServerInfo | undefined;
  /** Emits the static info on subscription and whenever it changes */
  staticInfo: Observable<ServerInfo>;
  metrics: Record<Metric, MetricSource>;
  /**
   * Only for the data of the agent: whether the agent is connected. Emits the
   * current state on subscription and every change. While it is not
   * connected, no data is served.
   */
  agentConnected?: Observable<boolean>;
};
