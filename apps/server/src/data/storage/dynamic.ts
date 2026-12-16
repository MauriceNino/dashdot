import { type StorageInfo, type StorageLoad, sumUp } from '@dashdot/common';
import { fromHostMount, toHostPath } from '@dashdot/host';
import * as si from 'systeminformation';
import { CONFIG } from '../../config';
import { getStaticServerInfo } from '../../static-info';
import { isDeviceOrPartition, PLATFORM_IS_WINDOWS } from '../../utils';

type Block = si.Systeminformation.BlockDevicesData;
type Size = si.Systeminformation.FsSizeData;

/**
 * Whether mounts of this file system type (e.g. network shares) are ignored
 * when detecting the mounts of a drive (see
 * `storage.auto_add_new_devices.ignored_fs_types`).
 */
export const isIgnoredFsType = (type: string) =>
  CONFIG.storage.auto_add_new_devices.ignored_fs_types.includes(type);

const normalizeMount = (mount: string) =>
  mount.length > 1 ? mount.replace(/[/\\]+$/, '') : mount;

/** Compares mounts as host paths, case-insensitively on Windows */
const toMountKey = (hostWin32: boolean, mount: string) => {
  const key = normalizeMount(toHostPath(mount));
  return hostWin32 ? key.toLowerCase() : key;
};

/**
 * Returns the sizes of the given mount points (as configured, e.g. `/`).
 */
export const getSizesForMounts = (
  hostWin32: boolean,
  sizes: Size[],
  mounts: string[],
) => {
  const wanted = mounts.map((m) => toMountKey(hostWin32, m));
  const matching = sizes.filter(
    (size) =>
      size.mount !== '' &&
      // In Docker, only mounts of the host are relevant
      (hostWin32 || size.mount.startsWith(fromHostMount('/'))) &&
      wanted.includes(toMountKey(hostWin32, size.mount)),
  );

  return uniqueFileSystems(matching);
};

/**
 * Removes duplicate entries, so that each mount point and each file system
 * is only counted once:
 * - a mount point can be listed multiple times (e.g. an autofs placeholder
 *   and the actual file system); actual file systems are preferred
 * - a file system can be mounted multiple times (e.g. btrfs subvolumes or
 *   bind mounts); the first mount is kept
 */
const uniqueFileSystems = (sizes: Size[]) => {
  const byMount = new Map<string, Size>();
  for (const size of sizes) {
    const key = normalizeMount(size.mount);
    const current = byMount.get(key);
    if (!current || isIgnoredFsType(current.type)) {
      byMount.set(key, size);
    }
  }

  const byFs = new Map<string, Size>();
  for (const size of byMount.values()) {
    const key = size.fs === '' ? size.mount : size.fs;
    if (!byFs.has(key)) byFs.set(key, size);
  }
  return [...byFs.values()];
};

type Entry = StorageInfo[number];

export class DynamicStorageMapper {
  private validSizes: Size[];

  constructor(
    private hostWin32: boolean,
    private layout: StorageInfo,
    private blocks: Block[],
    private sizes: Size[],
  ) {
    this.validSizes = this.getValidSizes();
  }

  // Setup local values
  private getValidSizes() {
    return this.sizes.filter(
      ({ mount, type }) =>
        (this.hostWin32 || mount.startsWith(fromHostMount('/'))) &&
        !isIgnoredFsType(type),
    );
  }

  // Helpers
  private getBlocksForDisks(disks: Entry['disks']) {
    return this.blocks.filter(({ name, device }) =>
      disks.some((d) =>
        this.hostWin32
          ? d.device === device
          : isDeviceOrPartition(name, d.device),
      ),
    );
  }
  private getBlocksForRaid(raidLabel?: string, raidName?: string) {
    return this.blocks.filter(
      ({ label, name }) =>
        (raidLabel &&
          (label === raidLabel || label.startsWith(`${raidLabel}:`))) ||
        (raidName && isDeviceOrPartition(name, raidName)),
    );
  }
  private getBlocksForXfs(parts: Block[]) {
    return this.blocks.filter(
      ({ uuid, type, fsType }) =>
        type === 'md' &&
        fsType === 'xfs' &&
        parts.some((part) => part.uuid === uuid),
    );
  }
  private getBlocksForEntry({ disks, raidLabel, raidName }: Entry) {
    const deviceParts = this.getBlocksForDisks(disks);
    return deviceParts
      .concat(this.getBlocksForRaid(raidLabel, raidName))
      .concat(this.getBlocksForXfs(deviceParts));
  }

  private isRootMount(mount: string) {
    return (
      !this.hostWin32 &&
      (mount === fromHostMount('/') || mount.startsWith(fromHostMount('/boot')))
    );
  }

  // Get the mounts of the partitions/disks of device
  private getSizesForBlocks(deviceBlocks: Block[]) {
    const isHost = deviceBlocks.some(({ mount }) => this.isRootMount(mount));

    const matching = this.validSizes.filter((size) =>
      deviceBlocks.some((block) => {
        const matchedByMount =
          size.mount &&
          (block.mount === size.mount ||
            size.mount.endsWith(`dev-disk-by-uuid-${block.uuid}`));
        const matchedByDevice =
          block.device && isDeviceOrPartition(size.fs, block.device);
        const matchedByHost = isHost && this.isRootMount(size.mount);

        return matchedByMount || matchedByDevice || matchedByHost;
      }),
    );

    return uniqueFileSystems(matching);
  }

  private getUsedSize(sizes: Size[], deviceBlocks: Block[], diskSize: number) {
    if (sizes.length === 0) {
      return -1;
    }

    const calculatedSize = sumUp(sizes, 'used');
    const isLvm = deviceBlocks.some(({ fsType }) => fsType === 'LVM2_member');

    if (isLvm) {
      return calculatedSize;
    }

    const totalAvailable = sumUp(sizes, 'size');
    const preAllocated = Math.max(0, diskSize - totalAvailable);

    return calculatedSize + preAllocated;
  }

  /**
   * The mounts whose usage counts towards an entry, and where they come from:
   * configured in `mounts` (always for virtual drives), or detected from the
   * partitions of the drive.
   */
  public getEntryMounts(entry: Entry): {
    source: 'configured' | 'detected';
    sizes: Size[];
    deviceBlocks: Block[];
  } {
    const { virtual, mounts } = entry;

    if (virtual || mounts) {
      return {
        source: 'configured',
        sizes: getSizesForMounts(this.hostWin32, this.sizes, mounts ?? []),
        deviceBlocks: virtual ? [] : this.getBlocksForEntry(entry),
      };
    }

    const deviceBlocks = this.getBlocksForEntry(entry);
    return {
      source: 'detected',
      sizes: this.getSizesForBlocks(deviceBlocks),
      deviceBlocks,
    };
  }

  public getMappedLayout() {
    return this.layout.map((entry) => {
      const { size, virtual, mounts } = entry;
      const { sizes, deviceBlocks } = this.getEntryMounts(entry);

      if (virtual) {
        // No mount found
        return sizes.length === 0 ? -1 : sumUp(sizes, 'used');
      }

      // Configured mounts: only those are counted. Otherwise, the mounts of
      // the drive are detected.
      if (mounts?.length === 0) return 0;

      return this.getUsedSize(sizes, deviceBlocks, size);
    });
  }
}

export default async (): Promise<StorageLoad> => {
  const svInfo = getStaticServerInfo();
  const [sizes, blocks] = await Promise.all([si.fsSize(), si.blockDevices()]);

  return new DynamicStorageMapper(
    PLATFORM_IS_WINDOWS,
    svInfo.storage,
    blocks,
    sizes,
  ).getMappedLayout();
};
