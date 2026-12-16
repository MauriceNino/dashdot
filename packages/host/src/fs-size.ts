import { exec } from 'node:child_process';
import { readFile, stat, statfs } from 'node:fs/promises';
import { promisify } from 'node:util';
import * as si from 'systeminformation';
import type { FsSizeData } from 'systeminformation/common/types';
import { HOST_PROC, onHost, usingHostMounts } from './commands';

const execP = promisify(exec);

/**
 * The file system usage of the host, for containers that can enter its
 * namespaces (see `setupHostCommands`).
 *
 * This is a copy of the Linux implementation of `fsSize` in systeminformation
 * 6.0.2 (`dist/linux/fs-size.js`), which reads `/proc/mounts` and `statfs`
 * of the mounts. systeminformation itself would only see the mounts of the
 * container, and there is no option to change that. So this copy differs only
 * in the four places listed under "Host changes" below.
 *
 * HOW TO UPDATE THIS FILE after upgrading systeminformation
 *
 * 1. Get the old and the new version of the original file and diff them:
 *
 *      npm pack systeminformation@<old> systeminformation@<new>
 *      mkdir old new
 *      tar xzf systeminformation-<old>.tgz -C old
 *      tar xzf systeminformation-<new>.tgz -C new
 *      diff old/package/dist/linux/fs-size.js new/package/dist/linux/fs-size.js
 *
 *    Also diff `dist/common/filesys.js` (only `zfsDatasets`), and check if
 *    `fsSize` in `dist/fs-size.js` still calls the Linux function the same way.
 *    Work in an empty temp directory, not in the repository.
 *
 * 2. If there is no difference, only change the version above.
 *
 * 3. Otherwise port each changed line into this file by hand (do not paste
 *    the file, as it is compiled CommonJS and this one is typed). Mapping:
 *
 *    - `linuxFsSize`, `fsSize` (the part for `LINUX`) -> `linuxFsSize`,
 *      `hostFsSize`
 *    - `filterFsLines`, `parseNixFsSize` (only the `withType` branches) ->
 *      the same names. The macOS/BSD branches are left out on purpose.
 *    - `applyZfsUsage` -> `applyZfsUsage`
 *    - `zfsDatasets` from `common/filesys.js` -> `zfsDatasets`
 *    - `isLinuxTmpFs`, `statfsSafeTypes`, `unescapeMount`, `matchesDrives`
 *      -> the same names (keep `statfsSafeTypes` in sync with the original,
 *      as it decides when the `df` fallback is used)
 *    - `toInt`, `readFileLines` are small copies of internal helpers
 *
 * 4. Re-apply the "Host changes". Search for them in the new original and
 *    make sure that each one still exists here, also if new code was added:
 *
 *    a. Mount table: wherever the original reads `/proc/mounts`, read
 *       `HOST_MOUNTS()` instead (currently twice: `linuxFsSize` and
 *       `hostFsSize`). Do not use `/proc/self/mounts`, this is the one of
 *       the container.
 *    b. File access: wherever the original accesses a mount point (`statfs`,
 *       `stat`, or anything new like `access`/`readdir`), wrap the path in
 *       `inHost(...)`. The mount points in the table are paths on the host,
 *       so without this the container's own paths would be read.
 *    c. Commands: wherever the original runs a command (`df`, `zfs list`,
 *       or any new one), run it on the host with
 *       `execP(onHost('mount', ...))`. If it is a new command, also add it to
 *       `OPTIONAL_COMMANDS` in `commands.ts`, if it is not called by name
 *       there already (`REQUIRED_COMMANDS` only has `lsblk`).
 *    d. Other files that are read (e.g. `/proc/mounts` for new features,
 *       `/sys/...`): read them from the host with
 *       `${HOST_PROC}/1/root/...` or `readHostFile`.
 *
 * 5. Check the result:
 *
 *    - `yarn types:check` and `yarn test`
 *    - Temporarily point `HOST_MOUNTS` at `/proc/self/mounts` and `inHost` at
 *      the identity function, export `hostFsSize` and run it on a machine to
 *      compare it with `si.fsSize()` (the output must match, apart from the
 *      `rw` flag order and de-duplication details).
 *    - Run `yarn dev:docker` and check the storage report in the log. Also
 *      check the `df` fallback, e.g. with an NFS or FUSE mount of non-zero
 *      size, as every file system type outside of `statfsSafeTypes` uses it.
 *
 * Also check the other storage functions of systeminformation that the
 * server uses (`blockDevices`, `diskLayout`). Those are not copied, but run
 * the host's commands through the wrappers of `setupHostCommands`, so new
 * commands they call (like `zpool`) need to be added to its command lists.
 */

const HOST_MOUNTS = () => `${HOST_PROC}/1/mounts`;
const inHost = (mount: string) => `${HOST_PROC}/1/root${mount}`;

const toInt = (value: string) => Number.parseInt(value, 10) || 0;

const readFileLines = async (path: string): Promise<string[]> =>
  (await readFile(path, 'utf8').catch(() => ''))
    .split('\n')
    .filter((line) => line.length > 0);

const isLinuxTmpFs = (fs: string) => {
  const linuxTmpFileSystems = [
    'rootfs',
    'unionfs',
    'squashfs',
    'cramfs',
    'initrd',
    'initramfs',
    'devtmpfs',
    'tmpfs',
    'udev',
    'devfs',
    'specfs',
    'type',
    'appimaged',
  ];
  return linuxTmpFileSystems.some((linuxFs) =>
    fs.toLowerCase().includes(linuxFs),
  );
};

const unescapeMount = (value: string) =>
  value.replace(/\\(\d{3})/g, (_, octal) =>
    String.fromCharCode(Number.parseInt(octal, 8)),
  );

const statfsSafeTypes = [
  'bcachefs',
  'btrfs',
  'erofs',
  'exfat',
  'ext2',
  'ext3',
  'ext4',
  'efivarfs',
  'f2fs',
  'gfs2',
  'hfs',
  'hfsplus',
  'iso9660',
  'jffs2',
  'jfs',
  'msdos',
  'nilfs2',
  'ntfs',
  'ntfs3',
  'ocfs2',
  'overlay',
  'reiserfs',
  'tmpfs',
  'ubifs',
  'udf',
  'vfat',
  'xfs',
  'zfs',
];

type Drives = string[];
type Item = { dev: number; entry: FsSizeData; trusted: boolean };

const matchesDrives = (fs: string, mount: string, drives: Drives) => {
  if (!drives.length) return true;
  return drives.some(
    (drive) =>
      fs.toLowerCase().includes(drive.toLowerCase()) ||
      mount.toLowerCase().includes(drive.toLowerCase()),
  );
};

const linuxFsSize = async (
  osMounts: Record<string, boolean>,
  drives: Drives,
): Promise<FsSizeData[] | null> => {
  const data: Item[] = [];
  const mounts = await readFileLines(HOST_MOUNTS());
  if (!mounts.length) return null;

  const osMountsKnown = Object.keys(osMounts).length > 0;

  for (const line of mounts) {
    const parts = line.split(' ');
    if (parts.length < 4) continue;

    const fs = unescapeMount(parts[0] as string);
    const mount = unescapeMount(parts[1] as string);
    const type = parts[2] as string;

    if (type === 'squashfs') continue;
    if (
      !(
        fs.startsWith('/') ||
        mount === '/' ||
        fs.indexOf('/') > 0 ||
        fs.indexOf(':') === 1 ||
        !isLinuxTmpFs(type)
      )
    ) {
      continue;
    }

    try {
      const [stats, { dev }] = await Promise.all([
        statfs(inHost(mount)),
        stat(inHost(mount)),
      ]);
      const rawSize = stats.blocks * stats.bsize;
      if (!rawSize) continue;

      const used = (stats.blocks - stats.bfree) * stats.bsize;
      const available = stats.bavail * stats.bsize;
      const size = type === 'btrfs' ? used + available : rawSize;
      const item: Item = {
        dev,
        entry: {
          fs,
          type,
          size,
          used,
          available,
          use: Number.parseFloat(
            (100.0 * (used / (used + available))).toFixed(2),
          ),
          mount,
          rw: osMountsKnown ? osMounts[fs] || false : null,
        },
        trusted: statfsSafeTypes.includes(type),
      };

      const duplicate = data.findIndex((el) => el.dev === dev);
      if (duplicate >= 0) {
        if ((data[duplicate] as Item).entry.mount.length > mount.length) {
          data[duplicate] = item;
        }
        continue;
      }
      data.push(item);
    } catch {}
  }

  if (!data.length) return null;

  const requested = data.filter((item) =>
    matchesDrives(item.entry.fs, item.entry.mount, drives),
  );
  if (requested.some((item) => !item.trusted)) return null;

  return requested.map((item) => item.entry);
};

const filterFsLines = (stdout: string) => {
  const lines = stdout.toString().split('\n');
  lines.shift();
  if (stdout.toString().toLowerCase().includes('filesystem')) {
    let removeLines = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]?.toLowerCase().startsWith('filesystem')) removeLines = i;
    }
    for (let i = 0; i < removeLines; i++) lines.shift();
  }
  return lines;
};

const dfLineWithType =
  /^(.+?)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(?:\d+%|-)\s+(.+)$/;

const parseNixFsSize = (
  osMounts: Record<string, boolean>,
  lines: string[],
): FsSizeData[] => {
  const data: FsSizeData[] = [];
  for (const line of lines) {
    const match = line.trim().match(dfLineWithType);
    if (!match) continue;

    const fs = (match[1] as string).trim();
    const fsType = match[2] as string;
    const mount = (match[6] as string).trim();
    if (
      fs.startsWith('/') ||
      mount === '/' ||
      fs.indexOf('/') > 0 ||
      fs.indexOf(':') === 1 ||
      !isLinuxTmpFs(fsType)
    ) {
      const used = toInt(match[4] as string) * 1024;
      const available = toInt(match[5] as string) * 1024;
      const size =
        fsType === 'btrfs'
          ? used + available
          : toInt(match[3] as string) * 1024;
      const use = Number.parseFloat(
        (100.0 * (used / (used + available))).toFixed(2),
      );
      const rw =
        Object.keys(osMounts).length > 0 ? osMounts[fs] || false : null;

      if (
        !data.find(
          (el) => el.fs === fs && el.type === fsType && el.mount === mount,
        )
      ) {
        data.push({ fs, type: fsType, size, used, available, use, mount, rw });
      }
    }
  }
  return data;
};

const zfsDatasets = async () => {
  const byMount = new Map<string, { used: number; available: number }>();
  const byName = new Map<string, { used: number; available: number }>();

  let stdout = '';
  try {
    ({ stdout } = await execP(
      onHost('mount', 'zfs list -H -p -o name,used,avail,mountpoint'),
      { maxBuffer: 1024 * 102400, timeout: 5000 },
    ));
  } catch {
    return { byMount, byName };
  }

  for (const line of stdout.toString().split('\n')) {
    const parts = line.split('\t');
    if (parts.length < 4) continue;

    const entry = {
      used: toInt(parts[1] as string),
      available: toInt(parts[2] as string),
    };
    const mount = (parts[3] as string).trim();
    byName.set(parts[0] as string, entry);
    if (mount.startsWith('/') && !byMount.has(mount)) {
      byMount.set(mount, entry);
    }
  }
  return { byMount, byName };
};

const applyZfsUsage = async (data: FsSizeData[]) => {
  if (!data.some((item) => item.type === 'zfs')) return data;

  const { byMount, byName } = await zfsDatasets();
  for (const item of data) {
    if (item.type !== 'zfs') continue;

    const dataset = byName.get(item.fs) || byMount.get(item.mount);
    if (!dataset || !(dataset.used + dataset.available)) continue;

    item.used = dataset.used;
    item.available = dataset.available;
    item.size = dataset.used + dataset.available;
    item.use = Number.parseFloat(
      ((100.0 * dataset.used) / item.size).toFixed(2),
    );
  }
  return data;
};

const hostFsSize = async (): Promise<FsSizeData[]> => {
  const drives: Drives = [];
  const osMounts: Record<string, boolean> = Object.create(null);

  for (const line of await readFileLines(HOST_MOUNTS())) {
    if (!line.startsWith('/')) continue;

    const fs = unescapeMount(line.split(' ')[0] as string);
    osMounts[fs] = osMounts[fs] || false;
    if (!line.includes('/snap/')) {
      osMounts[fs] =
        line.toLowerCase().includes('rw,') ||
        line.toLowerCase().includes(' rw ');
    }
  }

  const linuxData = await linuxFsSize(osMounts, drives);
  if (linuxData) return applyZfsUsage(linuxData);

  const run = async (cmd: string) =>
    execP(onHost('mount', `/bin/sh -c '${cmd}'`), {
      maxBuffer: 1024 * 102400,
    }).catch((e: { stdout?: string; stderr?: string }) => ({
      stdout: e.stdout ?? '',
      stderr: e.stderr || 'failed',
    }));

  let { stdout, stderr } = await run(
    'export LC_ALL=C.UTF-8; df -kPTx squashfs; unset LC_ALL',
  );
  if (stderr) {
    ({ stdout } = await run('df -kPT 2>/dev/null'));
  }
  return applyZfsUsage(parseNixFsSize(osMounts, filterFsLines(stdout)));
};

/**
 * The file systems and their usage. Reads the ones of the host if the
 * container can enter its namespaces, and uses systeminformation otherwise.
 */
export const fsSize = async (): Promise<FsSizeData[]> =>
  usingHostMounts() ? hostFsSize() : si.fsSize();
