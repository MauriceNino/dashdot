import { RaidType, type StorageInfo, sumUp } from '@dashdot/common';
import {
  type Config,
  findEntry,
  isSameId,
  RAID_TYPES,
  type RaidTypeName,
  type StorageDeviceConfig,
  type StorageRaidConfig,
} from '@dashdot/config';
import { splitPair, toNumber } from '@dashdot/config-loader';
import { fsSize } from '@dashdot/host';
import { formatBytes } from '@dashdot/log';
import * as si from 'systeminformation';
import type {
  DiskLayoutData,
  FsBlockDevicesData,
  FsSizeData,
} from 'systeminformation/common/types';
import { CONFIG, CONFIG_META } from '../../config';
import { syncDevices } from '../../config/devices';
import { isDeviceOrPartition, PLATFORM_IS_WINDOWS } from '../../utils';
import { getSizesForMounts } from './dynamic';

const getDiskBlocks = (blocks: FsBlockDevicesData[]) =>
  blocks.filter(
    (block) =>
      block.type === 'disk' && block.size > 0 && !/^zram\d+$/.test(block.name),
  );

const getDiskParts = (
  blocks: FsBlockDevicesData[],
  diskBlock: FsBlockDevicesData,
  hostWin32: boolean,
) =>
  blocks.filter(
    ({ name, device, type }) =>
      type === 'part' &&
      (hostWin32
        ? diskBlock.device === device
        : isDeviceOrPartition(name, diskBlock.name)),
  );

// On macOS, only the block devices are reported with the `/dev/` prefix
const stripDevPrefix = (device?: string) => device?.replace(/^\/dev\//, '');

// Disks are not matched by their model, as multiple disks can share the same one
const getNativeDisk = (
  disks: DiskLayoutData[],
  block: FsBlockDevicesData,
): {
  vendor: string;
  size: number;
  type: string;
  interfaceType?: string;
} =>
  disks.find(
    (d) =>
      d.device && stripDevPrefix(d.device) === stripDevPrefix(block.device),
  ) ?? {
    vendor: block.name,
    size: block.size,
    type: block.physical,
  };

const RAID_TYPE_VALUES: Record<RaidTypeName, RaidType> = {
  raid0: RaidType.ZERO,
  raid1: RaidType.ONE,
  raid5: RaidType.FIVE,
  raid6: RaidType.SIX,
  raid10: RaidType.TEN,
  other: RaidType.OTHER,
};

const toRaidTypeName = (blockType?: string): RaidTypeName =>
  RAID_TYPES.find((t) => t === blockType) ?? 'other';

const getRaidInfo = (
  blocks: FsBlockDevicesData[],
  diskBlock: FsBlockDevicesData,
  hostWin32: boolean,
) => {
  // systeminformation 6 also lists btrfs and ZFS pools as blocks, with the
  // profile (e.g. raid1) as type. Only mdadm RAIDs (md0, ...) are handled here.
  const allRaidBlocks = blocks.filter(
    (block) => block.type.startsWith('raid') && /^md\d*/.test(block.name),
  );
  const partBlocks = [diskBlock, ...getDiskParts(blocks, diskBlock, hostWin32)];
  const raidBlocks = allRaidBlocks.reduce(
    (acc, curr) => {
      if (partBlocks.some(({ group }) => curr.name === group)) {
        acc.current.push(curr);
      } else {
        acc.other.push(curr);
      }
      return acc;
    },
    { current: [] as FsBlockDevicesData[], other: [] as FsBlockDevicesData[] },
  );

  const firstRaidBlock = raidBlocks.current[0];

  if (!firstRaidBlock) return;

  const splitLabel = firstRaidBlock.label.split(':')[0];
  const label = firstRaidBlock.label.includes(':')
    ? raidBlocks.other.some(({ label }) => label.startsWith(`${splitLabel}:`))
      ? firstRaidBlock.label
      : splitLabel
    : firstRaidBlock.label;

  return {
    label,
    type: RAID_TYPE_VALUES[toRaidTypeName(firstRaidBlock.type)],
    name: firstRaidBlock.name,
    size: sumUp(raidBlocks.current, 'size'),
  };
};

const getDiskType = (type: string, interfaceType?: string) => {
  return type === 'SSD' && interfaceType === 'NVMe' ? 'NVMe' : type;
};

export const mapToStorageLayout = (
  hostWin32: boolean,
  disks: DiskLayoutData[],
  blocks: FsBlockDevicesData[],
): StorageInfo => {
  const diskBlocks = getDiskBlocks(blocks);

  const mapDiskBlock = (acc: StorageInfo, diskBlock: FsBlockDevicesData) => {
    const device = diskBlock.name;
    const nativeDisk = getNativeDisk(disks, diskBlock);
    const raidInfo = getRaidInfo(blocks, diskBlock, hostWin32);

    const disk: StorageInfo[number]['disks'][number] = {
      device: hostWin32 ? (diskBlock.device ?? '') : device,
      brand: nativeDisk.vendor,
      type: getDiskType(nativeDisk.type, nativeDisk.interfaceType),
    };

    if (raidInfo != null) {
      const existingRaid = acc.find((r) => r.raidName === raidInfo.name);
      if (existingRaid) {
        existingRaid.disks.push(disk);
      } else {
        acc.push({
          raidLabel: raidInfo.label,
          raidName: raidInfo.name,
          raidType: raidInfo.type,
          size: raidInfo.size,
          disks: [disk],
        });
      }
    } else {
      acc.push({
        size: nativeDisk.size,
        disks: [disk],
      });
    }

    return acc;
  };

  const blockLayout = (
    hostWin32
      ? diskBlocks.reduce((acc, curr) => {
          if (curr.device && !acc.some((b) => b.device === curr.device)) {
            acc.push(curr);
          }
          return acc;
        }, [] as FsBlockDevicesData[])
      : diskBlocks
  ).reduce(mapDiskBlock, [] as StorageInfo);

  return blockLayout;
};

/**
 * The sizes of all detected disks, keyed by their device name.
 */
export const getDiskSizes = (
  hostWin32: boolean,
  disks: DiskLayoutData[],
  blocks: FsBlockDevicesData[],
): Record<string, number> =>
  Object.fromEntries(
    getDiskBlocks(blocks).map((block) => [
      hostWin32 ? (block.device ?? '') : block.name,
      getNativeDisk(disks, block).size,
    ]),
  );

/**
 * Calculates the usable size of a RAID from the sizes of its drives.
 */
export const calculateRaidSize = (
  type: RaidTypeName,
  sizes: number[],
): number => {
  if (sizes.length === 0) return 0;
  const min = Math.min(...sizes);
  const n = sizes.length;
  switch (type) {
    case 'raid1':
      return min;
    case 'raid5':
      return Math.max(0, n - 1) * min;
    case 'raid6':
      return Math.max(0, n - 2) * min;
    case 'raid10':
      return Math.floor(n / 2) * min;
    default:
      return sumUp(
        sizes.map((size) => ({ size })),
        'size',
      );
  }
};

export type DetectedStorage = {
  drives: {
    id: string;
    brand: string;
    type: string;
    size: number;
    raid?: string;
    /** The file system type of the whole disk (if it has no partitions) */
    fsType?: string;
  }[];
  raids: {
    id: string;
    label: string;
    type: RaidTypeName;
    size: number;
    drives: string[];
  }[];
};

/**
 * Collects the detected drives and RAIDs from the detected layout.
 */
export const getDetectedStorage = (
  layout: StorageInfo,
  diskSizes: Record<string, number>,
  blocks: FsBlockDevicesData[],
): DetectedStorage => {
  const detected: DetectedStorage = { drives: [], raids: [] };

  for (const entry of layout) {
    if (entry.raidName) {
      detected.raids.push({
        id: entry.raidName,
        label: entry.raidLabel ?? entry.raidName,
        type: toRaidTypeName(
          blocks.find((b) => b.name === entry.raidName)?.type,
        ),
        size: entry.size,
        drives: entry.disks.map((d) => d.device),
      });
    }

    for (const disk of entry.disks) {
      const block = blocks.find(
        (b) =>
          b.type === 'disk' &&
          (b.name === disk.device || b.device === disk.device),
      );
      detected.drives.push({
        id: disk.device,
        brand: disk.brand,
        type: disk.type,
        size: diskSizes[disk.device] ?? entry.size,
        raid: entry.raidName,
        fsType: block?.fsType || undefined,
      });
    }
  }

  return detected;
};

type StorageFilters = Pick<
  Config['storage']['auto_add_new_devices'],
  'ignored_devices' | 'ignored_fs_types'
>;

/**
 * Why a detected drive is added with `enabled: false` (see the filters of
 * `storage.auto_add_new_devices`), if it is.
 */
const getIgnoredReason = (
  drive: DetectedStorage['drives'][number],
  filters: StorageFilters,
) => {
  if (filters.ignored_devices.some((id) => isSameId(id, drive.id))) {
    return 'ignored device';
  }
  if (drive.fsType != null && filters.ignored_fs_types.includes(drive.fsType)) {
    return `ignored file system: ${drive.fsType}`;
  }
  return undefined;
};

/**
 * The detected drives and RAIDs as entries for the config, with a short
 * description for the config file. The mounts are not added, so that they
 * are detected automatically.
 */
export const toDetectedEntries = (
  detected: DetectedStorage,
  filters: StorageFilters = CONFIG.storage.auto_add_new_devices,
) => ({
  'storage.devices': detected.drives.map((drive) => {
    const ignoredReason = getIgnoredReason(drive, filters);
    return {
      id: drive.id,
      label: [
        drive.brand,
        drive.type,
        formatBytes(drive.size),
        ignoredReason && `disabled by default (${ignoredReason})`,
      ]
        .filter(Boolean)
        .join(', '),
      values: {
        raid: drive.raid ?? null,
        ...(ignoredReason && { enabled: false }),
      },
    };
  }),
  'storage.raids': detected.raids.map((raid) => ({
    id: raid.id,
    label: `${raid.type}, ${formatBytes(raid.size)}, drives: ${raid.drives.join(', ')}`,
    values: { label: raid.label, type: raid.type },
  })),
});

const isSameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.some((y) => isSameId(x, y)));

type StorageEntry = StorageInfo[number];

/**
 * The size of a RAID: the configured size, the detected size if the RAID was
 * not changed in the config, or else calculated from the sizes of its drives.
 */
const getRaidSize = (
  type: RaidTypeName,
  config: StorageRaidConfig | undefined,
  detectedRaid: DetectedStorage['raids'][number] | undefined,
  members: StorageDeviceConfig[],
  detected: DetectedStorage,
): number => {
  if (config?.size != null) return config.size;

  // Configured drives that are missing (e.g. failed drives of a degraded
  // RAID) are not a change of the RAID, so the detected size is kept
  const detectedMembers = members.filter(
    (m) => findEntry(detected.drives, m.id) != null,
  );
  const isUnchanged =
    detectedRaid != null &&
    detectedRaid.type === type &&
    isSameSet(
      detectedMembers.map((m) => m.id),
      detectedRaid.drives,
    ) &&
    members.every((m) => m.override.size == null);
  if (isUnchanged) return detectedRaid.size;

  const memberSizes = members
    .map((m) => m.override.size ?? findEntry(detected.drives, m.id)?.size ?? 0)
    .filter((size) => size > 0);
  return calculateRaidSize(type, memberSizes);
};

/** Creates the (still empty) entry of a RAID, from its config and detection */
const buildRaidEntry = (
  raidId: string,
  detected: DetectedStorage,
  devices: StorageDeviceConfig[],
  raids: StorageRaidConfig[],
): StorageEntry => {
  const config = findEntry(raids, raidId);
  const detectedRaid = findEntry(detected.raids, raidId);
  const members = devices.filter(
    (d) => d.raid != null && isSameId(d.raid, raidId),
  );
  const type = config?.type ?? detectedRaid?.type ?? 'other';

  return {
    raidLabel: config?.label ?? detectedRaid?.label ?? raidId,
    raidName: config?.id ?? detectedRaid?.id ?? raidId,
    raidType: RAID_TYPE_VALUES[type],
    size: getRaidSize(type, config, detectedRaid, members, detected),
    mounts: getRaidMounts(config, members),
    disks: [],
  };
};

/**
 * The configured mounts of a RAID and all its drives, or `undefined` (detect
 * them automatically) if none of them has mounts configured.
 */
const getRaidMounts = (
  config: StorageRaidConfig | undefined,
  members: StorageDeviceConfig[],
): string[] | undefined => {
  const lists = [config?.mounts, ...members.map((m) => m.mounts)].filter(
    (mounts) => mounts != null,
  );
  return lists.length > 0 ? [...new Set(lists.flat())] : undefined;
};

/**
 * The entry of a virtual drive, whose size comes from its mounts (which
 * cannot be detected, so unset mounts are treated as an empty list).
 */
const buildVirtualEntry = (
  device: StorageDeviceConfig,
  sizes: FsSizeData[],
  hostWin32: boolean,
): StorageEntry => ({
  size:
    device.override.size ??
    sumUp(getSizesForMounts(hostWin32, sizes, device.mounts ?? []), 'size'),
  virtual: true,
  mounts: device.mounts ?? [],
  disks: [
    {
      device: device.id,
      brand: device.override.brand ?? device.id,
      type: device.override.type ?? 'VIRTUAL',
    },
  ],
});

/**
 * Builds the shown storage layout from the configured devices and RAIDs:
 * hides disabled and unlisted drives, groups drives by their RAID, applies
 * the overrides and sorts the entries in the order of the device list.
 * Virtual drives are shown at the end. If the device list is empty, the
 * detected layout is returned.
 */
export const buildStorageLayout = (
  layout: StorageInfo,
  detected: DetectedStorage,
  devices: StorageDeviceConfig[],
  raids: StorageRaidConfig[],
  sizes: FsSizeData[],
  hostWin32 = PLATFORM_IS_WINDOWS,
): StorageInfo => {
  if (devices.length === 0) return layout;

  const drives: StorageInfo = [];
  const virtual: StorageInfo = [];
  const raidEntries = new Map<string, StorageEntry>();

  for (const device of devices) {
    if (!device.enabled) continue;
    if (device.virtual) {
      virtual.push(buildVirtualEntry(device, sizes, hostWin32));
      continue;
    }

    const drive = findEntry(detected.drives, device.id);
    if (!drive) continue;
    const disk = {
      device: drive.id,
      brand: device.override.brand ?? drive.brand,
      type: device.override.type ?? drive.type,
    };

    if (device.raid == null) {
      drives.push({
        size: device.override.size ?? drive.size,
        mounts: device.mounts ?? undefined,
        disks: [disk],
      });
      continue;
    }

    // A RAID is shown at the position of its first drive
    const raidKey = device.raid.toLowerCase();
    let raid = raidEntries.get(raidKey);
    if (!raid) {
      raid = buildRaidEntry(device.raid, detected, devices, raids);
      raidEntries.set(raidKey, raid);
      drives.push(raid);
    }
    raid.disks.push(disk);
  }

  return drives.concat(virtual);
};

/**
 * Converts the legacy storage environment variables to device settings:
 * `OVERRIDE_STORAGE_*` (overrides by drive name) and `FS_VIRTUAL_MOUNTS`
 * (file system names of virtual drives).
 */
export const getLegacyStorageConfig = (
  sizes: FsSizeData[],
  legacyRuntime = CONFIG_META.legacyRuntime,
) => {
  const entries = new Map<string, Record<string, unknown>>();
  const entry = (id: string) => {
    if (!entries.has(id)) entries.set(id, { id });
    return entries.get(id) as Record<string, unknown>;
  };

  const overrides = {
    brand: legacyRuntime.OVERRIDE_STORAGE_BRANDS,
    size: legacyRuntime.OVERRIDE_STORAGE_SIZES,
    type: legacyRuntime.OVERRIDE_STORAGE_TYPES,
  };
  for (const [key, pairs] of Object.entries(overrides)) {
    for (const pair of pairs ?? []) {
      if (!pair) continue;
      const [id, raw] = splitPair(pair);
      const value = raw === '' ? null : key === 'size' ? toNumber(raw) : raw;
      const e = entry(id);
      e.override = { ...(e.override as object), [key]: value };
    }
  }

  for (const name of legacyRuntime.FS_VIRTUAL_MOUNTS ?? []) {
    const size = sizes.find((s) => s.fs === name);
    if (name && size) {
      Object.assign(entry(name), {
        virtual: true,
        mounts: [size.mount],
      });
    }
  }

  return entries.size > 0
    ? { storage: { devices: [...entries.values()] } }
    : undefined;
};

export default async (): Promise<StorageInfo> => {
  const [disks, blocks, sizes] = await Promise.all([
    si.diskLayout(),
    si.blockDevices(),
    fsSize(),
  ]);

  const layout = mapToStorageLayout(PLATFORM_IS_WINDOWS, disks, blocks);
  const detected = getDetectedStorage(
    layout,
    getDiskSizes(PLATFORM_IS_WINDOWS, disks, blocks),
    blocks,
  );

  syncDevices(
    'storage',
    toDetectedEntries(detected),
    getLegacyStorageConfig(sizes),
  );

  return buildStorageLayout(
    layout,
    detected,
    CONFIG.storage.devices,
    CONFIG.storage.raids,
    sizes,
  );
};
