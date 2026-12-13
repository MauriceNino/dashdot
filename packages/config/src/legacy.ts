export type LegacyEnvTarget = {
  /** The path of the option in the config (e.g. `server.port`) */
  path: string;
  /** For booleans: the variable has the opposite meaning of the option */
  invert?: boolean;
};

/**
 * Environment variables used before the YAML configuration was introduced
 * (without the `DASHDOT_` prefix), mapped to their new config path.
 * They are still supported for backwards compatibility.
 *
 * Booleans with `invert` have the opposite meaning (e.g.
 * `DISABLE_INTEGRATIONS` -> `server.enable_integrations`).
 *
 * Device settings can only be mapped to the detected devices at runtime, see
 * `LEGACY_RUNTIME_ENV`.
 */
export const LEGACY_ENV_MAP: Record<string, LegacyEnvTarget> = {
  PORT: { path: 'server.port' },
  ROUTING_PATH: { path: 'server.routing_path' },
  DISABLE_INTEGRATIONS: { path: 'server.enable_integrations', invert: true },
  DISABLE_BACKGROUND_STATS_COLLECTION: {
    path: 'server.enable_background_stats_collection',
    invert: true,
  },

  WIDGET_LIST: { path: 'general.widgets' },
  PAGE_TITLE: { path: 'general.page_title' },
  SHOW_DASH_VERSION: { path: 'general.show_dash_version' },
  USE_IMPERIAL: { path: 'general.use_imperial' },
  ALWAYS_SHOW_PERCENTAGES: { path: 'general.always_show_percentages' },

  OS_LABEL_LIST: { path: 'os.labels' },
  SHOW_HOST: { path: 'os.host.show' },
  CUSTOM_HOST: { path: 'os.host.custom' },
  OS_WIDGET_GROW: { path: 'os.widget.grow' },
  OS_WIDGET_MIN_WIDTH: { path: 'os.widget.min_width' },
  OVERRIDE_OS: { path: 'os.override.os' },
  OVERRIDE_ARCH: { path: 'os.override.arch' },

  CPU_LABEL_LIST: { path: 'cpu.labels' },
  ENABLE_CPU_TEMPS: { path: 'cpu.temps.enabled' },
  CPU_TEMPS_MODE: { path: 'cpu.temps.mode' },
  CPU_CORES_TOGGLE_MODE: { path: 'cpu.cores_toggle_mode' },
  CPU_SHOWN_DATAPOINTS: { path: 'cpu.widget.shown_datapoints' },
  CPU_POLL_INTERVAL: { path: 'cpu.widget.poll_interval' },
  CPU_WIDGET_GROW: { path: 'cpu.widget.grow' },
  CPU_WIDGET_MIN_WIDTH: { path: 'cpu.widget.min_width' },
  OVERRIDE_CPU_BRAND: { path: 'cpu.override.brand' },
  OVERRIDE_CPU_MODEL: { path: 'cpu.override.model' },
  OVERRIDE_CPU_CORES: { path: 'cpu.override.cores' },
  OVERRIDE_CPU_THREADS: { path: 'cpu.override.threads' },
  OVERRIDE_CPU_FREQUENCY: { path: 'cpu.override.frequency' },

  STORAGE_LABEL_LIST: { path: 'storage.labels' },
  FS_DEVICE_FILTER: { path: 'storage.auto_add_new_devices.ignored_devices' },
  FS_TYPE_FILTER: { path: 'storage.auto_add_new_devices.ignored_fs_types' },
  STORAGE_POLL_INTERVAL: { path: 'storage.widget.poll_interval' },
  STORAGE_WIDGET_GROW: { path: 'storage.widget.grow' },
  STORAGE_WIDGET_MIN_WIDTH: { path: 'storage.widget.min_width' },
  STORAGE_WIDGET_ITEMS_PER_PAGE: { path: 'storage.widget.items_per_page' },

  RAM_LABEL_LIST: { path: 'ram.labels' },
  RAM_SHOWN_DATAPOINTS: { path: 'ram.widget.shown_datapoints' },
  RAM_POLL_INTERVAL: { path: 'ram.widget.poll_interval' },
  RAM_WIDGET_GROW: { path: 'ram.widget.grow' },
  RAM_WIDGET_MIN_WIDTH: { path: 'ram.widget.min_width' },
  OVERRIDE_RAM_BRAND: { path: 'ram.override.brand' },
  OVERRIDE_RAM_SIZE: { path: 'ram.override.size' },
  OVERRIDE_RAM_TYPE: { path: 'ram.override.type' },
  OVERRIDE_RAM_FREQUENCY: { path: 'ram.override.frequency' },

  NETWORK_LABEL_LIST: { path: 'network.labels' },
  USE_NETWORK_INTERFACE: { path: 'network.use_interface' },
  NETWORK_SPEED_AS_BYTES: { path: 'network.speed_as_bytes' },
  ACCEPT_OOKLA_EULA: { path: 'network.speed_test.accept_ookla_eula' },
  SPEED_TEST_FROM_PATH: { path: 'network.speed_test.from_path' },
  SPEED_TEST_INTERVAL: { path: 'network.speed_test.interval' },
  SPEED_TEST_INTERVAL_CRON: { path: 'network.speed_test.interval_cron' },
  NETWORK_SHOWN_DATAPOINTS: { path: 'network.widget.shown_datapoints' },
  NETWORK_POLL_INTERVAL: { path: 'network.widget.poll_interval' },
  NETWORK_WIDGET_GROW: { path: 'network.widget.grow' },
  NETWORK_WIDGET_MIN_WIDTH: { path: 'network.widget.min_width' },
  OVERRIDE_NETWORK_TYPE: { path: 'network.override.type' },
  OVERRIDE_NETWORK_SPEED_UP: { path: 'network.override.speed_up' },
  OVERRIDE_NETWORK_SPEED_DOWN: { path: 'network.override.speed_down' },
  OVERRIDE_NETWORK_INTERFACE_SPEED: {
    path: 'network.override.interface_speed',
  },
  OVERRIDE_NETWORK_PUBLIC_IP: { path: 'network.override.public_ip' },

  GPU_LABEL_LIST: { path: 'gpu.labels' },
  GPU_BRAND_FILTER: { path: 'gpu.auto_add_new_devices.brand_filter' },
  GPU_MODEL_FILTER: { path: 'gpu.auto_add_new_devices.model_filter' },
  GPU_SHOWN_DATAPOINTS: { path: 'gpu.widget.shown_datapoints' },
  GPU_POLL_INTERVAL: { path: 'gpu.widget.poll_interval' },
  GPU_WIDGET_GROW: { path: 'gpu.widget.grow' },
  GPU_WIDGET_MIN_WIDTH: { path: 'gpu.widget.min_width' },
};

/**
 * Legacy environment variables (without the `DASHDOT_` prefix), that are
 * applied to the detected devices at runtime (e.g. GPU overrides, which are
 * set by the index of the GPU). Their values are comma separated lists (e.g.
 * `sda=Samsung,sdb=WD` for the storage overrides).
 */
export const LEGACY_RUNTIME_ENV = [
  'FS_VIRTUAL_MOUNTS',
  'OVERRIDE_STORAGE_BRANDS',
  'OVERRIDE_STORAGE_SIZES',
  'OVERRIDE_STORAGE_TYPES',
  'OVERRIDE_GPU_BRANDS',
  'OVERRIDE_GPU_MODELS',
  'OVERRIDE_GPU_MEMORIES',
] as const;

export type LegacyRuntimeEnv = Partial<
  Record<(typeof LEGACY_RUNTIME_ENV)[number], (string | null)[]>
>;
