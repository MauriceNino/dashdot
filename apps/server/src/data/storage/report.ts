import { RaidType, type StorageInfo } from '@dashdot/common';
import { fromHostMount, fsSize } from '@dashdot/host';
import { c, createLogger, formatBytes, table } from '@dashdot/log';
import * as si from 'systeminformation';
import type { FsSizeData } from 'systeminformation/common/types';
import { CONFIG } from '../../config';
import { PLATFORM_IS_WINDOWS } from '../../utils';
import { DynamicStorageMapper, isIgnoredFsType } from './dynamic';

type Entry = StorageInfo[number];

const log = createLogger('storage');

const RAID_NAMES: Record<RaidType, string> = {
  [RaidType.ZERO]: 'RAID 0',
  [RaidType.ONE]: 'RAID 1',
  [RaidType.FIVE]: 'RAID 5',
  [RaidType.SIX]: 'RAID 6',
  [RaidType.TEN]: 'RAID 10',
  [RaidType.OTHER]: 'RAID',
};

const describeEntry = (entry: Entry): string => {
  const size = formatBytes(entry.size);
  if (entry.raidName != null) {
    const type = RAID_NAMES[entry.raidType ?? RaidType.OTHER];
    const label =
      entry.raidLabel && entry.raidLabel !== entry.raidName
        ? ` "${entry.raidLabel}"`
        : '';
    return (
      `${c.bold(c.value(entry.raidName))}${label}  ` +
      c.dim(
        `${type} · ${size} · drives: ${entry.disks.map((d) => d.device).join(', ')}`,
      )
    );
  }

  const disk = entry.disks[0];
  const kind = entry.virtual ? 'virtual' : disk?.type;
  return (
    `${c.bold(c.value(disk?.device ?? '?'))}  ` +
    c.dim([disk?.brand, kind, size].filter(Boolean).join(' · '))
  );
};

// The mount as it can be configured in `mounts`
const mountRow = (size: FsSizeData, note = ''): string[] => [
  c.value(size.mount),
  size.type || '-',
  c.dim(size.fs || '-'),
  `${formatBytes(size.used)} / ${formatBytes(size.size)}`,
  note,
];

/** Why a mount does not count towards any of the drives */
const getUncountedReason = (
  size: FsSizeData,
  counted: FsSizeData[],
): string => {
  if (isIgnoredFsType(size.type)) {
    return `ignored file system type (${size.type})`;
  }
  const sameFs = counted.find((s) => s.fs !== '' && s.fs === size.fs);
  if (sameFs) {
    return `same file system as ${sameFs.mount}, counted once`;
  }
  return 'not part of any shown drive';
};

/**
 * Logs the shown drives with the mounts that count towards their usage, and
 * all other mounts that are visible, so that missing or wrong usage can be
 * understood from the log.
 */
export const logStorageReport = async (layout: StorageInfo) => {
  const [sizes, blocks] = await Promise.all([fsSize(), si.blockDevices()]);
  const mapper = new DynamicStorageMapper(
    PLATFORM_IS_WINDOWS,
    layout,
    blocks,
    sizes,
  );

  const lines: string[] = [];
  const problems: string[] = [];
  const counted = new Set<FsSizeData>();

  for (const entry of layout) {
    const { source, sizes: entrySizes } = mapper.getEntryMounts(entry);
    const id = entry.raidName ?? entry.disks[0]?.device ?? '?';
    lines.push(describeEntry(entry));

    for (const size of entrySizes) counted.add(size);

    if (entrySizes.length > 0) {
      const rows = entrySizes.map((size) => {
        const [mount = '', ...rest] = mountRow(size, c.dim(source));
        return [`${c.green('✔')} ${mount}`, ...rest];
      });
      lines.push(...table(rows).map((line) => `  ${line}`));
    } else if (source === 'configured' && entry.mounts?.length === 0) {
      lines.push(`  ${c.dim('no mounts configured, usage is not shown')}`);
    } else if (source === 'configured') {
      const message = `None of the configured mounts were found: ${(entry.mounts ?? []).join(', ')}`;
      lines.push(`  ${c.yellow(`▲ ${message}`)}`);
      problems.push(`${id}: ${message}`);
    } else {
      const message =
        'No mounts found, so the usage is unknown. Set its mounts in storage.devices';
      lines.push(`  ${c.yellow(`▲ ${message}`)}`);
      problems.push(`${id}: no mounts found`);
    }
  }

  log.info(
    layout.length > 0
      ? 'Shown drives and the mounts that count towards their usage:'
      : 'No drives are shown.',
  );
  log.details(lines);

  const disabled = CONFIG.storage.devices.filter((d) => !d.enabled);
  if (disabled.length > 0) {
    log.info(
      `Hidden drives (disabled in storage.devices): ${disabled
        .map((d) => c.value(d.id))
        .join(', ')}`,
    );
  }

  // In Docker, the mounts of the host (in /mnt/host, or all of them if
  // the host's mounts are read directly) and of the container itself are listed separately
  const isHostMount = (size: FsSizeData) =>
    PLATFORM_IS_WINDOWS || size.mount.startsWith(fromHostMount('/'));
  const others = sizes.filter(
    (size) => size.mount !== '' && !counted.has(size) && isHostMount(size),
  );
  const containerMounts = sizes.filter(
    (size) => !counted.has(size) && !isHostMount(size),
  );
  const countedList = [...counted];

  if (others.length > 0) {
    log.info('Other mounts on the host (not counted towards any drive):');
    log.details(
      table(
        others
          .sort((a, b) => a.mount.localeCompare(b.mount))
          .map((size) =>
            mountRow(size, c.dim(getUncountedReason(size, countedList))),
          ),
      ),
    );
  } else {
    log.info('No other mounts found on the host.');
  }
  if (containerMounts.length > 0) {
    log.info('Mounts of the container itself (not counted towards any drive):');
    log.details(
      table(
        containerMounts
          .sort((a, b) => a.mount.localeCompare(b.mount))
          .map((size) => [
            c.value(size.mount || '-'),
            size.type || '-',
            c.dim(size.fs || '-'),
            `${formatBytes(size.used)} / ${formatBytes(size.size)}`,
          ]),
      ),
    );
  }

  if (problems.length > 0) {
    log.warn(
      `Some drives have no usage info:\n${problems.map((p) => `- ${p}`).join('\n')}\n` +
        'See https://getdashdot.com/docs/configuration/storage',
    );
  }
};
