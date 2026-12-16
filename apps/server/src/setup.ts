import { exec as exaca } from 'node:child_process';
import * as fs from 'node:fs';
import { promisify } from 'node:util';
import { HOST_ROOT, onHost, RUNTIME, usesHostNetwork } from '@dashdot/host';
import { c, createLogger } from '@dashdot/log';
import * as si from 'systeminformation';
import { CONFIG } from './config';
import { PLATFORM_IS_WINDOWS } from './utils';

const exec = promisify(exaca);
const log = createLogger('network');

/**
 * The folder with the network interfaces of the host. In Docker, the
 * container's own `/sys` only shows them with `network_mode: host`, otherwise
 * they are read through `/mnt/host` if it is mounted (or the host's sysfs is
 * mounted below, in `setupIfacePath`).
 */
const getNetPath = async (): Promise<string | undefined> => {
  if (!RUNTIME.running_in_docker) return '/sys/class/net/';
  if (fs.existsSync(`${HOST_ROOT}/sys/class/net/`)) {
    return `${HOST_ROOT}/sys/class/net/`;
  }
  return (await usesHostNetwork()) ? '/sys/class/net/' : undefined;
};
const NET_PATH_INTERNAL = '/internal_mnt/host_sys/class/net/';

export let NET_INTERFACE_PATH: string;

const getDefaultIface = async (): Promise<string | undefined> => {
  if (CONFIG.network.use_interface != null) {
    return CONFIG.network.use_interface;
  }

  try {
    let ifaceStr: string;
    if (RUNTIME.running_in_docker) {
      const { stdout } = await exec(
        `${onHost('net', 'route')} | grep default | awk '{print $8}'`,
      );
      ifaceStr = stdout;
    } else {
      const { stdout } = await exec(`route | grep default | awk '{print $8}'`);
      ifaceStr = stdout;
    }

    const ifaces = ifaceStr.split('\n').filter((i) => i !== '');
    const iface = ifaces[0]?.trim();

    if (ifaces.length > 1) {
      log.warn(
        `Multiple default network interfaces found (${ifaces
          .map((i) => c.value(i))
          .join(', ')}), using ${c.value(iface ?? '')}.\n` +
          'Set network.use_interface to choose a different one.',
      );
    }
    return iface;
  } catch (e) {
    log.warn('Could not detect the default network interface:', e);
    return undefined;
  }
};

const setupIfacePath = async (defaultIface: string) => {
  const netPath = await getNetPath();
  if (netPath && fs.existsSync(`${netPath}${defaultIface}`)) {
    NET_INTERFACE_PATH = `${netPath}${defaultIface}`;
    log.success(`Using network interface ${c.value(defaultIface)}`);
  } else if (RUNTIME.running_in_docker) {
    const mountpoint = `${NET_PATH_INTERNAL}${defaultIface}`;
    await exec(`mkdir -p /internal_mnt/host_sys/`);
    await exec(
      `mountpoint -q /internal_mnt/host_sys || ${onHost('net', 'mount -t sysfs nodevice /internal_mnt/host_sys')}`,
    );

    if (fs.existsSync(mountpoint)) {
      NET_INTERFACE_PATH = mountpoint;
      log.success(
        `Using network interface ${c.value(defaultIface)} ${c.dim("(through the host's sysfs)")}`,
      );
    } else {
      log.warn(
        `Could not mount the sysfs of network interface ${c.value(defaultIface)}`,
      );
    }
  } else {
    log.warn(`Network interface ${c.value(defaultIface)} not found`);
  }
};

export const setupNetworking = async () => {
  const iface = await getDefaultIface();
  if (iface) {
    await setupIfacePath(iface);
  }

  if (!NET_INTERFACE_PATH) {
    log.info(
      'Reading network stats of the default interface through systeminformation',
    );
  }
};

export const setupHostSpecific = async () => {
  if (PLATFORM_IS_WINDOWS) {
    createLogger('server').info('Starting persistent PowerShell');
    si.powerShellStart();
  }
};

export const tearDownHostSpecific = () => {
  if (PLATFORM_IS_WINDOWS) {
    createLogger('server').info('Releasing persistent PowerShell');
    si.powerShellRelease();
  }
};
