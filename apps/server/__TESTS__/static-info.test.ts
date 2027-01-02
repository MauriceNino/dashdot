import { RaidType, type StorageInfo } from '@dashdot/common';
import type { StorageDeviceConfig, StorageRaidConfig } from '@dashdot/config';
import { RUNTIME } from '@dashdot/host';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildStorageLayout,
  calculateRaidSize,
  getDetectedStorage,
  getDiskSizes,
  mapToStorageLayout,
  toDetectedEntries,
} from '../src/data/storage/static';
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

const toStorageInp = (inp: TestCase) => [inp.disks, inp.blocks] as const;

const device = (
  id: string,
  values: Partial<Omit<StorageDeviceConfig, 'override'>> = {},
  override: Partial<StorageDeviceConfig['override']> = {},
): StorageDeviceConfig => ({
  id,
  enabled: true,
  virtual: false,
  raid: null,
  mounts: null,
  ...values,
  override: { brand: null, type: null, size: null, ...override },
});

const raid = (
  id: string,
  values: Partial<StorageRaidConfig> = {},
): StorageRaidConfig => ({
  id,
  label: null,
  type: 'other',
  mounts: null,
  size: null,
  ...values,
});

/** Removes the fields that only the config based layout contains */
const withoutConfigFields = (layout: StorageInfo) =>
  layout.map(({ mounts, raidType, ...entry }) => entry);

/**
 * Builds the layout from a config with all detected drives (as it is
 * generated on the first start), hiding the given ones.
 */
const withDisabled = (inp: TestCase, hidden: string[] = []) => {
  const layout = mapToStorageLayout(false, ...toStorageInp(inp));
  const detected = getDetectedStorage(layout, {}, inp.blocks);
  const entries = toDetectedEntries(detected);
  return buildStorageLayout(
    layout,
    detected,
    entries['storage.devices'].map(({ id, values }) =>
      device(id, { ...values, enabled: !hidden.includes(id) }),
    ),
    entries['storage.raids'].map(({ id, values }) => raid(id, values)),
    inp.sizes,
  );
};

describe('Static Info', () => {
  beforeEach(() => {
    RUNTIME.running_in_docker = true;
  });

  describe('Storage', () => {
    it('Test Case 14', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_14));
      expect(output).to.deep.equal(TEST_CASE_14.layout);
    });
    it('Test Case 15', () => {
      RUNTIME.running_in_docker = false;
      const output = mapToStorageLayout(true, ...toStorageInp(TEST_CASE_15));
      expect(output).to.deep.equal(TEST_CASE_15.layout);
    });
    it('Test Case 16', () => {
      RUNTIME.running_in_docker = false;
      const output = mapToStorageLayout(true, ...toStorageInp(TEST_CASE_16));
      expect(output).to.deep.equal(TEST_CASE_16.layout);
    });
    it('Test Case 17', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_17));
      expect(output).to.deep.equal(TEST_CASE_17.layout);
    });
    it('Test Case 18', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_18));
      expect(output).to.deep.equal(TEST_CASE_18.layout);
    });
    it('Test Case 19', () => {
      const output = withDisabled(TEST_CASE_19, ['sda']);
      expect(withoutConfigFields(output)).to.deep.equal(
        withoutConfigFields(TEST_CASE_19.layout),
      );
    });
    it('Test Case 20', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_20));
      expect(output).to.deep.equal(TEST_CASE_20.layout);
    });
    it('Test Case 21', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_21));
      expect(output).to.deep.equal(TEST_CASE_21.layout);
    });
    it('Test Case 22', () => {
      const output = withDisabled(TEST_CASE_22, ['sda', 'sdb', 'sdd']);
      expect(withoutConfigFields(output)).to.deep.equal(
        withoutConfigFields(TEST_CASE_22.layout),
      );
    });
    it('Test Case 23', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_23));
      expect(output).to.deep.equal(TEST_CASE_23.layout);
    });
    it('Test Case 24', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_24));
      expect(output).to.deep.equal(TEST_CASE_24.layout);
    });
    it('Test Case 25', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_25));
      expect(output).to.deep.equal(TEST_CASE_25.layout);
    });
    it('Test Case 26', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_26));
      expect(output).to.deep.equal(TEST_CASE_26.layout);
    });
    it('Test Case 27', () => {
      const output = mapToStorageLayout(false, ...toStorageInp(TEST_CASE_27));
      expect(output).to.deep.equal(TEST_CASE_27.layout);
    });

    // https://github.com/MauriceNino/dashdot/issues/1471
    describe('drives with the same model', () => {
      const GIB = 1024 ** 3;
      const model = 'QEMU HARDDISK';
      const sameModelInput = () => {
        const drives = [
          { name: 'sda', size: 60 * GIB },
          { name: 'sdb', size: 600 * GIB },
        ];
        return [
          drives.map(({ name, size }) => ({
            device: `/dev/${name}`,
            name: model,
            vendor: 'QEMU',
            type: 'HD',
            size,
          })) as TestCase['disks'],
          drives.map(({ name, size }) => ({
            device: `/dev/${name}`,
            name,
            model,
            type: 'disk',
            physical: 'HDD',
            size,
          })) as TestCase['blocks'],
        ] as const;
      };
      const expected = [
        {
          size: 60 * GIB,
          disks: [{ device: 'sda', brand: 'QEMU', type: 'HD' }],
        },
        {
          size: 600 * GIB,
          disks: [{ device: 'sdb', brand: 'QEMU', type: 'HD' }],
        },
      ];

      it('keeps the size of each drive', () => {
        const output = mapToStorageLayout(false, ...sameModelInput());
        expect(output).to.deep.equal(expected);
      });

      it('matches drives that are reported without the /dev/ prefix (macOS)', () => {
        const [disks, blocks] = sameModelInput();
        const output = mapToStorageLayout(
          false,
          disks.map((d) => ({ ...d, device: d.device.replace('/dev/', '') })),
          blocks,
        );
        expect(output).to.deep.equal(expected);
      });

      it('uses the size of the drive itself if it is not in the disk layout', () => {
        const [disks, blocks] = sameModelInput();
        const output = mapToStorageLayout(false, disks.slice(0, 1), blocks);
        expect(output.map(({ size }) => size)).to.deep.equal([
          60 * GIB,
          600 * GIB,
        ]);
      });

      it('detects the size of each drive (Test Case 19)', () => {
        const sizes = getDiskSizes(false, ...toStorageInp(TEST_CASE_19));
        expect(sizes.sdb).to.equal(480103981056);
        expect(sizes.sdd).to.equal(960197124096);
      });
    });
  });

  describe('Storage devices', () => {
    const cases = {
      TEST_CASE_14,
      TEST_CASE_17,
      TEST_CASE_18,
      TEST_CASE_20,
      TEST_CASE_21,
      TEST_CASE_23,
      TEST_CASE_24,
      TEST_CASE_25,
      TEST_CASE_26,
    };
    for (const [name, testCase] of Object.entries(cases)) {
      it(`reproduces the detected layout from the generated config (${name})`, () => {
        expect(withoutConfigFields(withDisabled(testCase))).to.deep.equal(
          withoutConfigFields(testCase.layout),
        );
      });
    }

    const layout: StorageInfo = [
      { size: 100, disks: [{ device: 'sda', brand: 'A', type: 'HDD' }] },
      {
        size: 200,
        raidName: 'md0',
        raidLabel: 'raid',
        disks: [
          { device: 'sdb', brand: 'B', type: 'SSD' },
          { device: 'sdc', brand: 'C', type: 'SSD' },
        ],
      },
    ];
    const blocks = [{ name: 'md0', type: 'raid1' }] as TestCase['blocks'];
    const detected = getDetectedStorage(
      layout,
      { sda: 100, sdb: 200, sdc: 300 },
      blocks,
    );
    const sizes = [
      { fs: 'pool', mount: '/pool', size: 50, used: 10 },
    ] as TestCase['sizes'];

    it('detects drives and RAIDs', () => {
      expect(toDetectedEntries(detected)).to.deep.equal({
        'storage.devices': [
          {
            id: 'sda',
            label: 'A, HDD, 100 B',
            values: { raid: null },
          },
          {
            id: 'sdb',
            label: 'B, SSD, 200 B',
            values: { raid: 'md0' },
          },
          {
            id: 'sdc',
            label: 'C, SSD, 300 B',
            values: { raid: 'md0' },
          },
        ],
        'storage.raids': [
          {
            id: 'md0',
            label: 'raid1, 200 B, drives: sdb, sdc',
            values: { label: 'raid', type: 'raid1' },
          },
        ],
      });
    });

    it('disables drives with ignored file systems by default', () => {
      const entries = toDetectedEntries(
        getDetectedStorage(
          [
            {
              size: 100,
              disks: [{ device: 'sda', brand: 'A', type: 'HDD' }],
            },
            { size: 50, disks: [{ device: 'vda', brand: 'V', type: 'HDD' }] },
          ],
          { sda: 100, vda: 50 },
          [
            { name: 'sda', type: 'disk', fsType: '' },
            { name: 'vda', type: 'disk', fsType: '9p' },
          ] as TestCase['blocks'],
        ),
      )['storage.devices'];
      expect(
        entries.map((e) => [e.id, e.label, e.values.enabled]),
      ).to.deep.equal([
        ['sda', 'A, HDD, 100 B', undefined],
        [
          'vda',
          'V, HDD, 50 B, disabled by default (ignored file system: 9p)',
          false,
        ],
      ]);
    });

    it('disables ignored drives by default', () => {
      const entries = toDetectedEntries(detected, {
        ignored_devices: ['SDB'],
        ignored_fs_types: [],
      })['storage.devices'];
      expect(entries.map((e) => [e.id, e.values.enabled])).to.deep.equal([
        ['sda', undefined],
        ['sdb', false],
        ['sdc', undefined],
      ]);
    });

    it('detects the mounts if they are not configured', () => {
      const output = buildStorageLayout(
        layout,
        detected,
        [
          device('sda'),
          device('sdb', { raid: 'md0' }),
          device('sdc', { raid: 'md0' }),
        ],
        [raid('md0')],
        [],
      );
      expect(output.map((e) => e.mounts)).to.deep.equal([undefined, undefined]);
    });

    it('shows everything without devices', () => {
      expect(buildStorageLayout(layout, detected, [], [], [])).to.equal(layout);
    });

    it('sorts, hides and overrides drives', () => {
      const output = buildStorageLayout(
        layout,
        detected,
        [
          device('SDC', { raid: 'md0', mounts: ['/c'] }, { brand: 'X' }),
          device('sda', { enabled: false }),
          device('sdb', { raid: 'md0' }),
          device('pool', { virtual: true, mounts: ['/pool'] }),
        ],
        [raid('md0', { label: 'data', type: 'raid1', mounts: ['/data'] })],
        sizes,
      );
      expect(output).to.deep.equal([
        {
          size: 200,
          raidName: 'md0',
          raidLabel: 'data',
          raidType: RaidType.ONE,
          mounts: ['/data', '/c'],
          disks: [
            { device: 'sdc', brand: 'X', type: 'SSD' },
            { device: 'sdb', brand: 'B', type: 'SSD' },
          ],
        },
        {
          size: 50,
          virtual: true,
          mounts: ['/pool'],
          disks: [{ device: 'pool', brand: 'pool', type: 'VIRTUAL' }],
        },
      ]);
    });

    it('calculates the size of changed RAIDs', () => {
      const build = (type: StorageRaidConfig['type'], drives: string[]) =>
        buildStorageLayout(
          layout,
          detected,
          drives.map((id) => device(id, { raid: 'r' })),
          [raid('r', { type })],
          [],
        )[0]?.size;
      expect(build('raid0', ['sda', 'sdb', 'sdc'])).to.equal(600);
      expect(build('raid1', ['sda', 'sdb'])).to.equal(100);
      expect(build('raid5', ['sda', 'sdb', 'sdc'])).to.equal(200);
      expect(build('raid6', ['sda', 'sdb', 'sdc'])).to.equal(100);
      expect(build('raid10', ['sda', 'sdb', 'sdc'])).to.equal(100);
      expect(build('other', ['sda', 'sdb'])).to.equal(300);
      expect(calculateRaidSize('raid1', [])).to.equal(0);
    });

    it('moves drives between RAIDs', () => {
      const output = buildStorageLayout(
        layout,
        detected,
        [device('sda', { raid: 'md0' }), device('sdb', { raid: 'md0' })],
        [raid('md0', { type: 'raid1' })],
        [],
      );
      // Drives differ from the detected RAID, so the size is calculated
      expect(output.map((e) => [e.size, e.disks.length])).to.deep.equal([
        [100, 2],
      ]);
    });

    // A RAID with a detected size, that differs from the calculated one
    const raidLayout = layout.map((e) =>
      e.raidName ? { ...e, size: 150 } : e,
    );
    const raidDetected = getDetectedStorage(
      raidLayout,
      { sda: 100, sdb: 200, sdc: 300 },
      blocks,
    );

    it('keeps the detected size of a degraded RAID', () => {
      const output = buildStorageLayout(
        raidLayout,
        raidDetected,
        [
          device('sdb', { raid: 'md0' }),
          device('sdc', { raid: 'md0' }),
          // Configured, but not detected anymore (e.g. a failed drive)
          device('sdd', { raid: 'md0' }),
        ],
        [raid('md0', { type: 'raid1' })],
        [],
      );
      expect(output.map((e) => [e.size, e.disks.length])).to.deep.equal([
        [150, 2],
      ]);
    });

    it('keeps the size when a RAID drive is hidden', () => {
      const output = buildStorageLayout(
        raidLayout,
        raidDetected,
        [
          device('sdb', { raid: 'md0' }),
          device('sdc', { raid: 'md0', enabled: false }),
        ],
        [raid('md0', { type: 'raid1' })],
        [],
      );
      expect(output.map((e) => [e.size, e.disks.length])).to.deep.equal([
        [150, 1],
      ]);
    });
  });
});
