/**
 * The single source of truth for all configuration options of Dashdot.
 *
 * Every option has a default value and a description. From this schema, the
 * following things are derived:
 * - the `Config` type (see `ConfigValue`)
 * - the default config object (see `getDefaultConfig`)
 * - the generated YAML config file and reading it, as well as the
 *   `DASHDOT_CONFIG` environment variable (server)
 * - the JSON schema for the YAML file and the configuration docs (docs)
 */

export type OptionType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  /** A list of strings */
  | 'list'
  /**
   * An ordered map of fixed keys to booleans (e.g. `{ os: true, gpu: false }`).
   * The order of the keys is the order in which the items are shown.
   */
  | 'toggles';

export type ConfigOption<T> = {
  kind: 'option';
  type: OptionType;
  /** For enums and toggles: the allowed values */
  values?: readonly string[];
  /** Whether the value can be null (= not set) */
  nullable?: boolean;
  default: T;
  description: string;
};

export interface ConfigSection<
  C extends Record<string, ConfigNode> = Record<string, ConfigNode>,
> {
  kind: 'section';
  description: string;
  children: C;
}

/**
 * A list of entries (e.g. devices), that are identified by their `id` option.
 * When merging configs (e.g. the config file and `DASHDOT_CONFIG`), entries
 * are merged by their id.
 */
export interface ConfigCollection<
  C extends Record<string, ConfigNode> = Record<string, ConfigNode>,
> {
  kind: 'collection';
  description: string;
  /** The schema of a single entry. Needs to contain an `id` option. */
  item: ConfigSection<C>;
}

export type ConfigNode = ConfigOption<any> | ConfigSection | ConfigCollection;

export type ConfigValue<N> =
  N extends ConfigOption<infer T>
    ? T
    : N extends ConfigSection<infer C>
      ? { -readonly [K in keyof C]: ConfigValue<C[K]> }
      : N extends ConfigCollection<infer C>
        ? { -readonly [K in keyof C]: ConfigValue<C[K]> }[]
        : never;

const opt = <T>(o: Omit<ConfigOption<T>, 'kind'>): ConfigOption<T> => ({
  kind: 'option',
  ...o,
});

const string = (description: string, def: string) =>
  opt<string>({ type: 'string', default: def, description });
const optString = (description: string) =>
  opt<string | null>({
    type: 'string',
    nullable: true,
    default: null,
    description,
  });
const number = (description: string, def: number) =>
  opt<number>({ type: 'number', default: def, description });
const optNumber = (description: string) =>
  opt<number | null>({
    type: 'number',
    nullable: true,
    default: null,
    description,
  });
const boolean = (description: string, def: boolean) =>
  opt<boolean>({ type: 'boolean', default: def, description });
const oneOf = <const V extends readonly string[]>(
  values: V,
  description: string,
  def: V[number],
) => opt<V[number]>({ type: 'enum', values, default: def, description });
/**
 * Items that can be enabled/disabled and reordered. The default value defines
 * the available items and their default order.
 */
const toggles = <const K extends string>(
  description: string,
  def: Record<K, boolean>,
) =>
  opt<Record<K, boolean>>({
    type: 'toggles',
    values: Object.keys(def),
    default: def,
    description: `${description} Items are shown in the order they are listed in, set an item to \`false\` to hide it.`,
  });
const stringList = (description: string, def: string[] = []) =>
  opt<string[]>({
    type: 'list',
    default: def,
    description,
  });
const optStringList = (description: string) =>
  opt<string[] | null>({
    type: 'list',
    nullable: true,
    default: null,
    description,
  });
const section = <const C extends Record<string, ConfigNode>>(
  description: string,
  children: C,
): ConfigSection<C> => ({ kind: 'section', description, children });

/**
 * The settings every widget has: its size, and how often (and how much) data
 * it shows.
 */
const widgetSection = <
  const C extends Record<string, ConfigNode> = Record<never, never>,
>(
  name: string,
  size: { grow: number; minWidth: number },
  data: C = {} as C,
) =>
  section(`Settings of the ${name} widget itself.`, {
    grow: number(`The relative size of the ${name} widget.`, size.grow),
    min_width: number(
      `The minimum width of the ${name} widget (in px).`,
      size.minWidth,
    ),
    ...data,
  });

const shownDatapoints = (graph: string) =>
  number(`The amount of datapoints in ${graph}.`, 20);

const pollInterval = (name: string, def: number) =>
  number(`Read the ${name} load every x milliseconds.`, def);

const collection = <const C extends Record<string, ConfigNode>>(
  description: string,
  item: ConfigSection<C>,
): ConfigCollection<C> => ({ kind: 'collection', description, item });

/**
 * The device list of a widget (e.g. `storage.devices`), which is filled with
 * the detected devices, and the settings for adding detected devices to it.
 */
const devices = <
  const O extends Record<string, ConfigNode>,
  const F extends Record<string, ConfigNode>,
  const E extends Record<string, ConfigNode> = Record<never, never>,
>({
  name,
  idDescription,
  override,
  filters,
  extra = {} as E,
  extraDescription = '',
}: {
  name: string;
  idDescription: string;
  /** The data of a device that can be overridden */
  override: O;
  /** Filters that decide whether a detected device is added as enabled */
  filters: F;
  /** Additional options of a device */
  extra?: E;
  extraDescription?: string;
}) => ({
  auto_add_new_devices: section(
    `Settings for adding detected ${name}s to \`devices\`. The filters are applied whenever detected ${name}s are added (when \`devices\` is filled, and when new ${name}s are added automatically). Changing them does not affect the ${name}s that are already listed.`,
    {
      enabled: boolean(
        `Automatically add newly detected ${name}s to \`devices\` on startup. If disabled, \`devices\` is only filled if it is empty (on the first start, or after you removed all entries). If enabled, removed entries are added again on the next start, so use \`enabled: false\` to hide a ${name} instead.`,
        false,
      ),
      ...filters,
    },
  ),
  devices: collection(
    `The ${name}s shown in the widget, in the order they are shown. This ` +
      `list is filled with all detected ${name}s if it is empty, using the ` +
      'filters of `auto_add_new_devices`. Set `enabled: false` to hide a ' +
      `${name} (removing its entry only works while ` +
      '`auto_add_new_devices.enabled` is disabled, as it is added again ' +
      'otherwise), and use `override` to manually set its data (null values ' +
      `are gathered automatically).${extraDescription}`,
    section(`A single ${name}.`, {
      id: string(idDescription, ''),
      enabled: boolean(`Whether to show this ${name}.`, true),
      ...extra,
      override: section(
        `Overrides to manually set the data of this ${name}. Unset values (null) are gathered automatically.`,
        override,
      ),
    }),
  ),
});

export const RAID_TYPES = [
  'raid0',
  'raid1',
  'raid5',
  'raid6',
  'raid10',
  'other',
] as const;
export type RaidTypeName = (typeof RAID_TYPES)[number];

const MOUNTS_DESCRIPTION =
  'The mount points whose usage counts towards the used space (e.g. `/` or ' +
  '`/mnt/data`), exactly as listed in the storage report in the log on ' +
  'startup. In Docker, this can also be a mount of the container (e.g. a ' +
  'volume). If unset (null), ' +
  'the mounts are detected automatically on every update, so newly mounted ' +
  'partitions are counted too. If set, only the listed mounts are counted ' +
  '(an empty list shows no usage).';

/** File system types that were hidden by default before the YAML config */
const DEFAULT_IGNORED_FS_TYPES = [
  'cifs',
  '9p',
  'fuse.rclone',
  'fuse.mergerfs',
  'nfs4',
  'iso9660',
  'fuse.shfs',
  'autofs',
];

const OVERRIDE_DESCRIPTION =
  'Overrides to manually set statically gathered data. This is useful if you ' +
  'want to use Dashdot on a VPS or a system where the data cannot be gathered ' +
  'automatically. Unset values (null) are gathered automatically.';

export const CONFIG_SCHEMA = section('The configuration of Dashdot', {
  server: section('General settings of the Dashdot server.', {
    port: number(
      'The port where the backend is running (the backend serves the frontend, so it is the same port for both).',
      3001,
    ),
    routing_path: string(
      'The path where Dashdot is being served. This is useful if you want to run Dashdot behind a reverse proxy on a sub-path (e.g. `https://example.com/dashdot` would need a value of `/dashdot`).',
      '/',
    ),
    enable_integrations: boolean(
      'Enables support for integrations: allows cross-origin requests (CORS) and enables the open API endpoints.',
      true,
    ),
    enable_background_stats_collection: boolean(
      'Collects metrics in the background. If disabled, metrics are only collected while a client is connected. In the hardened setup, only the setting of the agent applies, whose client is the web server, so it collects all the time either way.',
      true,
    ),
  }),

  general: section('General settings of the dashboard.', {
    widgets: toggles('Selects which widgets to show on the dashboard.', {
      os: true,
      cpu: true,
      storage: true,
      ram: true,
      network: true,
      gpu: false,
    }),
    page_title: string(
      'A custom string to show in the browser page title.',
      'Dashdot',
    ),
    show_dash_version: oneOf(
      ['icon_hover', 'bottom_right', 'none'],
      'Where to show the version number of your Dashdot instance: on the bottom right of the page, on hover of the GitHub icon, or not at all.',
      'icon_hover',
    ),
    color_scheme: oneOf(
      ['auto', 'light', 'dark'],
      'The color scheme of the dashboard. `auto` follows the system setting and lets visitors switch between light and dark mode. `light` and `dark` force that color scheme and hide the switch.',
      'auto',
    ),
    use_imperial: boolean(
      'Shows any units in the imperial system, instead of the default metric.',
      false,
    ),
    always_show_percentages: boolean(
      'Always show the current percentage of each graph in the top-left corner. Without enabling this, they will only be shown on lower resolution devices (mobile phones).',
      false,
    ),
  }),

  os: section('Settings of the server (OS) widget.', {
    host: section('Settings of the host shown in the server widget.', {
      show: boolean(
        'Show the host part in the server widget (e.g. `Dashdot` -> `dash.mauz.dev`).',
        false,
      ),
      custom: optString(
        'A custom host to show in the server widget (needs `os.host.show` enabled to work).',
      ),
    }),
    labels: toggles('Selects which data is shown in the server widget.', {
      os: true,
      arch: true,
      up_since: true,
      dash_version: false,
    }),
    override: section(OVERRIDE_DESCRIPTION, {
      os: optString('The name of the operating system.'),
      arch: optString('The architecture of the system.'),
    }),
    widget: widgetSection('OS', { grow: 2.5, minWidth: 300 }),
  }),

  cpu: section('Settings of the CPU widget.', {
    temps: section('Settings of the CPU temperature.', {
      enabled: boolean(
        'Show the CPU temperature in the graph. This will probably not work on a VPS, but might work just fine on home servers.',
        false,
      ),
      mode: oneOf(
        ['avg', 'max'],
        'Whether to show the average or the max CPU temperature (across all cores).',
        'avg',
      ),
    }),
    cores_toggle_mode: oneOf(
      ['toggle', 'multi-core', 'average'],
      'Switches the processor core view. The `toggle` option allows you to switch the view from the dashboard, the other options hide the toggle from the dashboard.',
      'toggle',
    ),
    labels: toggles('Selects which data is shown in the CPU widget.', {
      brand: true,
      model: true,
      cores: true,
      threads: true,
      frequency: true,
    }),
    override: section(OVERRIDE_DESCRIPTION, {
      brand: optString('The brand of the CPU.'),
      model: optString('The model of the CPU.'),
      cores: optNumber('The number of CPU cores.'),
      threads: optNumber('The number of CPU threads.'),
      frequency: optNumber('The frequency of the CPU in GHz (e.g. `2.8`).'),
    }),
    widget: widgetSection(
      'CPU',
      { grow: 4, minWidth: 500 },
      {
        shown_datapoints: shownDatapoints('the CPU graph'),
        poll_interval: pollInterval('CPU', 1000),
      },
    ),
  }),

  storage: section('Settings of the storage widget.', {
    ...devices({
      name: 'drive',
      idDescription:
        'The device name of the drive (e.g. `sda`), as detected by Dashdot',
      override: {
        brand: optString(
          'The brand of the drive (for virtual drives: the shown name).',
        ),
        type: optString('The type of the drive (e.g. `SSD`).'),
        size: optNumber(
          'The size of the drive in bytes (e.g. `34359738368` for 32 GiB). For drives in a RAID, this is used to calculate the size of the RAID.',
        ),
      },
      filters: {
        ignored_devices: stringList(
          'Device names of drives (e.g. `sda`) that are added with `enabled: false`.',
        ),
        ignored_fs_types: stringList(
          'File system types (e.g. network shares) that are ignored when detecting the mounts of a drive. Drives with such a file system are added with `enabled: false`.',
          DEFAULT_IGNORED_FS_TYPES,
        ),
      },
      extra: {
        virtual: boolean(
          'Whether this is a virtual drive (e.g. a `fuse.mergerfs` pool), that is not detected by Dashdot. Its size and usage are calculated from its `mounts`, which need to be set. Virtual drives are only shown in the storage split view, not in the pie chart or the drive list. Add them manually with an `id` of your choice.',
          false,
        ),
        raid: optString(
          'The id of the RAID (in `storage.raids`) this drive is part of. Drives with the same RAID are shown as one entry.',
        ),
        mounts: optStringList(
          `${MOUNTS_DESCRIPTION} For drives in a RAID, the mounts of the RAID and of all its drives are counted (they are detected automatically if none of them are set).`,
        ),
      },
      extraDescription:
        ' Each drive can be part of a RAID (see `storage.raids`) and can have a list of mounts that count towards its usage.',
    }),
    raids: collection(
      'The RAIDs that drives can be part of (see `storage.devices[].raid`). Filled with the detected RAIDs together with `storage.devices`. You can also add RAIDs that Dashdot does not detect, with an `id` of your choice.',
      section('A single RAID.', {
        id: string(
          'The id of the RAID (e.g. its device name `md0`), referenced by `storage.devices[].raid`.',
          '',
        ),
        label: optString(
          'The label shown for the RAID. Defaults to the id if unset.',
        ),
        type: oneOf(
          RAID_TYPES,
          'The RAID level, used to calculate the size of the RAID from the sizes of its drives (e.g. raid1 mirrors the data, so its size is the size of the smallest drive). If it matches the detected level and drives, the detected size is used. With `other`, the sizes of all drives are added up.',
          'other',
        ),
        mounts: optStringList(MOUNTS_DESCRIPTION),
        size: optNumber(
          'The size of the RAID in bytes. Overrides the calculated size if set.',
        ),
      }),
    ),
    labels: toggles('Selects which data is shown in the storage widget.', {
      brand: true,
      type: true,
      size: true,
      raid: true,
    }),
    widget: widgetSection(
      'storage',
      { grow: 3.5, minWidth: 500 },
      {
        items_per_page: number(
          'The number of drives per page in the storage widget, when multiple drives are present.',
          3,
        ),
        poll_interval: pollInterval('storage', 60000),
      },
    ),
  }),

  ram: section('Settings of the memory (RAM) widget.', {
    labels: toggles('Selects which data is shown in the memory widget.', {
      brand: true,
      type: true,
      size: true,
      frequency: true,
    }),
    override: section(OVERRIDE_DESCRIPTION, {
      brand: optString('The brand of the memory.'),
      size: optNumber(
        'The size of the memory in bytes (e.g. `34359738368` for 32 GiB).',
      ),
      type: optString('The type of the memory.'),
      frequency: optNumber('The frequency of the memory.'),
    }),
    widget: widgetSection(
      'memory',
      { grow: 4, minWidth: 500 },
      {
        shown_datapoints: shownDatapoints('the memory graph'),
        poll_interval: pollInterval('memory', 1000),
      },
    ),
  }),

  network: section('Settings of the network widget.', {
    use_interface: optString(
      'The name of the network interface to use, if Dashdot detects the wrong default interface.',
    ),
    speed_as_bytes: boolean(
      'Show the upload and download speed in bytes (e.g. Megabytes per second) instead of bits (e.g. Megabit per second).',
      false,
    ),
    speed_test: section('Settings of the network speed test.', {
      accept_ookla_eula: boolean(
        'Use the newer and more accurate `speedtest` tool from Ookla, instead of the old `speedtest-cli`. By enabling this, you accept the EULA (https://www.speedtest.net/about/eula), terms (https://www.speedtest.net/about/terms) and privacy policy (https://www.speedtest.net/about/privacy) of Ookla.',
        false,
      ),
      from_path: optString(
        'A local file path from where Dashdot reads its speed test results, instead of running speed tests. In Docker, mount the file into the container (e.g. `-v /path/to/result.json:/app/speedtest_result:ro`) and use the path inside the container.',
      ),
      interval: number(
        'At which interval the network speed test is rerun (in minutes).',
        240,
      ),
      interval_cron: optString(
        'At which interval the network speed test is rerun, as a cron string (e.g. `0 0 * * *` for every day at midnight). Overrides `network.speed_test.interval` if set.',
      ),
    }),
    labels: toggles('Selects which data is shown in the network widget.', {
      type: true,
      speed_up: true,
      speed_down: true,
      interface_speed: true,
      public_ip: false,
    }),
    override: section(OVERRIDE_DESCRIPTION, {
      type: optString('The type of the network connection.'),
      speed_up: optNumber(
        'The upload speed in bit (e.g. `100000000` for 100 Mb/s).',
      ),
      speed_down: optNumber(
        'The download speed in bit (e.g. `100000000` for 100 Mb/s).',
      ),
      interface_speed: optNumber(
        'The interface speed in Megabit (e.g. `10000` for 10 Gb/s).',
      ),
      public_ip: optString('The public IP address.'),
    }),
    widget: widgetSection(
      'network',
      { grow: 6, minWidth: 500 },
      {
        shown_datapoints: shownDatapoints('each of the network graphs'),
        poll_interval: pollInterval('network', 1000),
      },
    ),
  }),

  gpu: section(
    'Settings of the GPU widget. To show it, enable `gpu` in `general.widgets` (and use the `nvidia` image tag for NVIDIA GPUs in Docker).',
    {
      ...devices({
        name: 'GPU',
        idDescription:
          'The id of the GPU, as detected by Dashdot (its PCI bus address, or its index if that is not available).',
        override: {
          brand: optString('The brand of the GPU.'),
          model: optString('The model of the GPU.'),
          memory: optNumber(
            'The memory size of the GPU in MiB (e.g. `4096` for 4 GiB).',
          ),
        },
        filters: {
          brand_filter: stringList(
            'If set, only GPUs of these brands (e.g. `NVIDIA`) are added with `enabled: true`, all others with `enabled: false`.',
          ),
          model_filter: stringList(
            'If set, only GPUs of these models are added with `enabled: true`, all others with `enabled: false`.',
          ),
        },
      }),
      labels: toggles('Selects which data is shown in the GPU widget.', {
        brand: true,
        model: true,
        memory: true,
      }),
      widget: widgetSection(
        'GPU',
        { grow: 6, minWidth: 700 },
        {
          shown_datapoints: shownDatapoints('the GPU graph'),
          poll_interval: pollInterval('GPU', 1000),
        },
      ),
    },
  ),
});

export type ConfigSchema = typeof CONFIG_SCHEMA;
export type Config = ConfigValue<ConfigSchema>;
export type DeviceKind = 'storage' | 'gpu';
export type StorageDeviceConfig = Config['storage']['devices'][number];
export type StorageRaidConfig = Config['storage']['raids'][number];
export type DeviceConfig =
  StorageDeviceConfig | Config['gpu']['devices'][number];
