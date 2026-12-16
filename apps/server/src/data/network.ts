import { exec as cexec } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
import { capFirst, type NetworkInfo, type NetworkLoad } from '@dashdot/common';
import { c, createLogger, formatBits } from '@dashdot/log';
import dedent from 'dedent';
import * as si from 'systeminformation';
import { CONFIG } from '../config';
import { NET_INTERFACE_PATH } from '../setup';
import { PLATFORM_IS_WINDOWS } from '../utils';

const exec = promisify(cexec);
const log = createLogger('network');

const commandExists = async (command: string): Promise<boolean> => {
  try {
    const { stdout, stderr } = await exec(
      `${PLATFORM_IS_WINDOWS ? 'where' : 'which'} ${command}`,
    );
    return stderr === '' && stdout.trim() !== '';
  } catch (_e) {
    return false;
  }
};

let [lastRx, lastTx, lastTs] = [0, 0, 0];

export default {
  dynamic: async (): Promise<NetworkLoad> => {
    if (NET_INTERFACE_PATH) {
      const { stdout } = await exec(
        `cat ${NET_INTERFACE_PATH}/statistics/rx_bytes;` +
          `cat ${NET_INTERFACE_PATH}/statistics/tx_bytes;`,
      );
      const [rx, tx] = stdout.split('\n').map(Number);
      const thisTs = performance.now();
      const dividend = (thisTs - lastTs) / 1000;

      if (!rx || !tx) {
        throw new Error('Could not get network stats');
      }

      const result =
        lastTs === 0
          ? {
              up: 0,
              down: 0,
            }
          : {
              up: (tx - lastTx) / dividend,
              down: (rx - lastRx) / dividend,
            };

      lastRx = rx;
      lastTx = tx;
      lastTs = thisTs;

      return result;
    } else {
      const networkStats = (await si.networkStats())[0];

      if (!networkStats) {
        throw new Error('Could not get network stats');
      }

      return {
        up: networkStats.tx_sec ?? 0,
        down: networkStats.rx_sec ?? 0,
      };
    }
  },
  static: async (): Promise<Partial<NetworkInfo>> => {
    if (NET_INTERFACE_PATH) {
      const isWireless = fs.existsSync(`${NET_INTERFACE_PATH}/wireless`);
      const isBridge = fs.existsSync(`${NET_INTERFACE_PATH}/bridge`);
      const isBond = fs.existsSync(`${NET_INTERFACE_PATH}/bonding`);
      const isTap = fs.existsSync(`${NET_INTERFACE_PATH}/tun_flags`);

      const net: Partial<NetworkInfo> = {
        type: isWireless
          ? 'Wireless'
          : isBridge
            ? 'Bridge'
            : isBond
              ? 'Bond'
              : isTap
                ? 'TAP'
                : 'Wired',
      };

      // Wireless networks have no fixed Interface speed
      if (!isWireless) {
        try {
          const { stdout } = await exec(`cat ${NET_INTERFACE_PATH}/speed`);
          const numValue = Number(stdout.trim());

          net.interfaceSpeed =
            Number.isNaN(numValue) || numValue === -1 ? 0 : numValue;
        } catch (e) {
          log.warn('Could not read the interface speed:', e);

          net.interfaceSpeed = 0;
        }
      }

      return net;
    } else {
      const networkInfo = await si.networkInterfaces();
      const defaultNet = networkInfo.find((net) => net.default);

      if (!defaultNet) {
        throw new Error('Could not get network info');
      }

      return {
        type: capFirst(defaultNet.type),
        interfaceSpeed: defaultNet.speed ?? undefined,
      };
    }
  },
  speedTest: async (printResult = false): Promise<Partial<NetworkInfo>> => {
    let usedRunner: string;
    let result: Partial<NetworkInfo>;
    const startMsSinceEpoch = Date.now().valueOf();

    if (CONFIG.network.speed_test.from_path) {
      usedRunner = 'file';
      const json = JSON.parse(
        fs.readFileSync(CONFIG.network.speed_test.from_path, 'utf-8'),
      );

      const unit = json.unit ?? 'bit';

      if (unit !== 'bit' && unit !== 'byte')
        throw new Error(
          "You can only use 'bit' or 'byte' as a unit for your speed-test results",
        );

      result = {
        speedDown: json.speedDown * (unit === 'bit' ? 1 : 8),
        speedUp: json.speedUp * (unit === 'bit' ? 1 : 8),
        publicIp: CONFIG.network.labels.public_ip ? json.publicIp : undefined,
      };
    } else if (
      CONFIG.network.speed_test.accept_ookla_eula &&
      (await commandExists('speedtest'))
    ) {
      usedRunner = 'ookla';
      const { stdout } = await exec(
        'speedtest --accept-license --accept-gdpr -f json',
      );
      const json = JSON.parse(stdout);

      result = {
        speedDown: json.download.bandwidth * 8,
        speedUp: json.upload.bandwidth * 8,
        publicIp: CONFIG.network.labels.public_ip
          ? json.interface.externalIp
          : undefined,
      };
    } else if (await commandExists('speedtest-cli')) {
      usedRunner = 'speedtest-cli';
      const { stdout } = await exec('speedtest-cli --json --secure');
      const json = JSON.parse(stdout);

      result = {
        speedDown: json.download,
        speedUp: json.upload,
        publicIp: CONFIG.network.labels.public_ip ? json.client.ip : undefined,
      };
    } else {
      throw new Error(dedent`
        There is no speedtest module installed - please use one of the following:
        - speedtest: https://www.speedtest.net/apps/cli
        - speedtest-cli: https://github.com/sivel/speedtest-cli

        Or alternatively, provide a local file with speedtest results,
        using the network.speed_test.from_path option.
  
        For more help on how to setup dashdot, look here:
        https://getdashdot.com/docs/installation/from-source
      `);
    }

    if (printResult) {
      const seconds = ((Date.now() - startMsSinceEpoch) / 1000).toFixed(0);
      log.success(
        `Speed test finished ${c.dim(`(${usedRunner}, ${seconds}s)`)}: ` +
          `${c.green('↓')} ${c.value(formatBits(result.speedDown ?? 0))}  ` +
          `${c.blue('↑')} ${c.value(formatBits(result.speedUp ?? 0))}`,
      );
    }

    result.lastSpeedTest = startMsSinceEpoch;

    return result;
  },
};
