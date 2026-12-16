import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { OsInfo } from '@dashdot/common';
import { RUNTIME, readHostFile } from '@dashdot/host';
import { createLogger } from '@dashdot/log';
import * as si from 'systeminformation';
import type { OsData } from 'systeminformation/common/types';

const execp = promisify(exec);

const parseOsRelease = (content: string): Record<string, string> =>
  Object.fromEntries(
    content
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => {
        const index = line.indexOf('=');
        const key = line.slice(0, index).trim();
        const value = line.slice(index + 1).trim();
        return [key, value.replace(/^["']|["']$/g, '')];
      }),
  );

const readHostOsRelease = async (): Promise<Record<string, string>> => {
  for (const file of ['/etc/os-release', '/usr/lib/os-release']) {
    try {
      return parseOsRelease(await readHostFile(file));
    } catch {
      // Try the next file
    }
  }
  throw new Error('No os-release file found on the host');
};

// systeminformation reads the OS files of the container, so in Docker the
// values that describe the distribution are read from the host instead.
// Mirrors how systeminformation derives them from os-release.
const getHostOsInfo = async (): Promise<
  Pick<OsData, 'distro' | 'release' | 'build'>
> => {
  const osRelease = await readHostOsRelease();
  const distro = osRelease.NAME || 'unknown';

  // e.g. "24.04.1 LTS (Noble Numbat)" -> "24.04.1 LTS"
  const version = osRelease.PRETTY_NAME?.startsWith(`${distro} `)
    ? osRelease.PRETTY_NAME.slice(distro.length + 1)
    : osRelease.VERSION || '';
  const release = version.replace(/\(.*$/, '').trim();

  return {
    distro,
    release: release || osRelease.VERSION_ID || 'unknown',
    build: osRelease.BUILD_ID || '',
  };
};

export default {
  static: async (): Promise<OsInfo> => {
    const osInfo = await si.osInfo();

    if (RUNTIME.running_in_docker) {
      try {
        Object.assign(osInfo, await getHostOsInfo());
      } catch (err) {
        createLogger('server').warn(
          'Could not read the OS info of the host:',
          err,
        );
      }
    }

    const buildInfo = JSON.parse(
      (await execp('cat version.json')
        .then(({ stdout }) => stdout)
        .catch(() => undefined)) ?? '{}',
    );
    const gitHash = await execp('git log -1 --format="%H"')
      .then(({ stdout }) => stdout.trim())
      .catch(() => undefined);
    const dash_version = buildInfo.version ?? 'unknown';
    const dash_buildhash = buildInfo.buildhash ?? gitHash;

    return {
      arch: osInfo.arch,
      distro: osInfo.distro,
      kernel: osInfo.kernel,
      platform: osInfo.platform,
      release:
        osInfo.release === 'unknown'
          ? osInfo.build || 'unknown'
          : osInfo.release,
      uptime: 0,
      dash_version,
      dash_buildhash,
    };
  },
};
