import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { copyWorktrunkEnv } from "./worktrunk-env.js";

test("base checkout env copies stay ignored, private, and never overwrite target files", async () => {
  const temp = mkdtempSync(join(tmpdir(), "worktrunk-env-"));
  const source = join(temp, "Development"), target = join(temp, "feature");
  const git = (...args) => {
    const result = spawnSync("git", args, { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const execute = async (cmd, args) => {
    const result = spawnSync(cmd, args, { cwd: target, encoding: "utf8" });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  try {
    git("init", "-b", "Development", source);
    writeFileSync(join(source, ".gitignore"), ".env.local\n");
    git("-C", source, "add", ".gitignore");
    git("-C", source, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "fixture");
    git("-C", source, "worktree", "add", "-b", "feature", target);
    writeFileSync(join(source, ".env.local"), "fixture-only");
    const base = { ref: "refs/remotes/origin/Development" };
    await copyWorktrunkEnv({ path: target }, base, execute);
    assert.equal(readFileSync(join(target, ".env.local"), "utf8"), "fixture-only");
    assert.equal(statSync(join(target, ".env.local")).mode & 0o777, 0o600);
    assert.equal(git("-C", target, "status", "--porcelain"), "");
    writeFileSync(join(target, ".env.local"), "keep-target");
    await copyWorktrunkEnv({ path: target }, base, execute);
    assert.equal(readFileSync(join(target, ".env.local"), "utf8"), "keep-target");
    writeFileSync(join(source, ".env"), "must-not-leak");
    await assert.rejects(copyWorktrunkEnv({ path: target }, base, execute), /not ignored/);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
