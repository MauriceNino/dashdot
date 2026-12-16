/** Replaces secrets and personal information in the output */
export const REDACTED = '<redacted>';

/** Keys of the raw data, that contain personal information */
const PERSONAL_KEYS = ['hostname', 'fqdn', 'serial', 'serialNum', 'mac', 'ip6'];

/** Formats raw data as JSON, with personal information redacted */
export const toRedactedJson = (value: unknown) => {
  return JSON.stringify(value, (key, v) =>
    PERSONAL_KEYS.includes(key) && v != null && v !== '' ? REDACTED : v,
  );
};
