import { createLogger } from '@dashdot/log';
import cron from 'node-cron';
import {
  debounceTime,
  interval,
  lastValueFrom,
  mergeMap,
  Observable,
  type Observer,
  ReplaySubject,
  Subject,
  type Subscribable,
  take,
  takeUntil,
  timeout,
  type Unsubscribable,
} from 'rxjs';
import { CONFIG } from './config';
import getCpuInfo from './data/cpu';
import getGpuInfo from './data/gpu';
import getNetworkInfo from './data/network';
import getRamInfo from './data/ram';
import getStorageInfo from './data/storage';
import { loadInfo } from './static-info';

const log = createLogger('server');

export class LazyObservable<T> implements Subscribable<T> {
  private observers: Array<Partial<Observer<any>> | ((value: any) => void)> =
    [];

  private currentBuffer: Observable<T> | null = null;

  private stop = new Subject<any>();

  constructor(
    private name: string,
    private enabled: boolean,
    private runInBackground: boolean,
    private bufferSize: number,
    private intervalMs: number,
    private dataFactory: () => Promise<T>,
  ) {
    if (this.enabled && this.runInBackground) {
      this.tryStart();
    }
  }

  public subscribe(
    observer: Partial<Observer<T>> | ((value: T) => void),
  ): Unsubscribable {
    if (!this.enabled) {
      return new LazyUnsubscribe();
    }
    this.tryStart();
    var subscription = this.currentBuffer?.subscribe(observer);
    this.observers.push(observer);

    return new LazyUnsubscribe(() => {
      this.observers = this.observers.filter((x) => x !== observer);
      this.tryComplete();
      subscription?.unsubscribe();
    });
  }

  public async getCurrentValue(): Promise<T | undefined> {
    try {
      if (this.currentBuffer) {
        return await lastValueFrom(
          this.currentBuffer.pipe(debounceTime(0), timeout(20), take(1)),
        );
      }
      return this.dataFactory();
    } catch (_e) {
      return undefined;
    }
  }

  private tryComplete() {
    if (!this.runInBackground && this.observers.length === 0) {
      this.stop.next(1);
      this.stop = new Subject();
      this.currentBuffer = null;
    }
  }

  private tryStart() {
    if (this.currentBuffer == null) {
      this.currentBuffer = this.createBuffer();
    }
  }

  private createBuffer(): Observable<T> {
    const buffer = new ReplaySubject<T>(this.bufferSize);

    this.dataFactory()
      .then((value) => buffer.next(value))
      .catch((err) => {
        log.error(`Could not read the ${this.name} load:`, err);
        buffer.error(err);
      });

    interval(this.intervalMs)
      .pipe(mergeMap(this.dataFactory), takeUntil(this.stop))
      .subscribe(buffer);
    return buffer.asObservable();
  }
}

class LazyUnsubscribe implements Unsubscribable {
  constructor(private callback: (() => void) | null = null) {}
  unsubscribe(): void {
    if (this.callback) this.callback();
  }
}

export const getDynamicServerInfo = () => {
  // if not disabled, we collect stats in the background
  // this was the default behavior until now. keeping it as is
  const runInBackground = CONFIG.server.enable_background_stats_collection;

  const cpuObs = new LazyObservable(
    'CPU',
    CONFIG.general.widgets.cpu,
    runInBackground,
    CONFIG.cpu.widget.shown_datapoints,
    CONFIG.cpu.widget.poll_interval,
    getCpuInfo.dynamic,
  );

  const ramObs = new LazyObservable(
    'RAM',
    CONFIG.general.widgets.ram,
    runInBackground,
    CONFIG.ram.widget.shown_datapoints,
    CONFIG.ram.widget.poll_interval,
    getRamInfo.dynamic,
  );

  const storageObs = new LazyObservable(
    'Storage',
    CONFIG.general.widgets.storage,
    runInBackground,
    1,
    CONFIG.storage.widget.poll_interval,
    getStorageInfo.dynamic,
  );

  const networkObs = new LazyObservable(
    'Network',
    CONFIG.general.widgets.network,
    runInBackground,
    CONFIG.network.widget.shown_datapoints,
    CONFIG.network.widget.poll_interval,
    getNetworkInfo.dynamic,
  );

  const gpuObs = new LazyObservable(
    'GPU',
    CONFIG.general.widgets.gpu,
    runInBackground,
    CONFIG.gpu.widget.shown_datapoints,
    CONFIG.gpu.widget.poll_interval,
    getGpuInfo.dynamic,
  );

  let speedTestObs = new Observable();

  if (CONFIG.general.widgets.network) {
    if (CONFIG.network.speed_test.interval_cron) {
      const subject = new Subject();

      cron.schedule(CONFIG.network.speed_test.interval_cron, async () => {
        subject.next(await loadInfo('network', getNetworkInfo.speedTest, true));
      });

      speedTestObs = subject.asObservable();
    } else {
      speedTestObs = interval(
        CONFIG.network.speed_test.interval * 60 * 1000,
      ).pipe(
        mergeMap(
          async () => await loadInfo('network', getNetworkInfo.speedTest, true),
        ),
      );
    }
  }

  return {
    cpu: cpuObs,
    ram: ramObs,
    storage: storageObs,
    network: networkObs,
    gpu: gpuObs,
    speedTest: speedTestObs,
  };
};
