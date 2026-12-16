import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getDefaultConfig } from '@dashdot/config';
import {
  applyYamlConfig,
  completeConfigDocument,
  createConfigDocument,
  loadConfig,
  stringifyConfigDocument,
} from '@dashdot/config-loader';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse, parseDocument } from 'yaml';
import {
  addDevicesToDocument,
  mergeDetectedDevices,
} from '../src/config/devices';

describe('Config', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dashdot-config-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const load = (env: Record<string, string> = {}, writeFile = true) =>
    loadConfig({ env, cwd: dir, writeFile });

  const configFile = () => path.join(dir, 'config', 'dashdot.yaml');
  const writeConfig = (content: string) => {
    mkdirSync(path.dirname(configFile()), { recursive: true });
    writeFileSync(configFile(), content);
  };

  describe('Generated file', () => {
    it('contains all default values', () => {
      const doc = createConfigDocument();
      expect(parse(stringifyConfigDocument(doc))).to.deep.equal(
        getDefaultConfig(),
      );
    });

    it('links to the schema and docs instead of describing each option', () => {
      const content = stringifyConfigDocument(createConfigDocument());
      expect(content).to.match(/^# yaml-language-server: \$schema=/);
      expect(content).to.contain('https://getdashdot.com/docs/configuration');
      // Header + one comment per toggles option (widgets + 6 label lists)
      // and per device list
      expect(content.match(/^\s*#/gm)).to.have.length(4 + 7 + 2);
      expect(content).to.contain(
        '  # Remove all entries to fill this list with the detected devices again\n  devices: []',
      );
      expect(content).to.contain(
        '  cores_toggle_mode: toggle\n  # Order matters: shown in this order, set to false to hide\n  labels:\n    brand: true',
      );
    });

    it('is created on first startup', () => {
      const { config, warnings } = load();
      expect(warnings).to.deep.equal([]);
      expect(config).to.deep.equal(getDefaultConfig());
      expect(parse(readFileSync(configFile(), 'utf-8'))).to.deep.equal(
        getDefaultConfig(),
      );
    });

    it('is not created if writing is disabled', () => {
      load({}, false);
      expect(() => readFileSync(configFile())).to.throw();
    });

    it('can be placed somewhere else', () => {
      load({ DASHDOT_CONFIG_FILE: 'custom/a.yaml' });
      expect(() =>
        readFileSync(path.join(dir, 'custom/a.yaml')),
      ).not.to.throw();
    });
  });

  describe('Existing file', () => {
    it('is read', () => {
      writeConfig(
        'cpu:\n  temps:\n    enabled: true\n  widget:\n    poll_interval: 500\n',
      );
      const { config } = load();
      expect(config.cpu.widget.poll_interval).to.equal(500);
      expect(config.cpu.temps.enabled).to.equal(true);
      expect(config.ram.widget.poll_interval).to.equal(1000);
      expect(config.general.color_scheme).to.equal('auto');
    });

    it('gets missing options added, keeping values and comments', () => {
      writeConfig('# top\ncpu:\n  # mine\n  cores_toggle_mode: average\n');
      load();
      const content = readFileSync(configFile(), 'utf-8');
      expect(content).to.contain('# top\ncpu:');
      expect(content).to.contain('  # mine\n  cores_toggle_mode: average');
      expect(parse(content)).to.deep.equal({
        ...getDefaultConfig(),
        cpu: { ...getDefaultConfig().cpu, cores_toggle_mode: 'average' },
      });

      // Running again does not change anything
      load();
      expect(readFileSync(configFile(), 'utf-8')).to.equal(content);
    });

    it('fills empty sections and files', () => {
      const doc = parseDocument('gpu:\n');
      completeConfigDocument(doc);
      expect(doc.toJS()).to.deep.equal(getDefaultConfig());

      const empty = parseDocument('');
      completeConfigDocument(empty);
      expect(empty.toJS()).to.deep.equal(getDefaultConfig());

      // A file with only a comment gets the header too
      const comment = parseDocument('# mine\n');
      completeConfigDocument(comment);
      const content = stringifyConfigDocument(comment);
      expect(content).to.match(/^# yaml-language-server/);
      expect(content).to.contain('# mine');
    });

    it('reports a section that is not a map once', () => {
      writeConfig('cpu: 5\n');
      expect(() => load({}, false)).to.throw(
        'The config is invalid:\n- "cpu" in the config file needs to be a map.',
      );
    });

    it('warns about the changes that could not be saved', () => {
      writeFileSync(path.join(dir, 'blocker'), '');
      const { config, warnings } = load({
        DASHDOT_CONFIG_FILE: 'blocker/dashdot.yaml',
        DASHDOT_PORT: '4000',
      });
      expect(config.server.port).to.equal(4000);
      expect(warnings).to.have.length(2);
      expect(warnings[0]).to.contain('not saved');
      expect(warnings[0]).to.contain('creating the config file');
      expect(warnings[0]).to.contain('DASHDOT_PORT');
    });

    it('throws on syntax errors', () => {
      writeConfig('cpu: [\n');
      expect(() => load()).to.throw(/Could not parse the config file/);
    });

    it('reports invalid values and unknown keys', () => {
      const config = getDefaultConfig();
      const warnings: string[] = [];
      applyYamlConfig(
        config,
        {
          cpu: { widget: { poll_interval: 'abc' }, temps: { mode: 'max' } },
          general: { widgets: ['cpu', 'foo'] },
          foo: 1,
        },
        warnings,
      );
      expect(config.cpu.widget.poll_interval).to.equal(1000);
      expect(config.cpu.temps.mode).to.equal('max');
      expect(Object.entries(config.general.widgets)).to.deep.equal(
        Object.entries(getDefaultConfig().general.widgets),
      );
      expect(warnings).to.have.length(3);
    });

    it('only accepts maps for toggles and lists for collections', () => {
      const config = getDefaultConfig();
      const warnings: string[] = [];
      applyYamlConfig(
        config,
        {
          general: { widgets: ['cpu', 'ram'] },
          cpu: { labels: 'brand,model' },
          storage: { devices: 'sda,sdb' },
        },
        warnings,
      );
      expect(config).to.deep.equal(getDefaultConfig());
      expect(warnings).to.have.length(3);
    });
  });

  describe('Devices', () => {
    it('are read from the file', () => {
      const config = getDefaultConfig();
      const warnings: string[] = [];
      applyYamlConfig(
        config,
        {
          storage: {
            devices: [
              { id: 'sda', override: { brand: 'Samsung' } },
              { id: 'sdb', enabled: false, override: { size: 'abc' } },
              { id: 'SDA' },
              { enabled: true },
              { id: 'sdc' },
            ],
          },
          gpu: { devices: [{ id: 0, foo: 1 }] },
        },
        warnings,
      );
      expect(config.storage.devices).to.deep.equal([
        {
          id: 'sda',
          enabled: true,
          virtual: false,
          raid: null,
          mounts: null,
          override: { brand: 'Samsung', type: null, size: null },
        },
        {
          id: 'sdb',
          enabled: false,
          virtual: false,
          raid: null,
          mounts: null,
          override: { brand: null, type: null, size: null },
        },
        {
          id: 'sdc',
          enabled: true,
          virtual: false,
          raid: null,
          mounts: null,
          override: { brand: null, type: null, size: null },
        },
      ]);
      expect(config.gpu.devices.map((d) => d.id)).to.deep.equal(['0']);
      // invalid size, duplicate id, missing id, unknown key
      expect(warnings).to.have.length(4);
    });

    it('get missing options added in the file', () => {
      const doc = parseDocument('storage:\n  devices:\n    - id: sda # mine\n');
      completeConfigDocument(doc);
      expect(stringifyConfigDocument(doc)).to.contain(
        '    - id: sda # mine\n      enabled: true\n      virtual: false\n      raid: null\n      mounts: null\n      override:\n        brand: null',
      );
    });

    it('are added to the file with a description', () => {
      const doc = createConfigDocument();
      addDevicesToDocument(doc, 'storage.devices', [
        { id: 'sda', label: 'Samsung, SSD, 1 TiB', values: { mounts: ['/'] } },
        { id: 'sdb' },
      ]);
      // Already present devices are not added again
      addDevicesToDocument(doc, 'storage.devices', [{ id: 'SDA' }]);

      const content = stringifyConfigDocument(doc);
      expect(content).to.contain(
        '  devices:\n    - id: sda # Samsung, SSD, 1 TiB\n      enabled: true\n      virtual: false\n      raid: null\n      mounts: [/]\n      override:\n        brand: null\n        type: null\n        size: null\n    - id: sdb\n',
      );
      expect(parse(content).storage.devices).to.have.length(2);
    });

    it('are merged with the detected ones', () => {
      const entry = (id: string, values: object = {}) => ({
        id,
        enabled: true,
        virtual: false,
        raid: null as string | null,
        mounts: null as string[] | null,
        override: { brand: null, type: null, size: null },
        ...values,
      });
      const detected = [
        { id: 'sda', values: { mounts: ['/a'] } },
        { id: 'sdb', values: { raid: 'md0', mounts: ['/b'], enabled: false } },
      ];

      // Entries are not changed, ids are adjusted
      const kept = mergeDetectedDevices(
        'storage.devices',
        [entry('SDB')],
        detected,
        false,
      );
      expect(kept.added).to.deep.equal([]);
      expect(
        kept.list.map((d) => [d.id, d.enabled, d.raid, d.mounts]),
      ).to.deep.equal([['sdb', true, null, null]]);

      // New devices are added at the end, with their detected values
      const appended = mergeDetectedDevices(
        'storage.devices',
        [entry('sda')],
        detected,
        true,
      );
      expect(appended.added.map((d) => d.id)).to.deep.equal(['sdb']);
      expect(
        appended.list.map((d) => [d.id, d.enabled, d.raid, d.mounts]),
      ).to.deep.equal([
        ['sda', true, null, null],
        ['sdb', false, 'md0', ['/b']],
      ]);
    });
  });

  describe('Environment variables', () => {
    it('applies DASHDOT_CONFIG without writing it to the config file', () => {
      writeConfig(
        [
          'cpu:',
          '  cores_toggle_mode: average',
          '  labels: {model: true, brand: true, cores: false, threads: false, frequency: false}',
          'storage:',
          '  devices:',
          '    - id: sda',
          '      mounts: [/]',
          '    - id: sdb',
          '      override: {brand: WD}',
          '',
        ].join('\n'),
      );
      const env = {
        DASHDOT_CONFIG: [
          'cpu:',
          '  temps: {enabled: true}',
          '  labels: {cores: true, brand: false}',
          'storage:',
          '  devices:',
          '    - id: sdb',
          '      enabled: false',
          '    - id: pool',
          '      virtual: true',
          '',
        ].join('\n'),
      };
      const { config, warnings } = load(env);
      expect(warnings).to.deep.equal([]);
      // Maps are merged
      expect(config.cpu.cores_toggle_mode).to.equal('average');
      expect(config.cpu.temps.enabled).to.equal(true);
      // Partial toggles only change the values, keeping the order
      expect(Object.entries(config.cpu.labels)).to.deep.equal([
        ['model', true],
        ['brand', false],
        ['cores', true],
        ['threads', false],
        ['frequency', false],
      ]);
      // Devices are merged by id
      expect(
        config.storage.devices.map((d) => [
          d.id,
          d.enabled,
          d.virtual,
          d.mounts,
          d.override.brand,
        ]),
      ).to.deep.equal([
        ['sda', true, false, ['/'], null],
        ['sdb', false, false, null, 'WD'],
        ['pool', true, true, null, null],
      ]);
      // The values are not written to the config file
      const after = readFileSync(configFile(), 'utf-8');
      expect(parse(after).cpu.temps.enabled).to.equal(false);
      expect(parse(after).cpu.labels.brand).to.equal(true);
      expect(
        parse(after).storage.devices.map((d: { id: string }) => d.id),
      ).to.deep.equal(['sda', 'sdb']);
      expect(parse(after).storage.devices[1].enabled).to.equal(true);

      // A second start does not change the file anymore
      load(env);
      expect(readFileSync(configFile(), 'utf-8')).to.equal(after);
    });

    it('accepts single line YAML in DASHDOT_CONFIG', () => {
      const { config } = load(
        {
          DASHDOT_CONFIG:
            '{server: {port: 4000}, general: {use_imperial: true}}',
        },
        false,
      );
      expect(config.server.port).to.equal(4000);
      expect(config.general.use_imperial).to.equal(true);
    });

    it('throws on syntax errors in DASHDOT_CONFIG', () => {
      expect(() => load({ DASHDOT_CONFIG: 'cpu: [' }, false)).to.throw(
        /DASHDOT_CONFIG/,
      );
    });

    it('supports the legacy variables', () => {
      const { config, warnings, legacyRuntime } = load(
        {
          DASHDOT_PORT: '4000',
          DASHDOT_ENABLE_CPU_TEMPS: 'true',
          DASHDOT_WIDGET_LIST: 'os,cpu,gpu',
          DASHDOT_FS_TYPE_FILTER: '',
          DASHDOT_FS_DEVICE_FILTER: 'sdc',
          DASHDOT_OVERRIDE_STORAGE_SIZES: 'sda=100,sdb=200',
          DASHDOT_OVERRIDE_STORAGE_BRANDS: 'sda=Samsung',
          DASHDOT_OVERRIDE_GPU_BRANDS: 'Intel,,Nvidia',
          DASHDOT_GPU_BRAND_FILTER: 'Nvidia',
          DASHDOT_OVERRIDE_CPU_CORES: '',
          DASHDOT_DISABLE_INTEGRATIONS: 'true',
          DASHDOT_RUNNING_IN_DOCKER: 'true',
          DASHDOT_IMAGE: 'base',
        },
        false,
      );
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.contain('DASHDOT_PORT');
      expect(warnings[0]).to.contain('DASHDOT_GPU_BRAND_FILTER');
      expect(warnings[0]).not.to.contain('DASHDOT_RUNNING_IN_DOCKER');
      expect(config.server.port).to.equal(4000);
      expect(config.server.enable_integrations).to.equal(false);
      expect(config.cpu.temps.enabled).to.equal(true);
      expect(Object.entries(config.general.widgets)).to.deep.equal([
        ['os', true],
        ['cpu', true],
        ['gpu', true],
        ['storage', false],
        ['ram', false],
        ['network', false],
      ]);
      // Filters are written to the config
      expect(
        config.storage.auto_add_new_devices.ignored_fs_types,
      ).to.deep.equal([]);
      expect(config.storage.auto_add_new_devices.ignored_devices).to.deep.equal(
        ['sdc'],
      );
      expect(config.gpu.auto_add_new_devices.brand_filter).to.deep.equal([
        'Nvidia',
      ]);
      // Device overrides are applied to the detected devices
      expect(config.storage.devices).to.deep.equal([]);
      expect(legacyRuntime).to.deep.equal({
        OVERRIDE_STORAGE_SIZES: ['sda=100', 'sdb=200'],
        OVERRIDE_STORAGE_BRANDS: ['sda=Samsung'],
        OVERRIDE_GPU_BRANDS: ['Intel', null, 'Nvidia'],
      });
      expect(config.cpu.override.cores).to.equal(null);
    });

    it('writes the legacy variables to the config file', () => {
      writeConfig(
        '# mine\ncpu:\n  temps:\n    # temps\n    enabled: false # keep\nstorage:\n  devices:\n    - id: sda # detected\n      mounts: [/]\n',
      );
      const { warnings } = load({
        DASHDOT_ENABLE_CPU_TEMPS: 'true',
        DASHDOT_WIDGET_LIST: 'os,cpu',
        DASHDOT_OVERRIDE_STORAGE_BRANDS: 'sda=Samsung,sdb=WD',
        DASHDOT_RUNNING_IN_DOCKER: 'true',
      });
      expect(warnings).to.have.length(1);
      expect(warnings[0]).to.contain('have been written to the config file');

      const content = readFileSync(configFile(), 'utf-8');
      // Comments are kept
      expect(content).to.contain('# mine\ncpu:');
      expect(content).to.contain('    # temps\n    enabled: true # keep');
      expect(content).to.contain('    - id: sda # detected');

      const data = parse(content);
      expect(data.cpu.temps.enabled).to.equal(true);
      expect(Object.keys(data.general.widgets)).to.deep.equal([
        'os',
        'cpu',
        'storage',
        'ram',
        'network',
        'gpu',
      ]);
      expect(data.general.widgets.storage).to.equal(false);
      // Variables of the Docker image are not written
      expect(data.server).not.to.have.property('running_in_docker');
      // Device settings are written when the devices are synced
      expect(
        data.storage.devices.map((d: any) => [
          d.id,
          d.mounts,
          d.override.brand,
        ]),
      ).to.deep.equal([['sda', ['/'], null]]);

      // A second start does not change the file anymore
      load({
        DASHDOT_ENABLE_CPU_TEMPS: 'true',
        DASHDOT_WIDGET_LIST: 'os,cpu',
        DASHDOT_OVERRIDE_STORAGE_BRANDS: 'sda=Samsung,sdb=WD',
      });
      expect(readFileSync(configFile(), 'utf-8')).to.equal(content);
    });

    it('follows the precedence defaults < file < legacy env < DASHDOT_CONFIG', () => {
      writeConfig('server:\n  port: 1000\n  routing_path: /file\n');
      const { config } = load({
        DASHDOT_PORT: '2000',
        DASHDOT_ROUTING_PATH: '/legacy',
        DASHDOT_CONFIG: 'server:\n  port: 3000\n',
      });
      expect(config.server.port).to.equal(3000);
      expect(config.server.routing_path).to.equal('/legacy');
      // Only the legacy values are written to the file
      const data = parse(readFileSync(configFile(), 'utf-8'));
      expect(data.server.port).to.equal(2000);
      expect(data.server.routing_path).to.equal('/legacy');
    });

    it('does not report the variables of the Docker image as legacy', () => {
      const { config, warnings } = load(
        { DASHDOT_RUNNING_IN_DOCKER: 'true', DASHDOT_IMAGE: 'base' },
        false,
      );
      expect(config).to.deep.equal(getDefaultConfig());
      expect(warnings).to.deep.equal([]);
    });

    it('throws on invalid values and unknown options', () => {
      const load_ = () =>
        load(
          {
            DASHDOT_PORT: 'abc',
            DASHDOT_CONFIG:
              '{cpu: {foo: 1, widget: {poll_interval: abc}, temps: {mode: min}, labels: {foo: true}}}',
          },
          false,
        );
      expect(load_).to.throw(/The config is invalid/);
      // All errors are reported at once
      const message = (() => {
        try {
          load_();
        } catch (e) {
          return (e as Error).message;
        }
      })();
      expect(message?.split('\n- ')).to.have.length(6);
      expect(message).to.contain(
        'Invalid value for "server.port" in the legacy environment variables',
      );
      expect(message).to.contain('Unknown option "cpu.foo" in DASHDOT_CONFIG');
    });

    it('does not write the config file if it is invalid', () => {
      expect(() => load({ DASHDOT_CONFIG: '{cpu: {foo: 1}}' })).to.throw();
      expect(() => readFileSync(configFile())).to.throw();
    });

    it('warns about unknown environment variables', () => {
      const { config, warnings } = load(
        { DASHDOT_FOO: '1', DASHDOT_CPU__POLL_INTERVAL: '500' },
        false,
      );
      expect(config).to.deep.equal(getDefaultConfig());
      expect(warnings).to.have.length(2);
    });
  });
});
