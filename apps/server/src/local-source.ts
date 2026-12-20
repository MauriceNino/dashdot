import { setupHostCommands } from '@dashdot/host';
import { c, createLogger, section } from '@dashdot/log';
import cronParser from 'cronstrue';
import cron from 'node-cron';
import { CONFIG } from './config';
import getNetworkInfo from './data/network';
import { logStorageReport } from './data/storage/report';
import type { DataSource } from './data-source';
import { getDynamicServerInfo } from './dynamic-info';
import { setupHostSpecific, setupNetworking } from './setup';
import {
  getStaticServerInfo,
  getStaticServerInfoObs,
  loadInfo,
  loadStaticServerInfo,
  logHardwareSummary,
} from './static-info';

export type LocalSource = DataSource & {
  /** Runs the first speed test and schedules the next ones */
  startSpeedTests(): Promise<void>;
};

/**
 * Sets up access to the host, reads the static info and starts the
 * collectors (in the background, if enabled), with the config of this process.
 */
export const createLocalSource = async (): Promise<LocalSource> => {
  section('Setup');
  await setupHostSpecific();
  await setupHostCommands();
  if (CONFIG.general.widgets.network) await setupNetworking();

  section('Hardware');
  await loadStaticServerInfo();
  logHardwareSummary();

  if (CONFIG.general.widgets.storage) {
    section('Storage');
    try {
      await logStorageReport(getStaticServerInfo().storage);
    } catch (e) {
      createLogger('storage').warn('Could not list the mounts:', e);
    }
  }

  const obs = getDynamicServerInfo();

  return {
    getConfig: () => CONFIG,
    getStaticInfo: getStaticServerInfo,
    staticInfo: getStaticServerInfoObs(),
    metrics: {
      cpu: obs.cpu,
      ram: obs.ram,
      storage: obs.storage,
      network: obs.network,
      gpu: obs.gpu,
    },
    startSpeedTests: async () => {
      if (!CONFIG.general.widgets.network) return;

      const netLog = createLogger('network');
      const cronExpr = CONFIG.network.speed_test.interval_cron;
      if (cronExpr) {
        if (cron.validate(cronExpr)) {
          netLog.info(
            `Speed test schedule: ${c.value(cronExpr)} ${c.dim(`(${cronParser.toString(cronExpr)})`)}`,
          );
        } else {
          netLog.warn(
            `Invalid cron expression in network.speed_test.interval_cron: ${cronExpr}`,
          );
        }
      } else {
        netLog.info(
          `Speed test schedule: every ${c.value(`${CONFIG.network.speed_test.interval} minutes`)}`,
        );
      }

      try {
        netLog.info('Running speed test (this may take a few minutes)...');
        await loadInfo('network', () => getNetworkInfo.speedTest(true), true);
      } catch (e) {
        netLog.warn('Speed test failed:', e);
      }

      obs.speedTest.subscribe({
        error: (e) => netLog.warn('Speed test failed:', e),
      });
    },
  };
};
