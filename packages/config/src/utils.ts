import {
  CONFIG_SCHEMA,
  type Config,
  type ConfigCollection,
  type ConfigNode,
  type ConfigOption,
  type ConfigSection,
  type DeviceKind,
} from './schema';

export const CONFIG_JSON_SCHEMA_URL =
  'https://getdashdot.com/config.schema.json';
/** Placeholder for the id of a collection entry in paths */
export const ID_PLACEHOLDER = '<id>';

const buildDefaults = (node: ConfigNode): unknown => {
  if (node.kind === 'option') return structuredClone(node.default);
  if (node.kind === 'collection') return [];
  return Object.fromEntries(
    Object.entries(node.children).map(([key, child]) => [
      key,
      buildDefaults(child),
    ]),
  );
};

/**
 * Returns a fresh copy of the default configuration.
 */
export const getDefaultConfig = (): Config =>
  buildDefaults(CONFIG_SCHEMA) as Config;

/**
 * Returns a new entry of a collection with default values.
 */
export const getDefaultEntry = <T extends { id: string }>(
  collection: ConfigCollection,
  id: string,
): T => ({ ...(buildDefaults(collection.item) as T), id });

/**
 * The device lists, and other lists that are filled from detected data, with
 * their path in the config.
 */
export const DETECTED_LISTS = {
  'storage.devices': ['storage', 'devices'],
  'storage.raids': ['storage', 'raids'],
  'gpu.devices': ['gpu', 'devices'],
} as const satisfies Record<string, readonly [DeviceKind, string]>;

export type DetectedList = keyof typeof DETECTED_LISTS;

export const getDetectedListCollection = (
  list: DetectedList,
): ConfigCollection => {
  const [section, key] = DETECTED_LISTS[list];
  const children: Record<string, ConfigNode> =
    CONFIG_SCHEMA.children[section].children;
  return children[key] as ConfigCollection;
};

/** The entries of a detected list (e.g. `storage.devices`) of a config */
export const getDetectedList = (
  config: Config,
  list: DetectedList,
): { id: string }[] => {
  const [section, key] = DETECTED_LISTS[list];
  const values: Record<string, unknown> = config[section];
  return values[key] as { id: string }[];
};

export const setDetectedList = (
  config: Config,
  list: DetectedList,
  entries: { id: string }[],
) => {
  const [section, key] = DETECTED_LISTS[list];
  const values: Record<string, unknown> = config[section];
  values[key] = entries;
};

/** Device ids are compared case-insensitively */
export const isSameId = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

export const findEntry = <T extends { id: string }>(
  list: T[],
  id: string,
): T | undefined => list.find((e) => isSameId(e.id, id));

type CoerceResult = { ok: true; value: unknown } | { ok: false; error: string };

const describeValue = (value: unknown) => JSON.stringify(value) ?? 'undefined';

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  value != null && typeof value === 'object' && !Array.isArray(value);

/** Numbers are accepted as strings, as YAML parses e.g. `id: 0` as a number */
const toStr = (raw: unknown) =>
  typeof raw === 'string' || typeof raw === 'number' ? String(raw) : undefined;

/**
 * Checks a value (e.g. from the parsed YAML file) against the type of an
 * option. For toggles, the value is merged into the current value:
 * - a map with all items defines their values and order
 * - a map with only some items changes their values, keeping the order
 */
const coerceConfigValue = (
  option: ConfigOption<any>,
  raw: unknown,
  current: unknown = option.default,
): CoerceResult => {
  const fail = (expected: string): CoerceResult => ({
    ok: false,
    error: `expected ${expected}, got ${describeValue(raw)}`,
  });
  if (raw === null && option.nullable) return { ok: true, value: null };

  switch (option.type) {
    case 'string': {
      const value = toStr(raw);
      return value === undefined ? fail('a string') : { ok: true, value };
    }
    case 'number':
      return typeof raw === 'number'
        ? { ok: true, value: raw }
        : fail('a number');
    case 'boolean':
      return typeof raw === 'boolean'
        ? { ok: true, value: raw }
        : fail('a boolean');
    case 'enum':
      return typeof raw === 'string' && option.values?.includes(raw)
        ? { ok: true, value: raw }
        : fail(`one of ${option.values?.join(', ')}`);
    case 'list': {
      if (raw === null) return { ok: true, value: [] };
      const value = Array.isArray(raw) ? raw.map(toStr) : undefined;
      return value && !value.includes(undefined)
        ? { ok: true, value }
        : fail('a list of strings');
    }
    case 'toggles': {
      const values = option.values ?? [];
      if (
        !isPlainObject(raw) ||
        !Object.entries(raw).every(
          ([k, v]) => values.includes(k) && typeof v === 'boolean',
        )
      ) {
        return fail(`a map of ${values.join(', ')} to true/false`);
      }
      const complete = values.every((v) => v in raw);
      return {
        ok: true,
        value: complete ? raw : { ...(current as object), ...raw },
      };
    }
  }
};

/** Where the read values come from, and where errors are collected */
type ReadContext = { errors: string[]; source: string };

const readOption = (
  option: ConfigOption<any>,
  raw: unknown,
  current: unknown,
  path: string[],
  ctx: ReadContext,
): unknown => {
  const res = coerceConfigValue(option, raw, current);
  if (res.ok) return res.value;
  ctx.errors.push(
    `Invalid value for "${path.join('.')}" ${ctx.source}: ${res.error}.`,
  );
  return current;
};

/** Sections are merged deeply, unknown keys are reported */
const readSection = (
  section: ConfigSection,
  raw: unknown,
  current: unknown,
  path: string[],
  ctx: ReadContext,
): unknown => {
  if (raw === null) return current;
  if (!isPlainObject(raw)) {
    ctx.errors.push(`"${path.join('.')}" ${ctx.source} needs to be a map.`);
    return current;
  }

  const value: Record<string, unknown> = { ...(current as object) };
  for (const [key, child] of Object.entries(raw)) {
    const childNode = section.children[key];
    if (childNode === undefined) {
      ctx.errors.push(
        `Unknown option "${[...path, key].join('.')}" ${ctx.source}.`,
      );
      continue;
    }
    value[key] = readNode(childNode, child, value[key], [...path, key], ctx);
  }
  return value;
};

/**
 * Entries of collections are merged by their id: present entries are
 * updated, new ones are added at the end. `null` clears the list.
 */
const readCollection = (
  collection: ConfigCollection,
  raw: unknown,
  current: unknown,
  path: string[],
  ctx: ReadContext,
): unknown => {
  const name = path.join('.');
  if (raw === null) return [];
  if (!Array.isArray(raw)) {
    ctx.errors.push(`"${name}" ${ctx.source} needs to be a list.`);
    return current;
  }

  const value = [...(current as { id: string }[])];
  const seen: string[] = [];
  raw.forEach((item, i) => {
    const id = isPlainObject(item) ? toStr(item.id)?.trim() : undefined;
    if (!id) {
      ctx.errors.push(`Entry ${i} of "${name}" ${ctx.source} needs an "id".`);
      return;
    }
    if (seen.some((s) => isSameId(s, id))) {
      ctx.errors.push(`Duplicate entry "${id}" in "${name}" ${ctx.source}.`);
      return;
    }
    seen.push(id);

    const idx = value.findIndex((e) => isSameId(e.id, id));
    const existing = value[idx];
    const entry = readSection(
      collection.item,
      { ...(item as object), id: existing?.id ?? id },
      existing ?? getDefaultEntry(collection, id),
      [...path, id],
      ctx,
    ) as { id: string };
    if (existing) value[idx] = entry;
    else value.push(entry);
  });
  return value;
};

const readNode = (
  node: ConfigNode,
  raw: unknown,
  current: unknown,
  path: string[],
  ctx: ReadContext,
): unknown => {
  if (raw === undefined) return current;
  switch (node.kind) {
    case 'option':
      return readOption(node, raw, current, path, ctx);
    case 'section':
      return readSection(node, raw, current, path, ctx);
    case 'collection':
      return readCollection(node, raw, current, path, ctx);
  }
};

/**
 * Reads the value of a node from raw data (e.g. a parsed YAML file) and
 * merges it into the current value: sections are merged deeply, entries of
 * collections are merged by their id, all other values are replaced.
 * Invalid values and unknown keys are added to `errors` (and skipped, so
 * that all errors can be reported at once).
 */
export const readConfigNode = (
  node: ConfigNode,
  raw: unknown,
  current: unknown,
  path: string[],
  errors: string[],
  source = 'in the config file',
): unknown => readNode(node, raw, current, path, { errors, source });
