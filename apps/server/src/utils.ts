import { lstat, readlink } from 'node:fs/promises';
import os from 'node:os';
import path, { join } from 'node:path';
import { RUNTIME } from './config';

export const fromHost = (path: string): string => {
  const dockerMountPoint = '/mnt/host';
  if (!RUNTIME.running_in_docker) return path;
  if (path.startsWith(dockerMountPoint)) return path;
  const pathInDocker =
    path === '/' ? dockerMountPoint : join(dockerMountPoint, path);
  return pathInDocker;
};

/**
 * The inverse of `fromHost`: converts a path inside the Docker container to
 * the path on the host (e.g. `/mnt/host/boot` -> `/boot`).
 */
export const toHostPath = (path: string): string => {
  const dockerMountPoint = '/mnt/host';
  if (!RUNTIME.running_in_docker) return path;
  if (path === dockerMountPoint) return '/';
  if (path.startsWith(`${dockerMountPoint}/`)) {
    return path.slice(dockerMountPoint.length);
  }
  return path;
};

export const PLATFORM_IS_WINDOWS = os.platform() === 'win32';

/**
 * Whether `name` is the given device or one of its partitions (e.g. `sda1`
 * for `sda`, `nvme0n1p2` for `nvme0n1`, but not `sdaa` for `sda`). Works with
 * paths too (e.g. `/dev/sda1`).
 */
export const isDeviceOrPartition = (name: string, device: string): boolean => {
  if (name === device) return true;
  if (!name.startsWith(device)) return false;
  // Devices ending with a number use a `p` before the partition number
  const suffix = /\d$/.test(device) ? /^p\d+$/ : /^\d+$/;
  return suffix.test(name.slice(device.length));
};

/**
 * Converts a path on the host to the matching path inside of `/mnt/host`,
 * following symlinks so that absolute link targets also stay inside of it.
 */
export const resolveHostPath = async (hostPath: string): Promise<string> => {
  const parts = hostPath.split('/').filter(Boolean);
  let resolved = '/';
  let hops = 0;

  while (parts.length > 0) {
    const next = path.posix.join(resolved, parts.shift() as string);

    if (!(await lstat(fromHost(next))).isSymbolicLink()) {
      resolved = next;
      continue;
    }

    if (++hops > 40) throw new Error(`Too many symlinks in ${hostPath}`);

    const target = await readlink(fromHost(next));
    if (path.posix.isAbsolute(target)) resolved = '/';
    parts.unshift(...target.split('/').filter(Boolean));
  }

  return fromHost(resolved);
};
