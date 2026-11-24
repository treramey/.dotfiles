import test from "node:test";
import assert from "node:assert/strict";
import { readWorktrunkSnapshot, updateWorktrunkSnapshot } from "./worktrunk-cache.js";

test("catalog previews expire and cannot leak between machines or repository contexts", () => {
  const cache = updateWorktrunkSnapshot(null, "workstation", "/repo", "catalog", 1000);
  assert.equal(readWorktrunkSnapshot(cache, "workstation", "/repo", 1001), "catalog");
  assert.equal(readWorktrunkSnapshot(cache, null, "/repo", 1001), null);
  assert.equal(readWorktrunkSnapshot(cache, "workstation", "/repo/other", 1001), null);
  assert.equal(readWorktrunkSnapshot(cache, "workstation", "/repo", 16001), null);
  assert.equal(readWorktrunkSnapshot(cache, "workstation", "/repo", 999), null);
  assert.equal(readWorktrunkSnapshot({ stale: true }, "workstation", "/repo", 1001), null);
});

test("successful catalogs replace old data, invalidation removes it, and storage stays bounded", () => {
  let cache = [];
  for (let i = 0; i < 10; i++) cache = updateWorktrunkSnapshot(cache, null, `/repo${i}`, `data${i}`, 1000);
  assert.equal(cache.length, 6);
  assert.equal(readWorktrunkSnapshot(cache, null, "/repo0", 1000), null);
  cache = updateWorktrunkSnapshot(cache, null, "/repo9", "fresh", 1001);
  assert.equal(cache.length, 6);
  assert.equal(readWorktrunkSnapshot(cache, null, "/repo9", 1002), "fresh");
  cache = updateWorktrunkSnapshot(cache, null, "/repo9", null, 1003);
  assert.equal(readWorktrunkSnapshot(cache, null, "/repo9", 1004), null);
  cache = updateWorktrunkSnapshot(cache, null, "/large", "x".repeat(262145), 1004);
  assert.equal(readWorktrunkSnapshot(cache, null, "/large", 1004), null);
  assert.deepEqual(updateWorktrunkSnapshot(cache, null, "/repo", null, 20000), []);
});
