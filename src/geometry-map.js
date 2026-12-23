// Exchange typed arrays directly, keeping materials, paint and animation local.
export function mapGeometry(value, convert) {
  if (value.isBufferGeometry || value.attributes) return convert(value);
  if (Array.isArray(value)) return value.map(v => mapGeometry(v, convert));
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, mapGeometry(v, convert)]));
}
