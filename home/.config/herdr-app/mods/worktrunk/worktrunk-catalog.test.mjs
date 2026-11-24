import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeWorktrunkCatalog, filterWorktrunkRows, resolveWorktrunkPath, openWorktrunkSpace } from "./worktrunk-catalog.js";

const item = { branch: "main", worktree: { path: "/repo", current: true, main: true,
  changes: { staged: false, modified: true, untracked: true } }, head: { subject: "Fix search" } };
const decode = items => decodeWorktrunkCatalog(JSON.stringify({ schema: 2, items }));

test("decodes wt worktrees, detached heads and change state without exposing missing checkouts", () => {
  const rows = decode([item, { branch: "no-checkout" }, { ...item, worktree: { path: "/gone", prunable: { reason: "missing" } } },
    { ...item, branch: null, worktree: { path: "/detached", changes: { conflicted: true } } }]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].status, "Modified");
  assert.equal(rows[0].current, true);
  assert.equal(rows[1].status, "Local branch");
  assert.equal(rows[2].name, "Detached HEAD");
  assert.equal(rows[2].status, "Conflicts");
  assert.equal(filterWorktrunkRows(rows, "MAIN search modified").length, 1);
  assert.deepEqual(filterWorktrunkRows(rows, "main missing"), []);
  assert.equal(decode([{ ...item, worktree: { path: "/unknown" } }])[0].status, "Unknown");
});

test("local branches sort before origin regardless of wt order and both remain searchable", () => {
  const rows = decode([{ branch: "feature", remote: "origin" }, { branch: "feature-other", remote: "upstream" },
    { ...item, upstream: { remote: "origin", branch: "main" } }, { branch: "feature-local" }]);
  assert.deepEqual(rows.map(row => row.name), ["main", "feature-local", "origin/feature"]);
  assert.deepEqual(filterWorktrunkRows(rows, "feature").map(row => row.name), ["feature-local", "origin/feature"]);
  assert.equal(filterWorktrunkRows(rows, "origin/main")[0].name, "main");
});

test("branch preparation uses wt without hooks and refuses failed or missing paths", async () => {
  const row = { name: "origin/feature/topic", path: "" };
  const calls = [];
  const path = await resolveWorktrunkPath(row, async args => {
    calls.push(args);
    return { code: 0, stdout: JSON.stringify({ action: "created", path: "/repo/feature-topic" }) };
  });
  assert.equal(path, "/repo/feature-topic");
  assert.deepEqual(calls, [["switch", "--no-cd", "--no-hooks", "--format=json", "origin/feature/topic"]]);
  assert.equal(await resolveWorktrunkPath({ ...row, path }, async () => assert.fail("must not run wt")), path);
  await assert.rejects(resolveWorktrunkPath(row, async () => ({ code: 1, stderr: "path occupied" })), /path occupied/);
  await assert.rejects(resolveWorktrunkPath(row, async () => ({ code: 0, stdout: "{}" })), /no worktree path/);
  await assert.rejects(openWorktrunkSpace(row, null, [], async () => assert.fail("must not launch")), /prepare the branch/);
});

test("rejects wrong schemas and malformed launch paths", () => {
  for (const stdout of ["not json", "[]", '{"schema":1,"items":[]}', '{"schema":2,"items":[null]}']) {
    assert.throws(() => decodeWorktrunkCatalog(stdout));
  }
  assert.throws(() => decode([{ ...item, worktree: { path: 42 } }]), /invalid worktree/);
});

test("unopened worktrees create a space on the target with literal paths and optional agent argv", async () => {
  const row = { name: "feature", path: "/repo with 'quotes'/$literal" };
  const calls = [];
  const command = async (...args) => calls.push(args);
  await openWorktrunkSpace(row, "workstation", [], command);
  assert.deepEqual(calls.pop(), ["space.new", { name: row.name, folder: row.path, machine: "workstation" }]);
  const agent = { name: "Pi", installed: true, run: ["pi", "--model", "some-model"] };
  await openWorktrunkSpace(row, "workstation", [], command, agent);
  assert.deepEqual(calls.pop(), ["space.new", { name: row.name, folder: row.path, machine: "workstation", tab: "Pi", argv: agent.run }]);
  await openWorktrunkSpace(row, null, [], command);
  assert.deepEqual(calls.pop(), ["space.new", { name: row.name, folder: row.path }]);
  await assert.rejects(openWorktrunkSpace(row, null, [], async () => { throw new Error("offline"); }), /offline/);
  for (const invalid of [{ ...agent, installed: false }, { ...agent, run: [] }, { ...agent, run: [42] }]) {
    await assert.rejects(openWorktrunkSpace(row, null, [], async () => assert.fail("must not launch"), invalid), /agent is unavailable/);
  }
});

test("existing worktree spaces are reused and explicit agent launches target a new tab there", async () => {
  const row = { name: "feature", path: "/repo/feature" };
  const liveSpaces = [
    { id: "local", folder: row.path },
    { id: "other-machine", folder: row.path, machine: "omaterm" },
    { id: "same-name", name: row.name, folder: "/other/repo/feature", machine: "workstation" },
    { id: "workstation/existing", folder: row.path + "/", machine: "workstation" },
  ];
  const calls = [];
  const command = async (...args) => calls.push(args);
  await openWorktrunkSpace(row, "workstation", liveSpaces, command);
  assert.deepEqual(calls.pop(), ["space.select", { id: "workstation/existing" }]);
  await assert.rejects(openWorktrunkSpace(row, "workstation", liveSpaces, command, { installed: false }), /agent is unavailable/);
  assert.deepEqual(calls, []);
  const agent = { name: "Pi", installed: true, run: ["pi"] };
  await openWorktrunkSpace(row, "workstation", liveSpaces, command, agent);
  assert.deepEqual(calls.splice(0), [
    ["space.select", { id: "workstation/existing" }],
    ["tab.new", { space: "workstation/existing", folder: row.path, name: "Pi", argv: ["pi"] }],
  ]);
  await openWorktrunkSpace(row, null, liveSpaces, command);
  assert.deepEqual(calls.pop(), ["space.select", { id: "local" }]);
  await openWorktrunkSpace(row, "workstation", liveSpaces.slice(0, 3), command);
  assert.deepEqual(calls.pop(), ["space.new", { name: row.name, folder: row.path, machine: "workstation" }]);
  await assert.rejects(openWorktrunkSpace(row, "workstation", liveSpaces, async name => {
    assert.equal(name, "space.select");
    throw new Error("space unavailable");
  }), /space unavailable/);
});
