import type { Config } from '@dashdot/config';
import {
  type LoadConfigOptions,
  type LoadConfigResult,
  loadConfig,
  type Role,
} from '@dashdot/config-loader';
import { createLogger } from '@dashdot/log';
import { ROLE } from '../role';

const log = createLogger('config');

/** A malformed or invalid config stops the server */
export const exitWithConfigError = (message: string): never => {
  log.error(message);
  process.exit(1);
};

/**
 * The options for loading the config of the running process. The tests run
 * with the default config, independent of the config file and environment
 * variables of the machine they run on. The web server of the hardened setup
 * does not write its config file, as it usually runs on a read-only file
 * system. It only uses the `server` section, the rest comes from the agent.
 */
export const getLoadOptions = (
  env: Record<string, string | undefined>,
  cwd: string,
  role: Role = ROLE,
): LoadConfigOptions =>
  env.NODE_ENV === 'test'
    ? { env: {}, cwd, readFile: false, writeFile: false }
    : { env, cwd, writeFile: role !== 'web' };

/**
 * Loads the config. Throws if the config is invalid. What happened is logged
 * later with `logConfigLoad`, after the start banner.
 */
export const loadServerConfig = (options: LoadConfigOptions) => {
  const { config, ...meta }: LoadConfigResult = loadConfig(options);
  return { config, meta: { ...meta, writeFile: options.writeFile } };
};

const loadOrExit = () => {
  try {
    return loadServerConfig(getLoadOptions(process.env, process.cwd()));
  } catch (e) {
    return exitWithConfigError((e as Error).message);
  }
};

const loaded = loadOrExit();

export const CONFIG: Config = loaded.config;

/** Information about the loaded config, needed to sync detected devices */
export const CONFIG_META: Omit<LoadConfigResult, 'config'> & {
  writeFile: boolean;
} = loaded.meta;

/** Logs what happened while loading the config */
export const logConfigLoad = () => {
  if (CONFIG_META.info.length === 0) {
    log.info('Using the default config (no config file).');
  }
  for (const line of CONFIG_META.info) log.info(line);
  for (const line of CONFIG_META.warnings) log.warn(line);
};
