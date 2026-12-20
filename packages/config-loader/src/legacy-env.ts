import {
  CONFIG_SCHEMA,
  type ConfigNode,
  type ConfigOption,
  LEGACY_ENV_MAP,
  LEGACY_RUNTIME_ENV,
  type LegacyRuntimeEnv,
} from '@dashdot/config';

/*
 * Support for the environment variables from before the YAML config.
 */

const ENV_PREFIX = 'DASHDOT_';
/** The environment variable to pass (parts of) the config as YAML */
export const CONFIG_ENV = `${ENV_PREFIX}CONFIG`;
export const CONFIG_FILE_ENV = `${ENV_PREFIX}CONFIG_FILE`;

/**
 * Environment variables with the `DASHDOT_` prefix, that are not legacy
 * (`IMAGE` and `RUNNING_IN_DOCKER` are set by the Docker images, `ROLE` and
 * `AGENT_SOCKET` are in `role.ts`)
 */
const NON_LEGACY_ENV = [
  'CONFIG',
  'CONFIG_FILE',
  'IMAGE',
  'RUNNING_IN_DOCKER',
  'ROLE',
  'AGENT_SOCKET',
];

/** Splits a comma separated string into its (trimmed) items */
const splitList = (raw: string): string[] =>
  raw.trim() === '' ? [] : raw.split(',').map((s) => s.trim());

/** Splits a key-value pair (e.g. `sda=Samsung`) */
export const splitPair = (pair: string): [string, string] => {
  const idx = pair.indexOf('=');
  return idx === -1
    ? [pair, '']
    : [pair.slice(0, idx).trim(), pair.slice(idx + 1).trim()];
};

/** Invalid numbers are kept as strings, so that they are reported */
export const toNumber = (value: string | null | undefined) =>
  value == null || Number.isNaN(Number(value)) ? value : Number(value);

/** The option at a path */
const getOption = (segments: string[]): ConfigOption<any> | undefined => {
  let node: ConfigNode | undefined = CONFIG_SCHEMA;
  for (const segment of segments) {
    if (node?.kind !== 'section') return undefined;
    node = node.children[segment];
  }
  return node?.kind === 'option' ? node : undefined;
};

/**
 * Converts the string of a legacy environment variable to the type of the
 * option. Values that cannot be converted are returned as they are, so that
 * they are reported as invalid when the config is read.
 */
const parseLegacyValue = (segments: string[], raw: string): unknown => {
  const option = getOption(segments);
  const value = raw.trim();
  if (value === '' && option?.nullable) return null;

  switch (option?.type) {
    case 'number':
      return value !== '' && !Number.isNaN(Number(value)) ? Number(value) : raw;
    case 'boolean':
      if (['true', '1', 'yes', 'on'].includes(value.toLowerCase())) return true;
      if (['false', '0', 'no', 'off'].includes(value.toLowerCase()))
        return false;
      return raw;
    case 'list':
      return splitList(value).filter((item) => item !== '');
    case 'toggles': {
      // A list of the enabled items, in order (e.g. `os,cpu,ram`)
      const enabled = splitList(value);
      const disabled = Object.keys(option.default).filter(
        (k) => !enabled.includes(k),
      );
      return Object.fromEntries([
        ...enabled.map((k) => [k, true]),
        ...disabled.map((k) => [k, false]),
      ]);
    }
    default:
      return value;
  }
};

const isRuntimeEnv = (
  key: string,
): key is (typeof LEGACY_RUNTIME_ENV)[number] =>
  (LEGACY_RUNTIME_ENV as readonly string[]).includes(key);

const setPath = (
  obj: Record<string, unknown>,
  segments: string[],
  value: unknown,
) => {
  let current = obj;
  for (const segment of segments.slice(0, -1)) {
    current[segment] ??= {};
    current = current[segment] as Record<string, unknown>;
  }
  current[segments.at(-1) as string] = value;
};

/**
 * Converts the environment variables from before the YAML config to a
 * (partial) config object, that is applied and written to the config file.
 *
 * Device settings can only be mapped to the detected devices, so they are
 * written to `legacyRuntime` (see `LEGACY_RUNTIME_ENV`).
 */
export const getLegacyEnvConfig = (
  env: Record<string, string | undefined>,
  warnings: string[] = [],
  legacyRuntime: LegacyRuntimeEnv = {},
): { data: Record<string, unknown>; used: string[] } => {
  const data: Record<string, unknown> = {};
  const used: string[] = [];

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith(ENV_PREFIX) || value === undefined) continue;
    const key = name.slice(ENV_PREFIX.length);
    if (NON_LEGACY_ENV.includes(key)) continue;

    const target = LEGACY_ENV_MAP[key];
    if (target !== undefined) {
      used.push(name);
      const segments = target.path.split('.');
      const parsed = parseLegacyValue(segments, value);
      const inverted = target.invert && typeof parsed === 'boolean';
      setPath(data, segments, inverted ? !parsed : parsed);
    } else if (isRuntimeEnv(key)) {
      used.push(name);
      legacyRuntime[key] = splitList(value).map((v) => (v === '' ? null : v));
    } else {
      warnings.push(`Unknown environment variable "${name}", ignoring it.`);
    }
  }

  return { data, used };
};

/**
 * The warning for legacy environment variables, which are written to the
 * config file, but still override it as long as they are set.
 */
export const legacyEnvWarning = (
  used: string[],
  configFile: string,
  written: boolean,
) =>
  `The environment variables ${used.join(', ')} are deprecated and will be removed in a future version. ` +
  (written
    ? `Their values have been written to the config file "${configFile}". `
    : '') +
  'Please remove them and use the config file instead (as long as they are set, they override the config file on every start). ' +
  'See https://getdashdot.com/docs/configuration';
