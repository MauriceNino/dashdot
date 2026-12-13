import type { Config } from '@dashdot/config';
import {
  type LoadConfigOptions,
  type LoadConfigResult,
  loadConfig,
} from './loader';

/** A malformed or invalid config stops the server */
export const exitWithConfigError = (message: string): never => {
  console.error(`[config] ${message}`);
  process.exit(1);
};

/**
 * The options for loading the config of the running process. The tests run
 * with the default config, independent of the config file and environment
 * variables of the machine they run on.
 */
export const getLoadOptions = (
  env: Record<string, string | undefined>,
  cwd: string,
): LoadConfigOptions =>
  env.NODE_ENV === 'test'
    ? { env: {}, cwd, readFile: false, writeFile: false }
    : { env, cwd, writeFile: true };

/**
 * Loads the config and logs what happened. Throws if the config is invalid.
 */
export const loadServerConfig = (options: LoadConfigOptions) => {
  const { config, ...meta }: LoadConfigResult = loadConfig(options);

  for (const line of meta.info) console.log(`[config] ${line}`);
  for (const line of meta.warnings) console.warn(`[config] ${line}`);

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

/** Information about the environment, that is not part of the config */
export const RUNTIME = {
  /** Set by the Docker images */
  running_in_docker: process.env.DASHDOT_RUNNING_IN_DOCKER === 'true',
};
