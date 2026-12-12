// Deep-frozen values the page shares instead of copying (2026-11-22).
// A value is registered only after all of its children are frozen, so isImmutable(value) means the whole tree can
// never change and may be kept by reference. Frames are JSON trees (no cycles).
const verified = new WeakSet();

export function deepFreeze(value) {
  if (!value || typeof value !== 'object' || verified.has(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  Object.freeze(value);
  verified.add(value);
  return value;
}

export const isImmutable = value => !value || typeof value !== 'object' || verified.has(value);
