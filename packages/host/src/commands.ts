import { exec } from 'node:child_process';
import { existsSync, readlinkSync } from 'node:fs';
import { mkdtemp, readFile, readlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { c, createLogger, type Logger } from '@dashdot/log';
import { fromHost, HOST_ROOT, resolveHostPath } from './paths';
import { RUNTIME } from './runtime';

const execP = promisify(exec);

/**
 * Whether the container shares the PID namespace of the host (`pid: host`),
 * so that its own PID 1 is the host's init process. Otherwise, PID 1 is the
 * entrypoint of the container, which is in the container's mount namespace.
 */
const sharesHostPids = (): boolean => {
  try {
    return readlinkSync('/proc/1/ns/mnt') !== readlinkSync('/proc/self/ns/mnt');
  } catch {
    // The namespaces of the host's init can only be read as root
    return false;
  }
};

/**
 * The `/proc` of the host: the container's own with `pid: host`, otherwise
 * the one in `/mnt/host` (from the `/:/mnt/host:ro` volume)
 */
export const HOST_PROC =
  !RUNTIME.running_in_docker || sharesHostPids()
    ? '/proc'
    : `${HOST_ROOT}/proc`;

// The namespaces of the host's init process
export const HOST_NAMESPACES = {
  mount: `${HOST_PROC}/1/ns/mnt`,
  net: `${HOST_PROC}/1/ns/net`,
};

/** Whether the container uses the network of the host (`network_mode: host`) */
export const usesHostNetwork = async (): Promise<boolean | undefined> => {
  return Promise.all([
    readlink('/proc/self/ns/net'),
    readlink(HOST_NAMESPACES.net),
  ])
    .then(([own, host]) => own === host)
    .catch(() => undefined);
};

/**
 * Prefixes a shell command, so that it runs in the given namespace of the
 * host. Needs a privileged container that runs as root.
 */
export const onHost = (
  namespace: keyof typeof HOST_NAMESPACES,
  command: string,
): string =>
  `nsenter --${namespace}=${HOST_NAMESPACES[namespace]} -- ${command}`;

// The commands systeminformation runs to read the drives. The file systems
// and their usage are read from the host's mounts directly (see `fsSize`).
// Without lsblk, the commands are not run on the host at all, as the drives
// would not fit together with the mounts.
const REQUIRED_COMMANDS = ['lsblk'];
const OPTIONAL_COMMANDS = ['zfs', 'zpool', 'mdadm'];

let canEnterHostMounts = false;
let usingHostCommands = false;

/**
 * Reads a file of the host: through the host's mount namespace if possible,
 * otherwise through `/mnt/host`.
 */
export const readHostFile = async (path: string): Promise<string> => {
  if (canEnterHostMounts) {
    const { stdout } = await execP(onHost('mount', `cat ${path}`));
    return stdout;
  }
  return readFile(await resolveHostPath(path), 'utf8');
};

/**
 * Converts a mount point on the host to the one systeminformation reports:
 * the host path itself if the commands run on the host, otherwise the path
 * inside of `/mnt/host`.
 */
export const fromHostMount = (path: string): string =>
  usingHostCommands ? path : fromHost(path);

/** Whether the drives and mounts are read from the host itself */
export const usingHostMounts = (): boolean => usingHostCommands;

/** Returns the paths of the commands that exist on the host, by name */
const findHostCommands = async (
  commands: string[],
): Promise<Record<string, string>> => {
  const { stdout } = await execP(
    onHost(
      'mount',
      `/bin/sh -c 'for c in ${commands.join(' ')}; do command -v "$c" || true; done'`,
    ),
  );

  const paths = stdout.split('\n').filter((p) => p.startsWith('/'));
  return Object.fromEntries(
    commands.flatMap((command) => {
      const path = paths.find((p) => p.endsWith(`/${command}`));
      return path ? [[command, path]] : [];
    }),
  );
};

const warnStorageFallback = (log: Logger, reason: string, fix = '') => {
  if (!existsSync(HOST_ROOT)) {
    log.warn(
      `The drives of the host cannot be read, because ${reason}, and ` +
        `${c.value(HOST_ROOT)} is not mounted either.${fix ? `\n${fix}` : ''}`,
    );
    return;
  }

  log.warn(
    `Reading storage info through ${c.value(HOST_ROOT)}, because ${reason}.\n` +
      'Drives whose file system is also mounted as a volume into the container ' +
      `(e.g. the ./config folder) may show no usage.${fix ? `\n${fix}` : ''}`,
  );
};

/**
 * In Docker, the container does not see the host's mounts (or only through
 * `/mnt/host`, where other volumes from the same file system can hide them in
 * `df`). So the file systems are read from the host's mounts directly (see
 * `fsSize`), and the commands systeminformation uses for the drives are
 * replaced with wrappers that run the host's own commands in the host's mount
 * namespace.
 *
 * This needs a privileged container that runs as root. Otherwise, the
 * commands of the container are used as before, and a warning explains the
 * limits of that. What happens is logged with `log`.
 */
export const setupHostCommands = async (
  log: Logger = createLogger('storage'),
): Promise<void> => {
  if (!RUNTIME.running_in_docker) return;

  let commands: Record<string, string>;
  try {
    commands = await findHostCommands([
      ...REQUIRED_COMMANDS,
      ...OPTIONAL_COMMANDS,
    ]);
  } catch (e) {
    const error = (e as { stderr?: string }).stderr?.trim();
    warnStorageFallback(
      log,
      process.getuid?.() !== 0
        ? 'the container runs as a non-root user'
        : !existsSync(HOST_NAMESPACES.mount)
          ? `the host's processes are not visible (${c.value('pid: host')} is not set)`
          : `the host's mount namespace cannot be entered (${error})`,
      `For full support, run the container as root, with ${c.value('privileged: true')} and ${c.value('pid: host')}.`,
    );
    return;
  }
  canEnterHostMounts = true;

  const missing = REQUIRED_COMMANDS.filter((command) => !commands[command]);
  if (missing.length > 0) {
    warnStorageFallback(
      log,
      `${missing.join(' and ')} cannot be found on the host`,
    );
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), 'dashdot-host-commands-'));
  for (const [command, hostPath] of Object.entries(commands)) {
    await writeFile(
      join(dir, command),
      `#!/bin/sh\nexec ${onHost('mount', hostPath)} "$@"\n`,
      { mode: 0o755 },
    );
  }
  process.env.PATH = `${dir}:${process.env.PATH}`;
  usingHostCommands = true;

  log.success(
    `Reading storage info through the host's mount namespace (running ${Object.values(
      commands,
    )
      .map((command) => c.value(command))
      .join(', ')} on the host)`,
  );
};
