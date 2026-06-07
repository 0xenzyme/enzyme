export function normalizeForHash(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function hashText(input: string): string {
  const normalized = normalizeForHash(input);
  let hash = 0x811c9dc5;

  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}
