/**
 * Additional content for the generated configuration docs pages (see
 * `generate-config.ts`). The option descriptions, types and defaults come from
 * the schema, this only adds what does not belong in the schema itself: the
 * page layout, examples and screenshots.
 */
import type {
  ConfigCollection,
  ConfigSchema,
  ConfigSection,
} from '@dashdot/config';

type Join<P extends string, K extends string> = P extends '' ? K : `${P}.${K}`;

/**
 * All paths of the schema, in the format used in the docs: sections and
 * options are separated by dots, entries of collections are marked with `[]`
 * (e.g. `storage.devices[].override.brand`).
 *
 * `D` counts the depth, to keep TypeScript from giving up on the recursion
 * (the schema is at most 4 levels deep).
 */
export type ConfigDocPath<
  N = ConfigSchema,
  P extends string = '',
  D extends unknown[] = [],
> = D['length'] extends 5
  ? never
  : N extends ConfigSection<infer C>
    ? {
        [K in keyof C & string]:
          | Join<P, K>
          | ConfigDocPath<C[K], Join<P, K>, [...D, unknown]>;
      }[keyof C & string]
    : N extends ConfigCollection<infer C>
      ? {
          [K in keyof C & string]:
            | `${P}[].${K}`
            | ConfigDocPath<C[K], `${P}[].${K}`, [...D, unknown]>;
        }[keyof C & string]
      : never;

export type TopLevelSection = keyof ConfigSchema['children'];

export type ConfigDocExample = {
  /** The value (or a short caption) shown above the image */
  label: string;
  /** Path of the image in `apps/docs/public` */
  image: string;
  alt: string;
};

export type ConfigNodeDocs = {
  /** The heading of a section (e.g. `Overrides`). Not used for options. */
  title?: string;
  /** Markdown that is shown below the description */
  details?: string;
  /** Screenshots shown side by side (e.g. one for each value) */
  examples?: ConfigDocExample[];
};

export type ConfigDocPage = {
  /** The file name of the page (also its URL) */
  slug: string;
  title: string;
  /** The top-level sections that are documented on this page */
  sections: TopLevelSection[];
  /** Markdown shown at the top of the page */
  intro?: string;
};

export const CONFIG_DOC_PAGES: ConfigDocPage[] = [
  { slug: 'basic', title: 'Basic', sections: ['general', 'server'] },
  { slug: 'server', title: 'Server', sections: ['os'] },
  { slug: 'cpu', title: 'CPU', sections: ['cpu'] },
  { slug: 'storage', title: 'Storage', sections: ['storage'] },
  { slug: 'ram', title: 'RAM', sections: ['ram'] },
  { slug: 'network', title: 'Network', sections: ['network'] },
  {
    slug: 'gpu',
    title: 'GPU',
    sections: ['gpu'],
    intro: `<Callout title="Note" type="warn">
- To use the GPU widget, make sure to enable it in [\`general.widgets\`](./basic#generalwidgets).
- Also, if you are running the docker image, make sure to use the \`nvidia\` tag (see [Installation with Docker](../installation/docker#gpu-support)).
</Callout>`,
  },
];

const IMPERIAL_NOTE = `<Callout title="Note" type="info">
If you want to show the data using imperial units, you need to set the
[\`general.use_imperial\`](./basic#generaluse_imperial) option to \`true\`.
</Callout>`;

export const CONFIG_DOCS: Partial<Record<ConfigDocPath, ConfigNodeDocs>> = {
  general: { title: 'General' },
  server: { title: 'Server' },
  'general.widgets': {
    examples: [
      {
        label: 'Default',
        image: '/img/screenshot_darkmode.png',
        alt: 'Dashboard in normal order',
      },
      {
        label: '`ram`, `cpu`, `storage`, `network` (`os` hidden)',
        image: '/img/screenshot_darkmode_alternate_order.png',
        alt: 'Dashboard in alternate order',
      },
    ],
  },
  'general.show_dash_version': {
    examples: [
      {
        label: '`bottom_right`',
        image: '/img/version_bottom_right.png',
        alt: 'Dashdot version bottom right',
      },
      {
        label: '`icon_hover`',
        image: '/img/version_server_hover.png',
        alt: 'Dashdot version on GitHub icon hover',
      },
    ],
  },
  'general.use_imperial': {
    examples: [
      {
        label: '`false`',
        image: '/img/cpu_view_temps.png',
        alt: 'CPU widget with temps in celsius',
      },
      {
        label: '`true`',
        image: '/img/cpu_view_temps_fahrenheit.png',
        alt: 'CPU widget with temps in fahrenheit',
      },
    ],
  },
  'general.always_show_percentages': {
    examples: [
      {
        label: '`false`',
        image: '/img/screenshot_darkmode.png',
        alt: 'Dashboard with no percentages',
      },
      {
        label: '`true`',
        image: '/img/screenshot_darkmode_with_perc.png',
        alt: 'Dashboard with percentages',
      },
    ],
  },

  os: { title: 'Options' },
  'os.widget': { title: 'Widget' },
  'os.host': { title: 'Host' },
  'os.override': { title: 'Overrides' },
  'os.host.show': {
    examples: [
      {
        label: '`false`',
        image: '/img/server_view_normal.png',
        alt: 'Server widget normal',
      },
      {
        label: '`true`',
        image: '/img/server_view_with_host.png',
        alt: 'Server widget with host',
      },
    ],
  },

  cpu: { title: 'Options' },
  'cpu.widget': { title: 'Widget' },
  'cpu.temps': { title: 'Temperature' },
  'cpu.override': { title: 'Overrides' },
  'cpu.temps.enabled': {
    details: IMPERIAL_NOTE,
    examples: [
      {
        label: '`false`',
        image: '/img/cpu_view_normal.png',
        alt: 'CPU widget normal',
      },
      {
        label: '`true`',
        image: '/img/cpu_view_temps.png',
        alt: 'CPU widget with temps',
      },
    ],
  },

  storage: { title: 'Options' },
  'storage.widget': { title: 'Widget' },
  'storage.devices': {
    details: `If this list is empty (on the first start, or after you removed all entries), Dashdot fills it (and
[\`storage.raids\`](#storageraids)) with all detected drives and writes them to the config file. Each drive gets
a comment with its detected brand, type and size:

\`\`\`yaml
storage:
  devices:
    - id: nvme0n1 # Samsung, NVMe, 465.8 GiB
      enabled: true
      virtual: false
      raid: null
      mounts: null
      override: { brand: null, type: null, size: null }
    - id: sda # Seagate, HD, 3.6 TiB
      enabled: true
      virtual: false
      raid: md0
      mounts: null
      override: { brand: null, type: null, size: null }
\`\`\`

Drives that match the filters of [\`storage.auto_add_new_devices\`](#storageauto_add_new_devices)
(\`ignored_devices\` and \`ignored_fs_types\`) are added with \`enabled: false\`.

- To **hide** a drive, set \`enabled: false\`. Removing its entry only works while
  [\`storage.auto_add_new_devices.enabled\`](#storageauto_add_new_devicesenabled) is disabled, because the
  drive is added again on the next start otherwise.
- To **reorder** the drives, reorder the entries. A RAID is shown at the position of its first drive.
- To **add a virtual drive** (e.g. a \`fuse.mergerfs\` pool), add an entry with an \`id\` of your choice:

  \`\`\`yaml
  - id: pool
    virtual: true
    mounts: [/mnt/pool]
    override:
      brand: My Pool # the shown name
  \`\`\``,
  },
  'storage.devices[].mounts': {
    details: `By default (\`null\`), Dashdot detects the mounts of the drive on every update, so you only need to
set this if the detected usage is wrong (e.g. to count a bind mount, or to leave out a mount):

\`\`\`yaml
- id: sda
  mounts: [/, /mnt/data]
\`\`\`

Each path must be a mount point exactly as Dashdot sees it. On startup, Dashdot logs all mounts it can see in the
storage report, so copy the path from there:

- In Docker with the default setup (privileged and \`pid: host\`), the mounts of the host are listed with their
  paths on the host (e.g. \`/mnt/data\`).
- Without it, the host is read through \`/mnt/host\`, so the mounts are listed as \`/mnt/host/mnt/data\`. You
  can also mount a drive into the container as a volume (e.g. \`-v /mnt/data:/data:ro\`) and use its path in
  the container (\`/data\`).

Space of the drive that is not covered by its mounts (e.g. unpartitioned space) is counted as used.`,
  },
  'storage.raids': {
    details: `\`\`\`yaml
storage:
  raids:
    - id: md0 # raid1, 3.6 TiB, drives: sda, sdb
      label: data
      type: raid1
      mounts: null
      size: null
\`\`\``,
  },
  'storage.raids[].type': {
    details: `With *n* drives:

| Type     | Size                                        |
| -------- | ------------------------------------------- |
| \`raid0\`  | sum of all drives (striped)                 |
| \`raid1\`  | smallest drive (all drives mirror the data) |
| \`raid5\`  | (n - 1) × smallest drive                    |
| \`raid6\`  | (n - 2) × smallest drive                    |
| \`raid10\` | (n / 2) × smallest drive                    |
| \`other\`  | sum of all drives                           |`,
  },

  ram: { title: 'Options' },
  'ram.widget': { title: 'Widget' },
  'ram.override': { title: 'Overrides' },

  network: { title: 'Options' },
  'network.widget': { title: 'Widget' },
  'network.speed_test': { title: 'Speed test' },
  'network.override': { title: 'Overrides' },
  'network.speed_test.from_path': {
    details: `This is also useful if you want to disable speed tests, as you can just pass a maximum value for your
network graphs and then disable the \`speed_up\` and \`speed_down\` labels in your network widget.

The file needs to have the following format:

\`\`\`json
{
  "unit": "bit",
  "speedDown": 150000000,
  "speedUp": 50000000,
  "publicIp": "123.123.123.123"
}
\`\`\`

The values can be passed in bit (\`"unit": "bit"\`, e.g. \`100000000\` for 100 Mb/s, because it is
\`100 * 1000 * 1000\`) or in bytes (\`"unit": "byte"\`, e.g. \`100000000\` for 800 Mb/s).`,
  },
  'network.speed_as_bytes': {
    examples: [
      {
        label: '`false`',
        image: '/img/network_bits_per_second.png',
        alt: 'Network widget with speed in bits per second',
      },
      {
        label: '`true`',
        image: '/img/network_bytes_per_second.png',
        alt: 'Network widget with speed in bytes per second',
      },
    ],
  },

  gpu: { title: 'Options' },
  'gpu.widget': { title: 'Widget' },
  'gpu.devices': {
    details: `If this list is empty (on the first start, or after you removed all entries), Dashdot fills it with all
detected GPUs and writes them to the config file. Each GPU gets a comment with its detected brand and model:

\`\`\`yaml
gpu:
  devices:
    - id: '00:02.0' # Intel CometLake-H GT2
      enabled: true
      override: { brand: null, model: null, memory: null }
    - id: '00000000:01:00.0' # NVIDIA GeForce GTX 1650 Ti
      enabled: true
      override: { brand: null, model: null, memory: 4096 }
\`\`\`

GPUs that do not match the filters of [\`gpu.auto_add_new_devices\`](#gpuauto_add_new_devices)
(\`brand_filter\` and \`model_filter\`) are added with \`enabled: false\`.

- To **hide** a GPU, set \`enabled: false\`. Removing its entry only works while
  [\`gpu.auto_add_new_devices.enabled\`](#gpuauto_add_new_devicesenabled) is disabled, because the GPU is
  added again on the next start otherwise.
- To **reorder** the GPUs, reorder the entries.`,
  },
};
