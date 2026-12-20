/*
 * The config summary of the `info` command.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { getDefaultConfig, isPlainObject } from '@dashdot/config';
import {
  CONFIG_ENV,
  CONFIG_FILE_ENV,
  DEFAULT_CONFIG_FILE,
  getLegacyEnvConfig,
  loadConfig,
} from '@dashdot/config-loader';
import { REDACTED } from './redact';

/** Options that may contain secrets */
const SECRET_KEY = /pass(word)?|secret|token|api_?key|auth|credential/i;

/** Options that contain personal information */
const PERSONAL_PATHS = ['os.host.custom'];

/** Replaces the values of secret options in an object */
const redactDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(redactDeep);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      SECRET_KEY.test(key) && v != null ? REDACTED : redactDeep(v),
    ]),
  );
};

/**
 * Removes `null` values (the defaults of most options) and the objects that
 * are empty because of that, to keep the output short
 */
const withoutNulls = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutNulls);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, v]) => [key, withoutNulls(v)] as const)
      .filter(
        ([, v]) =>
          v !== null && !(isPlainObject(v) && Object.keys(v).length === 0),
      ),
  );
};

const formatValue = (path: string, key: string, value: unknown): string => {
  if (
    value != null &&
    (SECRET_KEY.test(key) || PERSONAL_PATHS.includes(path))
  ) {
    return REDACTED;
  }
  return JSON.stringify(withoutNulls(redactDeep(value)));
};

/**
 * The options that differ from their default values, as `[path, value]`.
 * The items of lists of objects (e.g. `storage.devices`) are listed one by
 * one. Secrets and personal information are redacted.
 */
export const getChangedOptions = (
  defaults: unknown,
  config: unknown,
  keys: string[] = [],
  changed: [string, string][] = [],
): [string, string][] => {
  if (isPlainObject(config) && isPlainObject(defaults)) {
    for (const key of Object.keys(config)) {
      getChangedOptions(defaults[key], config[key], [...keys, key], changed);
    }
    return changed;
  }
  if (JSON.stringify(defaults) === JSON.stringify(config)) return changed;

  const path = keys.join('.');
  const key = keys.at(-1) ?? '';
  if (Array.isArray(config) && config.some(isPlainObject)) {
    config.forEach((item, i) => {
      changed.push([`${path}[${i}]`, formatValue(path, key, item)]);
    });
  } else {
    changed.push([path, formatValue(path, key, config)]);
  }
  return changed;
};

export type ConfigSummary = {
  /** The path of the config file, as configured */
  file: string;
  fileExists: boolean;
  /** Whether `DASHDOT_CONFIG` is set */
  envConfig: boolean;
  /** The legacy environment variables in use */
  legacyEnv: string[];
  /** The options that differ from the defaults (see `getChangedOptions`) */
  changed: [string, string][];
  warnings: string[];
  /** Why the config is invalid */
  error?: string;
};

/**
 * Loads the config like the server does, without changing the config file,
 * and summarizes it.
 */
export const getConfigSummary = (
  env: Record<string, string | undefined> = process.env,
  cwd = process.cwd(),
): ConfigSummary => {
  const file = env[CONFIG_FILE_ENV] ?? DEFAULT_CONFIG_FILE;
  const summary: ConfigSummary = {
    file,
    fileExists: existsSync(path.resolve(cwd, file)),
    envConfig: (env[CONFIG_ENV] ?? '').trim() !== '',
    legacyEnv: getLegacyEnvConfig(env).used,
    changed: [],
    warnings: [],
  };

  try {
    const { config, warnings } = loadConfig({ env, cwd, writeFile: false });
    summary.changed = getChangedOptions(getDefaultConfig(), config);
    summary.warnings = warnings;
  } catch (e) {
    summary.error = (e as Error).message;
  }
  return summary;
};
