import test from "node:test";
import assert from "node:assert/strict";
import { openSingleInterface } from "./interface-overlays.js";

test("serialized hotkey bursts reuse overlays, including covered ones, and allow reopening after close", async () => {
  const overlays = [];
  let opened = 0;
  const execute = async (_command, args) => {
    if (args[0] === "status") return { code: 0, stdout: JSON.stringify({ overlays }) };
    assert.deepEqual(args.slice(0, 2), ["do", "mod.open"]);
    opened++;
    overlays.push(JSON.parse(args[2]).name);
    return { code: 0, stdout: '{"ok":true}' };
  };
  for (let i = 0; i < 10; i++) await openSingleInterface("worktrunk", execute);
  assert.equal(opened, 1);
  await openSingleInterface("sesh", execute);
  await openSingleInterface("worktrunk", execute);
  assert.deepEqual(overlays, ["worktrunk", "sesh"]);
  const prompt = () => { overlays.push("prompt"); opened++; };
  for (let i = 0; i < 10; i++) await openSingleInterface("prompt", execute, prompt);
  assert.equal(opened, 3);
  overlays.length = 0;
  await openSingleInterface("worktrunk", execute);
  assert.equal(opened, 4);
});

test("unknown overlay state fails closed rather than creating potential duplicates", async () => {
  for (const result of [{ code: 1, stderr: "offline" }, { code: 0, stdout: "{}" }, { code: 0, stdout: "not json" }]) {
    let calls = 0;
    await assert.rejects(openSingleInterface("worktrunk", async () => { calls++; return result; }));
    assert.equal(calls, 1);
  }
});
