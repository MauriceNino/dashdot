import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CONFIG_JSON_SCHEMA_URL,
  CONFIG_SCHEMA,
  type Config,
  type ConfigCollection,
  type ConfigNode,
  type ConfigOption,
  type ConfigSection,
  findEntry,
  isPlainObject,
  isSameId,
} from '@dashdot/config';
import {
  Document,
  isMap,
  isScalar,
  isSeq,
  type Pair,
  parseDocument,
  type Scalar,
  YAMLMap,
  YAMLSeq,
} from 'yaml';

/*
 * Creating, completing and updating the YAML document of the config file,
 * keeping the comments and formatting of the user.
 */

const createValue = (doc: Document, value: unknown) => {
  const node = doc.createNode(value);
  // Show empty collections and short lists inline (e.g. `[os, cpu, ram]`)
  if (
    (isSeq(node) || isMap(node)) &&
    (node.items.length === 0 ||
      (isSeq(node) && JSON.stringify(value).length <= 50))
  ) {
    node.flow = true;
  }
  return node;
};

/** Added above options with items that can be ordered and toggled */
const TOGGLES_COMMENT =
  ' Order matters: shown in this order, set to false to hide';

/** Added above the device lists, which are filled from the detected devices */
const DEVICES_COMMENT =
  ' Remove all entries to fill this list with the detected devices again';

const commentFor = (key: string, node: ConfigNode): string | undefined => {
  if (node.kind === 'option' && node.type === 'toggles') return TOGGLES_COMMENT;
  if (node.kind === 'collection' && key === 'devices') return DEVICES_COMMENT;
  return undefined;
};

const createNodePair = (
  doc: Document,
  key: string,
  node: ConfigNode,
  spaceBefore: boolean,
  value?: unknown,
): Pair => {
  const valueNode =
    node.kind === 'section'
      ? createSectionMap(doc, node, value as Record<string, unknown>)
      : createValue(
          doc,
          value ?? (node.kind === 'collection' ? [] : node.default),
        );
  const pair = doc.createPair(key, valueNode);
  if (spaceBefore) (pair.key as Scalar).spaceBefore = true;
  const comment = commentFor(key, node);
  if (comment) (pair.key as Scalar).commentBefore = comment;
  return pair;
};

export const createSectionMap = (
  doc: Document,
  section: ConfigSection,
  values?: Record<string, unknown>,
  topLevel = false,
): YAMLMap => {
  const map = new YAMLMap();
  for (const [key, child] of Object.entries(section.children)) {
    map.items.push(
      createNodePair(
        doc,
        key,
        child,
        // Separate the top-level sections with a blank line
        topLevel && map.items.length > 0,
        values?.[key],
      ),
    );
  }
  return map;
};

/**
 * Serializes a config document consistently.
 */
export const stringifyConfigDocument = (doc: Document): string =>
  doc.toString({ flowCollectionPadding: false });

/**
 * The comment at the top of the file. The options are not described in the
 * file itself, but in the docs and the JSON schema (which editors with the
 * YAML language server use for autocompletion and descriptions on hover).
 */
const HEADER = [
  ` yaml-language-server: $schema=${CONFIG_JSON_SCHEMA_URL}`,
  '',
  ' Configuration of Dashdot, containing all available options.',
  ' Missing options are added with their default values on startup.',
  ' Docs: https://getdashdot.com/docs/configuration',
].join('\n');

/**
 * Creates a YAML document with all options and their default values.
 */
export const createConfigDocument = (): Document => {
  const doc = new Document();
  doc.contents = createSectionMap(doc, CONFIG_SCHEMA, undefined, true);
  doc.commentBefore = HEADER;
  return doc;
};

const pairKey = (pair: Pair): unknown =>
  isScalar(pair.key) ? pair.key.value : pair.key;

export const isEmptyNode = (node: unknown) =>
  node == null || (isScalar(node) && node.value == null);

/**
 * Inserts a missing option/section with its default value at the given
 * index of a map.
 */
const insertMissingPair = (
  doc: Document,
  map: YAMLMap,
  index: number,
  key: string,
  node: ConfigNode,
  topLevel: boolean,
) => {
  const first = map.items[0];
  if (index === 0 && first && map.commentBefore) {
    // Keep the comment at the top of the map with its original item
    const firstKey = first.key as Scalar;
    firstKey.commentBefore = [map.commentBefore, firstKey.commentBefore]
      .filter(Boolean)
      .join('\n');
    map.commentBefore = undefined;
  }
  // Separate the top-level sections with a blank line
  const pair = createNodePair(doc, key, node, topLevel && index > 0);
  map.items.splice(index, 0, pair);
};

/**
 * Adds the missing parts of a present option/section (e.g. missing toggle
 * items or options of a section). Returns the paths of the added parts.
 */
const completePair = (
  doc: Document,
  pair: Pair,
  node: ConfigNode,
  path: string[],
): string[] => {
  if (node.kind === 'option') {
    return node.type === 'toggles'
      ? completeToggles(doc, pair, node, path)
      : [];
  }
  if (node.kind === 'collection') {
    return isSeq(pair.value)
      ? completeEntries(doc, pair.value, node, path)
      : [];
  }

  // Values that are not a map are reported when the config is read
  if (isMap(pair.value)) {
    return addMissingNodes(doc, pair.value, node, path);
  }
  if (isEmptyNode(pair.value)) {
    // An empty section (e.g. `cpu:`)
    pair.value = createSectionMap(doc, node);
    return [path.join('.')];
  }
  return [];
};

/**
 * Adds all options that are missing in the given map, in schema order.
 * Returns the paths of the added options/sections.
 */
const addMissingNodes = (
  doc: Document,
  map: YAMLMap,
  section: ConfigSection,
  parentPath: string[],
): string[] => {
  const added: string[] = [];
  // The index of the previous option of the schema in the map
  let lastIdx = -1;

  for (const [key, child] of Object.entries(section.children)) {
    const path = [...parentPath, key];
    const idx = map.items.findIndex((p) => pairKey(p) === key);

    if (idx === -1) {
      lastIdx++;
      insertMissingPair(doc, map, lastIdx, key, child, parentPath.length === 0);
      added.push(path.join('.'));
    } else {
      lastIdx = idx;
      added.push(...completePair(doc, map.items[idx] as Pair, child, path));
    }
  }

  return added;
};

/**
 * Adds the missing items of a toggles option (with their default value), or
 * all items if it is empty.
 */
const completeToggles = (
  doc: Document,
  pair: Pair,
  option: ConfigOption<Record<string, boolean>>,
  path: string[],
): string[] => {
  if (isMap(pair.value)) {
    const added: string[] = [];
    for (const [item, value] of Object.entries(option.default)) {
      if (!pair.value.has(item)) {
        pair.value.set(item, value);
        added.push([...path, item].join('.'));
      }
    }
    return added;
  }

  if (!isEmptyNode(pair.value)) return [];
  pair.value = createValue(doc, option.default);
  const key = pair.key as Scalar;
  if (!key.commentBefore) key.commentBefore = TOGGLES_COMMENT;
  return [path.join('.')];
};

export const entryId = (item: unknown): string | undefined => {
  if (!isMap(item)) return undefined;
  const id = item.get('id');
  return typeof id === 'string' || typeof id === 'number'
    ? String(id)
    : undefined;
};

/** The map of the entry with the given id in a list of the document */
export const findEntryNode = (seq: YAMLSeq, id: string): YAMLMap | undefined =>
  seq.items.find((item): item is YAMLMap => {
    const itemId = entryId(item);
    return itemId !== undefined && isSameId(itemId, id);
  });

/**
 * Adds the missing options of all entries of a collection (e.g. a device
 * with only an `id`).
 */
const completeEntries = (
  doc: Document,
  seq: YAMLSeq,
  collection: ConfigCollection,
  path: string[],
): string[] =>
  seq.items.flatMap((item) => {
    const id = entryId(item);
    if (id === undefined) return [];
    return addMissingNodes(doc, item as YAMLMap, collection.item, [
      ...path,
      id,
    ]);
  });

/**
 * Adds all missing options with their default values to a parsed config
 * document. Returns the paths of the added options/sections.
 */
export const completeConfigDocument = (doc: Document): string[] => {
  const root = doc.contents;
  if (
    root == null ||
    (isScalar(root) && (root.value == null || root.value === ''))
  ) {
    doc.contents = createConfigDocument().contents;
    // Keep comments of an otherwise empty file, below the header
    if (!doc.commentBefore?.includes('yaml-language-server')) {
      doc.commentBefore = [HEADER, doc.commentBefore]
        .filter(Boolean)
        .join('\n\n');
    }
    return ['<all>'];
  }
  if (!isMap(root)) {
    throw new Error('The config file needs to contain a map at the top level.');
  }
  return addMissingNodes(doc, root, CONFIG_SCHEMA, []);
};

/** Sets the value of an option, keeping its node (and comments) if possible */
const writeOptionValue = (
  doc: Document,
  map: YAMLMap,
  key: string,
  value: unknown,
) => {
  const current = map.get(key, true);
  if (isScalar(current) && (value === null || typeof value !== 'object')) {
    current.value = value;
  } else {
    map.set(key, createValue(doc, value));
  }
};

/** Writes a nested section, creating it if it is missing or not a map */
const writeNestedSection = (
  doc: Document,
  map: YAMLMap,
  key: string,
  section: ConfigSection,
  data: Record<string, unknown>,
  values: Record<string, unknown>,
) => {
  const current = map.get(key, true);
  if (isMap(current)) {
    writeSectionValues(doc, section, data, values, current);
  } else {
    map.set(key, createSectionMap(doc, section, values));
  }
};

/**
 * Writes the entries of a collection that are listed in `data` (by id):
 * present entries are updated, new ones are added at the end. `null` clears
 * the list.
 */
const writeCollectionValues = (
  doc: Document,
  map: YAMLMap,
  key: string,
  collection: ConfigCollection,
  data: unknown,
  values: { id: string }[],
) => {
  if (data === null) {
    map.set(key, createValue(doc, []));
    return;
  }
  if (!Array.isArray(data)) return;

  const current: unknown = map.get(key, true);
  let list: YAMLSeq;
  if (isSeq(current)) {
    list = current;
  } else {
    list = new YAMLSeq();
    map.set(key, list);
  }

  for (const entryData of data as Record<string, unknown>[]) {
    const id = String(entryData.id);
    const entry = findEntry(values, id) as Record<string, unknown> | undefined;
    if (!entry) continue;
    const item = findEntryNode(list, id);
    if (item) {
      const { id: _, ...rest } = entryData;
      writeSectionValues(doc, collection.item, rest, entry, item);
    } else {
      list.items.push(createSectionMap(doc, collection.item, entry));
    }
  }
  if (list.items.length > 0) list.flow = false;
};

/**
 * Writes the options of `data` (a partial config) to a map of the document,
 * with their values from `values` (the complete config).
 */
const writeSectionValues = (
  doc: Document,
  section: ConfigSection,
  data: Record<string, unknown>,
  values: Record<string, unknown>,
  map: YAMLMap,
) => {
  for (const [key, raw] of Object.entries(data)) {
    const child = section.children[key];
    if (child === undefined || raw === undefined) continue;
    const value = values[key];

    switch (child.kind) {
      case 'option':
        writeOptionValue(doc, map, key, value);
        break;
      case 'section':
        if (isPlainObject(raw)) {
          writeNestedSection(
            doc,
            map,
            key,
            child,
            raw,
            value as Record<string, unknown>,
          );
        }
        break;
      case 'collection':
        writeCollectionValues(
          doc,
          map,
          key,
          child,
          raw,
          value as { id: string }[],
        );
        break;
    }
  }
};

/**
 * Writes the values of the options in `data` (a partial config) to a config
 * document. The values are taken from `config`, so that invalid values are
 * not written and partial values (e.g. toggles) are written completely.
 */
export const writeValuesToDocument = (
  doc: Document,
  config: Config,
  data: Record<string, unknown>,
) => {
  completeConfigDocument(doc);
  writeSectionValues(
    doc,
    CONFIG_SCHEMA,
    data,
    config as unknown as Record<string, unknown>,
    doc.contents as YAMLMap,
  );
};

/**
 * Writes the config file, if its content changed. If it cannot be written, a
 * warning lists the changes that are only applied until the next restart.
 * Returns whether the file is up to date.
 */
export const saveConfigFile = (
  file: string,
  content: string,
  original: string | undefined,
  changes: string[],
  warnings: string[],
): boolean => {
  if (content === original) return true;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    return true;
  } catch (e) {
    warnings.push(
      `Could not write the config file "${file}" (${(e as Error).message}). ` +
        `These changes are applied, but not saved: ${changes.length > 0 ? changes.join('; ') : 'formatting'}.`,
    );
    return false;
  }
};

/**
 * Reads the config file (or creates a new document if it does not exist),
 * updates it and writes it back. See `saveConfigFile`.
 */
export const updateConfigFile = (
  file: string,
  update: (doc: Document) => void,
  changes: string[],
  warnings: string[],
): boolean => {
  let original: string | undefined;
  let doc: Document;
  try {
    original = existsSync(file) ? readFileSync(file, 'utf-8') : undefined;
    doc =
      original === undefined ? createConfigDocument() : parseDocument(original);
    if (doc.errors.length > 0) throw doc.errors[0];
  } catch (e) {
    warnings.push(
      `Could not read the config file "${file}" (${(e as Error).message}). ` +
        `These changes are applied, but not saved: ${changes.join('; ')}.`,
    );
    return false;
  }
  update(doc);
  return saveConfigFile(
    file,
    stringifyConfigDocument(doc),
    original,
    changes,
    warnings,
  );
};
