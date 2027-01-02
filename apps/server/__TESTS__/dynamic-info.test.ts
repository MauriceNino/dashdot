import { RUNTIME } from '@dashdot/host';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DynamicStorageMapper,
  getSizesForMounts,
} from '../src/data/storage/dynamic';
import { LazyObservable } from '../src/dynamic-info';
import { isDeviceOrPartition } from '../src/utils';
import {
  TEST_CASE_14,
  TEST_CASE_15,
  TEST_CASE_16,
  TEST_CASE_17,
  TEST_CASE_18,
  TEST_CASE_19,
  TEST_CASE_20,
  TEST_CASE_21,
  TEST_CASE_22,
  TEST_CASE_23,
  TEST_CASE_24,
  TEST_CASE_25,
  TEST_CASE_26,
  TEST_CASE_27,
  type TestCase,
} from './test-cases';

const toStorageInp = (inp: TestCase) =>
  [inp.layout, inp.blocks, inp.sizes] as const;

describe('Dynamic Info', () => {
  beforeEach(() => {
    RUNTIME.running_in_docker = true;
  });

  describe('Storage', () => {
    it('Test Case 14', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_14),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_14.output);
    });
    it('Test Case 15', () => {
      RUNTIME.running_in_docker = false;
      const output = new DynamicStorageMapper(
        true,
        ...toStorageInp(TEST_CASE_15),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_15.output);
    });
    it('Test Case 16', () => {
      RUNTIME.running_in_docker = false;
      const output = new DynamicStorageMapper(
        true,
        ...toStorageInp(TEST_CASE_16),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_16.output);
    });
    it('Test Case 17', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_17),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_17.output);
    });
    it('Test Case 18', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_18),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_18.output);
    });
    it('Test Case 19', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_19),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_19.output);
    });
    it('Test Case 20', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_20),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_20.output);
    });
    it('Test Case 21', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_21),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_21.output);
    });
    it('Test Case 22', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_22),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_22.output);
    });
    it('Test Case 23', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_23),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_23.output);
    });
    it('Test Case 24', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_24),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_24.output);
    });
    it('Test Case 25', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_25),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_25.output);
    });
    it('Test Case 26', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_26),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_26.output);
    });
    it('Test Case 27', () => {
      const output = new DynamicStorageMapper(
        false,
        ...toStorageInp(TEST_CASE_27),
      ).getMappedLayout();
      expect(output).to.deep.equal(TEST_CASE_27.output);
    });
  });

  describe('Storage with detected mounts', () => {
    it('counts a file system mounted multiple times once', () => {
      const blocks = [
        { name: 'nvme0n1', type: 'disk', mount: '', device: '/dev/nvme0n1' },
        {
          name: 'nvme0n1p1',
          type: 'part',
          fsType: 'vfat',
          mount: '/mnt/host/boot',
          device: '/dev/nvme0n1',
        },
        {
          name: 'nvme0n1p2',
          type: 'part',
          fsType: 'btrfs',
          mount: '/mnt/host/var/tmp',
          device: '/dev/nvme0n1',
        },
      ] as TestCase['blocks'];
      // A btrfs file system with a mount per subvolume, each of which reports
      // the usage of the whole file system
      const subvolume = (mount: string) => ({
        fs: '/dev/nvme0n1p2',
        type: 'btrfs',
        mount,
        size: 990,
        used: 170,
      });
      const sizes = [
        subvolume('/mnt/host'),
        subvolume('/mnt/host/home'),
        subvolume('/mnt/host/var/log'),
        subvolume('/mnt/host/var/tmp'),
        {
          fs: '/dev/nvme0n1p1',
          type: 'vfat',
          mount: '/mnt/host/boot',
          size: 4,
          used: 1,
        },
      ] as TestCase['sizes'];

      const output = new DynamicStorageMapper(
        false,
        [{ size: 1000, disks: [{ device: 'nvme0n1', brand: '', type: '' }] }],
        blocks,
        sizes,
      ).getMappedLayout();
      // used + space not covered by the partitions
      expect(output).to.deep.equal([170 + 1 + 6]);
    });
  });

  describe('Storage with configured mounts', () => {
    it('only counts the configured mounts', () => {
      const sizes = [
        { fs: '/dev/sda1', mount: '/mnt/host', size: 100, used: 10 },
        { fs: '/dev/sda2', mount: '/mnt/host/data/', size: 100, used: 20 },
        { fs: 'pool', mount: '/mnt/host/pool', size: 500, used: 50 },
        // The same file system mounted again (e.g. a btrfs subvolume)
        { fs: '/dev/sda2', mount: '/mnt/host/home', size: 100, used: 20 },
        // A placeholder for the same mount point (e.g. autofs)
        {
          fs: 'systemd-1',
          type: 'autofs',
          mount: '/mnt/host/data',
          size: 999,
          used: 999,
        },
        // A mount of the container itself (e.g. a volume)
        { fs: 'overlay', mount: '/', size: 100, used: 99 },
        { fs: '/dev/sdb1', mount: '/pool', size: 500, used: 70 },
      ] as TestCase['sizes'];
      const disk = { device: 'sda', brand: '', type: '' };
      const output = new DynamicStorageMapper(
        false,
        [
          {
            size: 300,
            mounts: ['/mnt/host', '/mnt/host/data', '/mnt/host/home'],
            disks: [disk],
          },
          { size: 300, mounts: ['/mnt/host/data'], disks: [disk] },
          { size: 300, mounts: [], disks: [disk] },
          // Not a mount point of its own
          { size: 300, mounts: ['/mnt/host/data/movies'], disks: [disk] },
          {
            size: 500,
            virtual: true,
            mounts: ['/mnt/host/pool'],
            disks: [{ device: 'pool', brand: '', type: '' }],
          },
          {
            size: 500,
            virtual: true,
            mounts: ['/pool'],
            disks: [{ device: 'pool', brand: '', type: '' }],
          },
        ],
        [],
        sizes,
      ).getMappedLayout();
      // used + space not covered by the mounts (e.g. unpartitioned)
      expect(output).to.deep.equal([130, 220, 0, -1, 50, 70]);
    });
  });

  describe('Configured mounts', () => {
    const size = (fs: string, mount: string, type = 'ext4') =>
      ({ fs, mount, type, size: 100, used: 10 }) as TestCase['sizes'][number];
    const mountsOf = (sizes: TestCase['sizes']) => sizes.map((s) => s.mount);

    it('matches the mounts listed by df literally', () => {
      const sizes = [
        size('/dev/sda1', '/mnt/host'),
        size('/dev/sdb1', '/mnt/host/mnt/data'),
        // Mounts of the container itself
        size('overlay', '/'),
        size('/dev/sdc1', '/mnt/data'),
      ];
      expect(
        mountsOf(getSizesForMounts(false, sizes, ['/', '/mnt/data/'])),
      ).to.deep.equal(['/', '/mnt/data']);
      expect(
        mountsOf(getSizesForMounts(false, sizes, ['/mnt/host/mnt/data'])),
      ).to.deep.equal(['/mnt/host/mnt/data']);
    });

    it('counts each mount and file system once', () => {
      const sizes = [
        // An autofs placeholder and the actual file system
        size('systemd-1', '/mnt/host/data', 'autofs'),
        size('/dev/sdb1', '/mnt/host/data'),
        // btrfs subvolumes of the same file system
        size('/dev/sda2', '/mnt/host', 'btrfs'),
        size('/dev/sda2', '/mnt/host/home', 'btrfs'),
      ];
      expect(
        getSizesForMounts(false, sizes, [
          '/mnt/host/data',
          '/mnt/host',
          '/mnt/host/home',
        ]).map((s) => s.fs),
      ).to.deep.equal(['/dev/sdb1', '/dev/sda2']);
    });

    it('matches drive letters on Windows', () => {
      const sizes = [size('C:', 'C:', 'NTFS'), size('D:', 'D:', 'NTFS')];
      expect(mountsOf(getSizesForMounts(true, sizes, ['d:']))).to.deep.equal([
        'D:',
      ]);
    });
  });

  describe('LazyObservable', () => {
    const create = (enabled: boolean, runInBackground: boolean) => {
      let calls = 0;
      const obs = new LazyObservable(
        'Test',
        enabled,
        runInBackground,
        1,
        3_600_000,
        async () => {
          calls++;
          return calls;
        },
      );
      return { obs, calls: () => calls };
    };

    it('does not poll a disabled widget in the background', () => {
      const { calls } = create(false, true);
      expect(calls()).to.equal(0);
    });

    it('does not poll a disabled widget on subscribe', () => {
      const { obs, calls } = create(false, false);
      obs.subscribe(() => {}).unsubscribe();
      expect(calls()).to.equal(0);
    });

    it('polls an enabled widget once subscribed', () => {
      const { obs, calls } = create(true, false);
      expect(calls()).to.equal(0);
      obs.subscribe(() => {}).unsubscribe();
      expect(calls()).to.equal(1);
    });
  });

  describe('Devices', () => {
    it('matches a device and its partitions only', () => {
      const matches = (device: string, names: string[]) =>
        names.filter((name) => isDeviceOrPartition(name, device));
      expect(
        matches('sda', ['sda', 'sda1', 'sda12', 'sdaa', 'sdb1']),
      ).to.deep.equal(['sda', 'sda1', 'sda12']);
      expect(
        matches('nvme0n1', ['nvme0n1', 'nvme0n1p2', 'nvme0n12', 'nvme0n1p']),
      ).to.deep.equal(['nvme0n1', 'nvme0n1p2']);
      expect(matches('md1', ['md1', 'md1p1', 'md10'])).to.deep.equal([
        'md1',
        'md1p1',
      ]);
      expect(matches('/dev/sda', ['/dev/sda1', '/dev/sdaa1'])).to.deep.equal([
        '/dev/sda1',
      ]);
    });
  });
});
