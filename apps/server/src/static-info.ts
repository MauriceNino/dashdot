import type { HardwareInfo, ServerInfo } from '@dashdot/common';
import { c, createLogger, formatBits, formatBytes, table } from '@dashdot/log';
import { BehaviorSubject, map, type Observable } from 'rxjs';
import * as si from 'systeminformation';
import { CONFIG } from './config';
import getCpuInfo from './data/cpu';
import getGpuInfo from './data/gpu';
import getNetworkInfo from './data/network';
import getOsInfo from './data/os';
import getRamInfo from './data/ram';
import getStorageInfo from './data/storage';

const log = createLogger('hardware');

const STATIC_INFO = new BehaviorSubject<HardwareInfo>({
  os: {
    arch: '',
    distro: '',
    kernel: '',
    platform: '',
    release: '',
    uptime: 0,
    dash_buildhash: '',
    dash_version: '',
  },
  cpu: {
    brand: '',
    model: '',
    cores: 0,
    ecores: 0,
    pcores: 0,
    threads: 0,
    frequency: 0,
  },
  ram: {
    size: 0,
    layout: [],
  },
  storage: [],
  network: {
    interfaceSpeed: 0,
    speedDown: 0,
    speedUp: 0,
    lastSpeedTest: 0,
    type: '',
    publicIp: '',
  },
  gpu: {
    layout: [],
  },
});

const promIf = <T>(
  condition: boolean,
  func: () => Promise<T>,
): Promise<T | null> => {
  return condition ? func() : Promise.resolve(null);
};

export const loadInfo = <
  T extends 'os' | 'cpu' | 'storage' | 'ram' | 'network' | 'gpu',
  B extends boolean,
>(
  info: T,
  loader: () => Promise<
    B extends true ? Partial<HardwareInfo[T]> : HardwareInfo[T]
  >,
  append: B,
) => {
  return promIf(CONFIG.general.widgets[info], async () => {
    STATIC_INFO.next({
      ...STATIC_INFO.getValue(),
      [info]: append
        ? {
            ...STATIC_INFO.getValue()[info],
            ...(await loader()),
          }
        : await loader(),
    });
  });
};

export const loadStaticServerInfo = async (): Promise<void> => {
  await loadInfo('os', getOsInfo.static, false);
  await loadInfo('cpu', getCpuInfo.static, false);
  await loadInfo('ram', getRamInfo.static, false);
  await loadInfo('storage', getStorageInfo.static, false);
  await loadInfo('network', getNetworkInfo.static, true);
  await loadInfo('gpu', getGpuInfo.static, false);
};

/** Logs a summary of the detected hardware of the enabled widgets */
export const logHardwareSummary = () => {
  const { os, cpu, ram, network, gpu, storage } = STATIC_INFO.getValue();
  const widgets = CONFIG.general.widgets;
  const join = (parts: (string | number | false | undefined)[]) =>
    parts.filter((p) => p !== false && p !== undefined && p !== '').join(' · ');
  const rows: string[][] = [];

  if (widgets.os) {
    rows.push([
      'OS',
      join([
        c.value(`${os.distro} ${os.release}`.trim()),
        os.kernel && `kernel ${os.kernel}`,
        os.arch,
      ]),
    ]);
  }
  if (widgets.cpu) {
    rows.push([
      'CPU',
      join([
        c.value(`${cpu.brand} ${cpu.model}`.trim()),
        `${cpu.cores} cores / ${cpu.threads} threads`,
        cpu.pcores > 0 && `${cpu.pcores} P-cores + ${cpu.ecores} E-cores`,
        cpu.frequency > 0 && `${cpu.frequency} GHz`,
      ]),
    ]);
  }
  if (widgets.ram) {
    const modules = ram.layout
      .map((m) => [m.brand, m.type, m.frequency && `${m.frequency} MHz`])
      .map((m) => m.filter(Boolean).join(' '))
      .filter(Boolean);
    rows.push([
      'RAM',
      join([
        c.value(formatBytes(ram.size)),
        modules.length > 0 &&
          `${ram.layout.length} modules (${[...new Set(modules)].join(', ')})`,
      ]),
    ]);
  }
  if (widgets.storage) {
    rows.push([
      'Storage',
      join([
        c.value(`${storage.length} drives`),
        storage
          .map((e) => e.raidName ?? e.disks[0]?.device)
          .filter(Boolean)
          .join(', '),
      ]),
    ]);
  }
  if (widgets.network) {
    rows.push([
      'Network',
      join([
        c.value(network.type || 'unknown'),
        network.interfaceSpeed > 0 &&
          `link ${formatBits(network.interfaceSpeed * 1_000_000)}`,
      ]),
    ]);
  }
  if (widgets.gpu) {
    rows.push([
      'GPU',
      gpu.layout.length > 0
        ? gpu.layout
            .map((g) =>
              join([
                c.value(`${g.brand} ${g.model}`.trim()),
                g.memory > 0 && formatBytes(g.memory * 1024 * 1024),
              ]),
            )
            .join(', ')
        : c.dim('none detected'),
    ]);
  }

  log.info('Detected hardware:');
  log.details(
    table(rows.map(([name = '', value = '']) => [c.bold(name), value])),
  );
};

export const getStaticServerInfo = (): ServerInfo => {
  return {
    ...STATIC_INFO.getValue(),
    os: {
      ...STATIC_INFO.getValue().os,
      uptime: +si.time().uptime,
    },
    config: CONFIG,
  };
};

export const getStaticServerInfoObs = (): Observable<ServerInfo> => {
  return STATIC_INFO.pipe(
    map((info) => ({
      ...info,
      os: {
        ...info.os,
        uptime: +si.time().uptime,
      },
      config: CONFIG,
    })),
  );
};
