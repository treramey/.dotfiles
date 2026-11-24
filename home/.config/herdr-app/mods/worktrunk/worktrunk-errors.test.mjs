import { test } from "node:test";
import assert from "node:assert/strict";
import { describeWorktrunkError } from "./worktrunk-errors.js";

test("not-a-repository diagnostics become a recovery hint, with clean details retained", () => {
  const error = describeWorktrunkError("\x1b[31mError: git rev-parse --git-common-dir failed (exit 128)\nfatal: not a git repository\x1b[0m", null);
  assert.equal(error.title, "Not in a Git repository");
  assert.match(error.message, /Ctrl\+W/);
  assert.match(error.details, /exit 128/);
  assert.ok(!error.details.includes("\x1b"));
  assert.ok(!error.message.includes("rev-parse"));
});

test("missing tools and connection failures identify the target without claiming local fallback", () => {
  const missing = describeWorktrunkError("cannot start wt: No such file or directory (os error 2)", "omaterm");
  assert.equal(missing.title, "Worktrunk isn't available");
  assert.match(missing.message, /Install wt on omaterm/);
  assert.match(describeWorktrunkError("machine offline", "workstation").message, /Reconnect workstation/);
  assert.equal(describeWorktrunkError("unrecognized failure", null).title, "Couldn't load worktrees");
  assert.equal(describeWorktrunkError("machine offline", "workstation", "open").title, "Couldn't open worktree");
});
