import { test } from "node:test";
import assert from "node:assert/strict";
import { worktrunkRowDetails } from "./worktrunk-catalog.js";

test("branch details keep compact counts and omit missing checks", () => {
  const details = worktrunkRowDetails({ headDiff: { added: 0, deleted: 0 }, baseBranch: "Development",
    base: { ahead: 2, behind: 28, diff: { added: 2347, deleted: 271 } },
    committedAt: "2026-01-01T00:00:00Z" }, Date.parse("2026-02-04T00:00:00Z"));
  assert.ok(details.includes("HEAD +0 −0"));
  assert.ok(details.includes("Development ↑2 ↓28"));
  assert.ok(details.includes("+2347 −271"));
  assert.ok(!details.includes("Lines vs"));
  assert.ok(details.includes("34d"));
  assert.ok(!details.includes("Checks"));
  assert.equal(worktrunkRowDetails({}), "");
});
