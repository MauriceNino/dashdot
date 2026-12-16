import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  CONFIG_SCHEMA,
  type Config,
  getDefaultConfig,
  isPlainObject,
  type LegacyRuntimeEnv,
  readConfigNode,
} from '@dashdot/config';
import { type Document, parseDocument } from 'yaml';
import {
  completeConfigDocument,
  createConfigDocument,
  saveConfigFile,
  stringifyConfigDocument,
  writeValuesToDocument,
} from './file';
import {
  CONFIG_ENV,
  CONFIG_FILE_ENV,
  getLegacyEnvConfig,
  legacyEnvWarning,
} from './legacy-env';

export const DEFAULT_CONFIG_FILE = './config/dashdot.yaml';

/**
 * Applies the values of a parsed YAML config to the given config object.
 * Invalid values and unknown keys are added to `errors`.
 */
export const applyYamlConfig = (
  config: Config,
  data: unknown,
  errors: string[] = [],
  source?: string,
) => {
  if (data == null) return;
  Object.assign(
    config,
    readConfigNode(CONFIG_SCHEMA, data, config, [], errors, source),
  );
};

/**
 * Parses the YAML of the `DASHDOT_CONFIG` environment variable.
 */
const parseEnvConfig = (content: string): unknown => {
  const doc = parseDocument(content);
  if (doc.errors.length > 0) {
    throw new Error(
      `Could not parse the ${CONFIG_ENV} environment variable:\n${doc.errors
        .map((e) => e.message)
        .join('\n')}`,
    );
  }
  return doc.toJS();
};

export type LoadConfigOptions = {
  env: Record<string, string | undefined>;
  cwd: string;
  /** Whether the config file may be read (defaults to `true`) */
  readFile?: boolean;
  /** Whether the config file may be created/updated */
  writeFile: boolean;
};

export type LoadConfigResult = {
  config: Config;
  configFile: string;
  /** Legacy environment variables that are applied to detected devices */
  legacyRuntime: LegacyRuntimeEnv;
  /**
   * The partial config of `DASHDOT_CONFIG`, which is applied again after the
   * legacy device settings (to keep its precedence)
   */
  envConfig?: Record<string, unknown>;
  info: string[];
  warnings: string[];
};

/** The messages collected while loading the config */
type LoadLog = {
  info: string[];
  warnings: string[];
  /** The changes to the config file, listed if it cannot be written */
  changes: string[];
};

/**
 * Reads the config file and adds the missing options. If it does not exist
 * (or may not be read), a document with the default values is created.
 */
const readConfigDocument = (
  file: string,
  readFile: boolean,
  log: LoadLog,
): { doc: Document; original?: string; added: string[] } => {
  if (!readFile || !existsSync(file)) {
    log.changes.push('creating the config file');
    return { doc: createConfigDocument(), added: [] };
  }

  const original = readFileSync(file, 'utf-8');
  const doc = parseDocument(original);
  if (doc.errors.length > 0) {
    throw new Error(
      `Could not parse the config file "${file}":\n${doc.errors
        .map((e) => e.message)
        .join('\n')}`,
    );
  }
  log.info.push(`Using config file "${file}".`);

  const added = completeConfigDocument(doc);
  if (added.length > 0) {
    log.changes.push(`missing options (${added.join(', ')})`);
  }
  return { doc, original, added };
};

/**
 * Reads the partial config of the `DASHDOT_CONFIG` environment variable.
 */
const readEnvConfig = (
  env: Record<string, string | undefined>,
  log: LoadLog,
): Record<string, unknown> | undefined => {
  const content = env[CONFIG_ENV];
  if (content === undefined || content.trim() === '') return undefined;

  const data = parseEnvConfig(content);
  if (!isPlainObject(data)) {
    throw new Error(
      `The ${CONFIG_ENV} environment variable needs to contain a map at the top level.`,
    );
  }
  log.info.push(
    `Applied the config from the ${CONFIG_ENV} environment variable.`,
  );
  return data;
};

/**
 * Loads the configuration. Sources (from lowest to highest precedence):
 * defaults, YAML config file, legacy environment variables, the
 * `DASHDOT_CONFIG` environment variable (YAML).
 *
 * The values of the legacy environment variables are written to the config
 * file (to migrate them), while `DASHDOT_CONFIG` is only applied in memory.
 * Throws if any source is malformed, or contains invalid values or unknown
 * options.
 */
export const loadConfig = ({
  env,
  cwd,
  readFile = true,
  writeFile,
}: LoadConfigOptions): LoadConfigResult => {
  const log: LoadLog = { info: [], warnings: [], changes: [] };
  const errors: string[] = [];
  const configFile = path.resolve(
    cwd,
    env[CONFIG_FILE_ENV] ?? DEFAULT_CONFIG_FILE,
  );

  const config = getDefaultConfig();
  const file = readConfigDocument(configFile, readFile, log);
  applyYamlConfig(config, file.doc.toJS(), errors);

  const legacyRuntime: LegacyRuntimeEnv = {};
  const legacy = getLegacyEnvConfig(env, log.warnings, legacyRuntime);
  applyYamlConfig(
    config,
    legacy.data,
    errors,
    'in the legacy environment variables',
  );
  if (legacy.used.length > 0) {
    // Written before DASHDOT_CONFIG is applied, so that only the values of
    // the legacy variables end up in the file
    writeValuesToDocument(file.doc, config, legacy.data);
    log.changes.push(`values of ${legacy.used.join(', ')}`);
  }

  const envConfig = readEnvConfig(env, log);
  applyYamlConfig(config, envConfig, errors, `in ${CONFIG_ENV}`);

  if (errors.length > 0) {
    throw new Error(
      `The config is invalid:\n${errors.map((e) => `- ${e}`).join('\n')}`,
    );
  }

  const saved =
    writeFile &&
    saveConfigFile(
      configFile,
      stringifyConfigDocument(file.doc),
      file.original,
      log.changes,
      log.warnings,
    );

  if (saved && file.original === undefined) {
    log.info.push(
      `Created config file with default values at "${configFile}".`,
    );
  } else if (saved && file.added.length > 0) {
    log.info.push(
      `Added missing options to the config file: ${file.added.join(', ')}`,
    );
  }
  if (legacy.used.length > 0) {
    log.warnings.push(legacyEnvWarning(legacy.used, configFile, saved));
  }

  return {
    config,
    configFile,
    legacyRuntime,
    envConfig,
    info: log.info,
    warnings: log.warnings,
  };
};
