const MAX_SNAPSHOTS = 6;
const MAX_AGE_MS = 15000;
const MAX_CHARS = 262144;

function validSnapshots(cache, now) {
  if (!Array.isArray(cache)) return [];
  return cache.filter(entry => entry && (entry.machine === null || typeof entry.machine === "string") &&
    typeof entry.folder === "string" && typeof entry.stdout === "string" && entry.stdout.length <= MAX_CHARS &&
    Number.isFinite(entry.savedAt) && now >= entry.savedAt && now - entry.savedAt <= MAX_AGE_MS);
}

// Cached previews are machine/cwd-specific, briefly retained, and never authorize a branch action.
export function readWorktrunkSnapshot(cache, machine, folder, now = Date.now()) {
  return validSnapshots(cache, now).find(entry => entry.machine === (machine ?? null) && entry.folder === folder)?.stdout ?? null;
}

// Keep a bounded set of successful catalogs; null invalidates a repository after errors or mutations.
export function updateWorktrunkSnapshot(cache, machine, folder, stdout, now = Date.now()) {
  const entries = validSnapshots(cache, now).filter(entry => entry.machine !== (machine ?? null) || entry.folder !== folder);
  if (typeof stdout === "string" && stdout.length <= MAX_CHARS && typeof folder === "string") {
    entries.unshift({ machine: machine ?? null, folder, stdout, savedAt: now });
  }
  return entries.slice(0, MAX_SNAPSHOTS);
}

// Shared storage survives overlay destruction; expiration prevents using snapshots from old app sessions.
export const WORKTRUNK_CACHE_KEY = "worktrunk.catalog-previews.v1";
