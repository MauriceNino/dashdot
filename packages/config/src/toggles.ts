/**
 * Returns the enabled items of a toggles option, in their order.
 *
 * Kept in its own module without dependencies, so that the view does not
 * bundle the config schema.
 */
export const getEnabledItems = <K extends string>(
  toggles: Record<K, boolean>,
): K[] => (Object.keys(toggles) as K[]).filter((k) => toggles[k]);
