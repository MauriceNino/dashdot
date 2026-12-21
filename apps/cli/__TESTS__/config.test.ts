import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getDefaultConfig } from '@dashdot/config';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getChangedOptions, getConfigSummary } from '../src/config';
import { REDACTED } from '../src/redact';

describe('Changed options', () => {
  it('lists only the options that differ from the defaults', () => {
    const defaults = { server: { port: 3001, title: 'Dashdot' }, list: [1] };
    const config = { server: { port: 3055, title: 'Dashdot' }, list: [1, 2] };

    expect(getChangedOptions(defaults, config)).to.deep.equal([
      ['server.port', '3055'],
      ['list', '[1,2]'],
    ]);
  });

  it('lists the items of lists of objects one by one, without null values', () => {
    const defaults = { devices: [] };
    const config = {
      devices: [
        { id: 'sda', mounts: null, override: { brand: null } },
        { id: 'sdb', mounts: ['/mnt/b'], override: { brand: 'WD' } },
      ],
    };

    expect(getChangedOptions(defaults, config)).to.deep.equal([
      ['devices[0]', '{"id":"sda"}'],
      [
        'devices[1]',
        '{"id":"sdb","mounts":["/mnt/b"],"override":{"brand":"WD"}}',
      ],
    ]);
  });

  it('redacts secrets, also inside of lists', () => {
    const defaults = { auth: { password: null, api_key: null }, items: [] };
    const config = {
      auth: { password: 'hunter2', api_key: 'abc' },
      items: [{ id: 'a', token: 'xyz' }],
    };

    expect(getChangedOptions(defaults, config)).to.deep.equal([
      ['auth.password', REDACTED],
      ['auth.api_key', REDACTED],
      ['items[0]', `{"id":"a","token":"${REDACTED}"}`],
    ]);
  });

  it('redacts the custom host name', () => {
    const defaults = { os: { host: { custom: null } } };
    const config = { os: { host: { custom: 'my-server' } } };

    expect(getChangedOptions(defaults, config)).to.deep.equal([
      ['os.host.custom', REDACTED],
    ]);
  });

  it('does not redact unset secrets', () => {
    expect(
      getChangedOptions({ password: 'default' }, { password: null }),
    ).to.deep.equal([['password', 'null']]);
  });
});

describe('Config summary', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dashdot-cli-config-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('uses the defaults without a config file, and does not create it', () => {
    const summary = getConfigSummary({}, dir);

    expect(summary).to.deep.include({
      file: './config/dashdot.yaml',
      fileExists: false,
      envConfig: false,
      legacyEnv: [],
      changed: [],
    });
    expect(summary.error).to.equal(undefined);
    expect(getConfigSummary({}, dir).fileExists).to.equal(false);
  });

  it('reads the config file, DASHDOT_CONFIG and legacy env vars', () => {
    mkdirSync(path.join(dir, 'config'));
    writeFileSync(
      path.join(dir, 'config/dashdot.yaml'),
      'server:\n  port: 3055\n',
    );

    const summary = getConfigSummary(
      {
        DASHDOT_CONFIG: 'general:\n  page_title: Home',
        DASHDOT_PAGE_TITLE: 'Legacy',
      },
      dir,
    );

    expect(summary.fileExists).to.equal(true);
    expect(summary.envConfig).to.equal(true);
    expect(summary.legacyEnv).to.deep.equal(['DASHDOT_PAGE_TITLE']);
    expect(summary.changed).to.deep.include(['server.port', '3055']);
    // DASHDOT_CONFIG takes precedence over the legacy variables
    expect(summary.changed).to.deep.include(['general.page_title', '"Home"']);
    expect(summary.error).to.equal(undefined);
  });

  it('uses the file of DASHDOT_CONFIG_FILE', () => {
    writeFileSync(path.join(dir, 'custom.yaml'), 'server:\n  port: 4000\n');

    const summary = getConfigSummary(
      { DASHDOT_CONFIG_FILE: './custom.yaml' },
      dir,
    );

    expect(summary.file).to.equal('./custom.yaml');
    expect(summary.fileExists).to.equal(true);
    expect(summary.changed).to.deep.equal([['server.port', '4000']]);
  });

  it('reports an invalid config', () => {
    const summary = getConfigSummary(
      { DASHDOT_CONFIG: 'server:\n  port: not-a-port' },
      dir,
    );

    expect(summary.error).to.match(/invalid/i);
    expect(summary.changed).to.deep.equal([]);
  });

  it('compares against the defaults of the config package', () => {
    const summary = getConfigSummary({}, dir);
    expect(
      getChangedOptions(getDefaultConfig(), getDefaultConfig()),
    ).to.deep.equal(summary.changed);
  });
});
