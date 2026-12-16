import {
  type ConfigCollection,
  DETECTED_LISTS,
  type DetectedList,
  type DeviceConfig,
  type DeviceKind,
  findEntry,
  getDefaultEntry,
  getDetectedList,
  getDetectedListCollection,
  setDetectedList,
} from '@dashdot/config';
import {
  applyYamlConfig,
  CONFIG_ENV,
  completeConfigDocument,
  createSectionMap,
  findEntryNode,
  isEmptyNode,
  updateConfigFile,
  writeValuesToDocument,
} from '@dashdot/config-loader';
import { c, createLogger } from '@dashdot/log';
import {
  type Document,
  isMap,
  isSeq,
  type Scalar,
  type YAMLMap,
  YAMLSeq,
} from 'yaml';
import { CONFIG, CONFIG_META, exitWithConfigError } from './index';

const log = createLogger('config');

export type DetectedDevice = {
  id: string;
  /** A short description of the device, added as a comment to the file */
  label?: string;
  /**
   * The values of the entry, when it is added (e.g. the RAID of a drive, or
   * `enabled: false` for drives that match a filter)
   */
  values?: Record<string, unknown>;
};

const createDetectedEntry = <T extends { id: string }>(
  collection: ConfigCollection,
  device: DetectedDevice,
): T => ({
  ...getDefaultEntry<T>(collection, device.id),
  ...device.values,
});

/**
 * Merges detected devices into a list (e.g. `storage.devices`): the ids of
 * present entries are adjusted to the detected ones (they are matched
 * case-insensitively) and, if `add` is set, the missing detected devices are
 * added at the end.
 *
 * Returns the new list and the added devices.
 */
export const mergeDetectedDevices = <T extends { id: string }>(
  listName: DetectedList,
  list: T[],
  detected: DetectedDevice[],
  add: boolean,
): { list: T[]; added: DetectedDevice[] } => {
  for (const device of detected) {
    const existing = findEntry(list, device.id);
    if (existing) existing.id = device.id;
  }
  if (!add) return { list, added: [] };

  const collection = getDetectedListCollection(listName);
  const added = detected.filter((d) => !findEntry(list, d.id));
  return {
    list: [...list, ...added.map((d) => createDetectedEntry<T>(collection, d))],
    added,
  };
};

/**
 * Adds devices to a list of a config document (e.g. `storage.devices`), if
 * they are not present yet, with their description as a comment.
 */
export const addDevicesToDocument = (
  doc: Document,
  listName: DetectedList,
  devices: DetectedDevice[],
) => {
  completeConfigDocument(doc);
  const [sectionKey, key] = DETECTED_LISTS[listName];
  const section = (doc.contents as YAMLMap).get(sectionKey, true);
  if (!isMap(section)) return;

  const current: unknown = section.get(key, true);
  let list: YAMLSeq;
  if (isSeq(current)) {
    list = current;
  } else if (isEmptyNode(current)) {
    list = new YAMLSeq();
    section.set(key, list);
  } else {
    return;
  }

  const collection = getDetectedListCollection(listName);
  for (const device of devices) {
    if (findEntryNode(list, device.id)) continue;
    const map = createSectionMap(
      doc,
      collection.item,
      createDetectedEntry(collection, device),
    );
    if (device.label) {
      (map.items[0]?.value as Scalar).comment = ` ${device.label}`;
    }
    list.items.push(map);
  }
  if (list.items.length > 0) list.flow = false;
};

/** A change of the config file; all changes are written at once */
type FileUpdate = { change: string; apply: (doc: Document) => void };

/**
 * Merges the detected devices into a list of the config (see
 * `mergeDetectedDevices`). Returns the update of the file, if devices were
 * added.
 */
const syncList = (
  listName: DetectedList,
  detected: DetectedDevice[],
  add: boolean,
): FileUpdate | undefined => {
  const { list, added } = mergeDetectedDevices(
    listName,
    getDetectedList(CONFIG, listName),
    detected,
    add,
  );
  setDetectedList(CONFIG, listName, list);
  if (added.length === 0) return undefined;

  const ids = added.map((d) => d.id).join(', ');
  log.info(
    `Adding detected entries to ${c.value(listName)}: ${added.map((d) => c.value(d.id)).join(', ')}`,
  );
  return {
    change: `detected entries of "${listName}" (${ids})`,
    apply: (doc) => addDevicesToDocument(doc, listName, added),
  };
};

/**
 * Applies the device settings of the legacy environment variables. Like on
 * startup, their values are written to the config file, and `DASHDOT_CONFIG`
 * still takes precedence over them (but is not written).
 */
const applyLegacyDevices = (legacy: Record<string, unknown>): FileUpdate => {
  const errors: string[] = [];
  applyYamlConfig(
    CONFIG,
    legacy,
    errors,
    'in the legacy environment variables',
  );
  const fileValues = structuredClone(CONFIG);
  applyYamlConfig(CONFIG, CONFIG_META.envConfig, errors, `in ${CONFIG_ENV}`);
  if (errors.length > 0) {
    exitWithConfigError(
      `The config is invalid:\n${errors.map((e) => `- ${e}`).join('\n')}`,
    );
  }

  return {
    change: 'values of the legacy environment variables',
    apply: (doc) => writeValuesToDocument(doc, fileValues, legacy),
  };
};

const saveUpdates = (updates: FileUpdate[], warnings: string[]) => {
  if (updates.length === 0 || !CONFIG_META.writeFile) return;
  updateConfigFile(
    CONFIG_META.configFile,
    (doc) => {
      for (const update of updates) update.apply(doc);
    },
    updates.map((u) => u.change),
    warnings,
  );
};

/** Warns about configured devices that were not detected */
const warnUndetectedDevices = (
  kind: DeviceKind,
  detected: DetectedDevice[],
  warnings: string[],
) => {
  for (const device of CONFIG[kind].devices as DeviceConfig[]) {
    const isVirtual = 'virtual' in device && device.virtual;
    if (!isVirtual && !findEntry(detected, device.id)) {
      warnings.push(
        `Device "${device.id}" in "${kind}.devices" was not detected, ignoring it.`,
      );
    }
  }
};

/**
 * Syncs the detected devices with the device lists of a widget (e.g.
 * `storage.devices` and `storage.raids`): if the device list is empty, it is
 * filled with all detected devices. If `auto_add_new_devices.enabled` is set,
 * new devices are added at the end. Afterwards, the device settings of the legacy
 * environment variables are applied. All changes are written to the config
 * file.
 */
export const syncDevices = (
  kind: DeviceKind,
  lists: Partial<Record<DetectedList, DetectedDevice[]>>,
  /** Device settings of legacy environment variables (a partial config) */
  legacy?: Record<string, unknown>,
) => {
  const warnings: string[] = [];
  const add =
    CONFIG[kind].devices.length === 0 ||
    CONFIG[kind].auto_add_new_devices.enabled;

  const updates = Object.entries(lists).flatMap(
    ([listName, detected]) =>
      syncList(listName as DetectedList, detected, add) ?? [],
  );
  if (legacy) updates.push(applyLegacyDevices(legacy));
  saveUpdates(updates, warnings);

  warnUndetectedDevices(kind, lists[`${kind}.devices`] ?? [], warnings);
  for (const warning of warnings) log.warn(warning);
};

/**
 * Selects the shown devices out of the detected ones, in the order of the
 * device list. If the list is empty, all detected devices are shown.
 */
export const selectDevices = <T extends { id: string }, D extends DeviceConfig>(
  detected: T[],
  devices: D[],
): { item: T; device?: D }[] => {
  if (devices.length === 0) return detected.map((item) => ({ item }));

  return devices.flatMap((device) => {
    if (!device.enabled) return [];
    const item = findEntry(detected, device.id);
    return item ? [{ item, device }] : [];
  });
};
