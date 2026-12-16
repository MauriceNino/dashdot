import { lstat, readlink } from 'node:fs/promises';
import path, { join } from 'node:path';
import { RUNTIME } from './runtime';

/** The root of the host in the container, mounted with `HOST_ROOT_VOLUME` */
export const HOST_ROOT = '/mnt/host';

/** The Docker volume that mounts the root of the host to `HOST_ROOT` */
export const HOST_ROOT_VOLUME = `/:${HOST_ROOT}:ro`;

export const fromHost = (path: string): string => {
  if (!RUNTIME.running_in_docker) return path;
  if (path.startsWith(HOST_ROOT)) return path;
  const pathInDocker = path === '/' ? HOST_ROOT : join(HOST_ROOT, path);
  return pathInDocker;
};

/**
 * The inverse of `fromHost`: converts a path inside the Docker container to
 * the path on the host (e.g. `/mnt/host/boot` -> `/boot`).
 */
export const toHostPath = (path: string): string => {
  if (!RUNTIME.running_in_docker) return path;
  if (path === HOST_ROOT) return '/';
  if (path.startsWith(`${HOST_ROOT}/`)) {
    return path.slice(HOST_ROOT.length);
  }
  return path;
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
