import os from 'node:os';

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
