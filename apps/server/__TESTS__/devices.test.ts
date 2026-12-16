import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadConfig } from '@dashdot/config-loader';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { CONFIG, CONFIG_META } from '../src/config';
import { syncDevices } from '../src/config/devices';
import {
  getDetectedGpus,
  getGpuId,
  getLegacyGpuConfig,
  isInGpuFilter,
} from '../src/data/gpu';
import {
  getLegacyStorageConfig,
  toDetectedEntries,
} from '../src/data/storage/static';

type Controller = Parameters<typeof getDetectedGpus>[0][number];

const controller = (values: Partial<Controller>) =>
  ({ model: '', vendor: '', ...values }) as Controller;

const NVIDIA = controller({
  vendor: 'NVIDIA Corporation',
  model: 'GeForce RTX 3080',
  busAddress: '00000000:01:00.0',
});
const INTEL = controller({
  vendor: 'Intel Corporation',
  model: 'UHD Graphics 630',
  busAddress: '00000000:00:02.0',
});

const drive = (id: string, mounts?: string[]) => ({
  id,
  label: `Drive ${id}`,
  values: { raid: null, ...(mounts && { mounts }) },
});

describe('Devices', () => {
  let dir: string;
  let file: string;

  /** Loads the config like on startup, with the given file content */
  const start = (content?: string, env: Record<string, string> = {}) => {
    if (content !== undefined) writeFileSync(file, content);
    const { config, ...meta } = loadConfig({
      env: { DASHDOT_CONFIG_FILE: file, ...env },
      cwd: dir,
      writeFile: true,
    });
    Object.assign(CONFIG, config);
    Object.assign(CONFIG_META, meta, { writeFile: true });
  };
  const readFile = () => parse(readFileSync(file, 'utf-8'));
  const ids = (list: { id: string }[]) => list.map((e) => e.id);

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dashdot-devices-'));
    file = path.join(dir, 'dashdot.yaml');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('syncDevices', () => {
    it('fills an empty list with the detected devices', () => {
      start();
      syncDevices('storage', {
        'storage.devices': [drive('sda', ['/']), drive('sdb')],
        'storage.raids': [],
      });

      expect(ids(CONFIG.storage.devices)).to.deep.equal(['sda', 'sdb']);
      const content = readFileSync(file, 'utf-8');
      expect(content).to.include('- id: sda # Drive sda');
      expect(content).to.include('# Remove all entries to fill this list');
      expect(readFile().storage.devices[0].mounts).to.deep.equal(['/']);

      // Not filled again, as the list is not empty anymore
      syncDevices('storage', {
        'storage.devices': [drive('sda'), drive('sdb'), drive('sdc')],
      });
      expect(ids(CONFIG.storage.devices)).to.deep.equal(['sda', 'sdb']);

      start();
      syncDevices('storage', {
        'storage.devices': [drive('sda'), drive('sdb'), drive('sdc')],
      });
      expect(ids(CONFIG.storage.devices)).to.deep.equal(['sda', 'sdb']);
      expect(ids(readFile().storage.devices)).to.deep.equal(['sda', 'sdb']);
    });

    it('fills the list again when it is cleared', () => {
      start('storage:\n  devices:\n    - id: sdb\n');
      syncDevices('storage', { 'storage.devices': [drive('sda')] });
      expect(ids(CONFIG.storage.devices)).to.deep.equal(['sdb']);

      start('storage:\n  devices: []\n');
      syncDevices('storage', { 'storage.devices': [drive('sda')] });
      expect(ids(readFile().storage.devices)).to.deep.equal(['sda']);
    });

    it('adds new devices at the end and keeps existing entries', () => {
      start(
        [
          'storage:',
          '  auto_add_new_devices: {enabled: true}',
          '  devices:',
          '    - id: sdb # my drive',
          '      mounts: []',
          '      raid: null',
          '',
        ].join('\n'),
      );
      syncDevices('storage', {
        'storage.devices': [
          drive('sda', ['/']),
          { ...drive('sdb', ['/b']), values: { raid: 'md0', mounts: ['/b'] } },
          drive('sdc'),
        ],
      });

      expect(ids(CONFIG.storage.devices)).to.deep.equal(['sdb', 'sda', 'sdc']);
      const [sdb] = CONFIG.storage.devices;
      expect(sdb?.mounts).to.deep.equal([]);
      expect(sdb?.raid).to.equal(null);

      const content = readFileSync(file, 'utf-8');
      expect(content).to.include('- id: sdb # my drive');
      expect(ids(readFile().storage.devices)).to.deep.equal([
        'sdb',
        'sda',
        'sdc',
      ]);
      expect(readFile().storage.devices[0].mounts).to.deep.equal([]);
    });

    it('applies the legacy device settings after filling the list', () => {
      start(undefined, {
        DASHDOT_FS_DEVICE_FILTER: 'sdb',
        DASHDOT_OVERRIDE_STORAGE_BRANDS: 'sda=X',
        DASHDOT_OVERRIDE_STORAGE_SIZES: 'sda=100,sdb=',
      });
      const detectedDrive = (id: string) => ({
        id,
        brand: '',
        type: '',
        size: 0,
      });
      syncDevices(
        'storage',
        toDetectedEntries({
          drives: [detectedDrive('sda'), detectedDrive('sdb')],
          raids: [],
        }),
        getLegacyStorageConfig([]),
      );

      const summary = (devices: any[]) =>
        devices.map((d) => [d.id, d.enabled, d.mounts, d.override]);
      // The legacy filter is written to the config and disables sdb
      const expected = [
        ['sda', true, null, { brand: 'X', type: null, size: 100 }],
        ['sdb', false, null, { brand: null, type: null, size: null }],
      ];
      expect(
        readFile().storage.auto_add_new_devices.ignored_devices,
      ).to.deep.equal(['sdb']);
      expect(summary(CONFIG.storage.devices)).to.deep.equal(expected);
      expect(summary(readFile().storage.devices)).to.deep.equal(expected);
    });
  });

  describe('DASHDOT_CONFIG', () => {
    it('takes precedence over the legacy device settings, but is not written', () => {
      start(undefined, {
        DASHDOT_OVERRIDE_STORAGE_BRANDS: 'sda=Legacy',
        DASHDOT_CONFIG:
          '{storage: {devices: [{id: sda, override: {brand: Env}}]}}',
      });
      syncDevices(
        'storage',
        { 'storage.devices': [drive('sda')] },
        getLegacyStorageConfig([]),
      );
      expect(CONFIG.storage.devices[0]?.override.brand).to.equal('Env');
      expect(readFile().storage.devices[0].override.brand).to.equal('Legacy');
    });
  });

  describe('GPUs', () => {
    it('uses the bus address as id, or the index', () => {
      expect(getGpuId(NVIDIA, 3)).to.equal('00000000:01:00.0');
      expect(getGpuId(controller({ busAddress: '' }), 3)).to.equal('3');
      expect(getGpuId(controller({ pciBus: '0000:02:00.0' }), 3)).to.equal(
        '0000:02:00.0',
      );
    });

    it('converts the legacy filters and overrides', () => {
      start(undefined, {
        DASHDOT_GPU_BRAND_FILTER: 'NVIDIA',
        DASHDOT_OVERRIDE_GPU_BRANDS: 'Custom',
        DASHDOT_OVERRIDE_GPU_MEMORIES: '4096',
      });
      const gpus = getDetectedGpus([INTEL, NVIDIA]);
      expect(gpus.map((g) => [g.brand, g.model])).to.deep.equal([
        ['Intel', 'UHD Graphics 630'],
        ['NVIDIA', 'GeForce RTX 3080'],
      ]);

      syncDevices(
        'gpu',
        {
          'gpu.devices': gpus.map((g) => ({
            id: g.id,
            values: isInGpuFilter(g) ? undefined : { enabled: false },
          })),
        },
        getLegacyGpuConfig(gpus),
      );

      const [intel, nvidia] = CONFIG.gpu.devices;
      expect(intel?.enabled).to.equal(false);
      expect(nvidia?.enabled).to.equal(true);
      // The overrides are applied to the shown GPUs, in order
      expect(nvidia?.override).to.deep.equal({
        brand: 'Custom',
        model: null,
        memory: 4096,
      });
      expect(readFile().gpu.devices).to.deep.equal(CONFIG.gpu.devices);
    });
  });
});
