import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { worktrunkCloneCommand, WORKTRUNK_CLONE_SCRIPT } from "./worktrunk-clone.js";

test("clone form validates destinations and passes URL and machine literally", () => {
  const form = { url: "git@example.com:owner/repo.git", directory: "~/code/with spaces ", name: "repo; touch nope" };
  const args = worktrunkCloneCommand(form, "workstation");
  assert.equal(args.machine, "workstation");
  assert.deepEqual(args.argv.slice(4, 7), [form.url, form.directory, form.name]);
  assert.equal(worktrunkCloneCommand({ ...form, directory: "~/Code/work" }, "workstation").argv[5], "~/Code/work");
  for (const name of ["..", ".", "a/b", "-repo", "bad\nname"]) {
    assert.throws(() => worktrunkCloneCommand({ ...form, name }, null), /folder name/);
  }
  for (const url of ["--upload-pack=evil", "ext::evil", "https://host/a\ncommand"]) {
    assert.throws(() => worktrunkCloneCommand({ ...form, url }, null), /repository URL/);
  }
  for (const directory of ["relative", "~/", "~/code/", "~/code/..", "~/code/../elsewhere", "/tmp/work", "~/code/work/nested"]) {
    assert.throws(() => worktrunkCloneCommand({ ...form, directory }, null), /parent directory/);
  }
});

test("clone builds a canonical root, tracks the default branch, and refuses existing paths", () => {
  const temp = mkdtempSync(join(tmpdir(), "worktrunk-clone-test-"));
  const run = (command, args, options = {}) => spawnSync(command, args, { encoding: "utf8", ...options });
  const git = (...args) => {
    const result = run("git", args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    const source = join(temp, "source");
    git("init", "-b", "Development", source);
    writeFileSync(join(source, "README"), "fixture\n");
    git("-C", source, "add", "README");
    git("-C", source, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "fixture");
    git("-C", source, "branch", "topic");
    const name = "repo $(touch SHOULD_NOT_EXIST)";
    const root = join(temp, name);
    const result = run("sh", ["-c", WORKTRUNK_CLONE_SCRIPT, "clone-test", source, temp, name]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(root, ".git"), "utf8"), "gitdir: ./.bare\n");
    assert.equal(git("-C", root, "rev-parse", "--is-bare-repository"), "true");
    assert.equal(git("-C", root, "config", "remote.origin.fetch"), "+refs/heads/*:refs/remotes/origin/*");
    assert.equal(git("-C", root, "config", "core.logAllRefUpdates"), "true");
    assert.equal(git("-C", root, "config", "worktree.useRelativePaths"), "true");
    assert.equal(git("-C", join(root, "Development"), "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/Development");
    assert.equal(git("-C", join(root, "Development"), "status", "--porcelain"), "");
    assert.ok(git("-C", root, "worktree", "list").includes("Development"));
    assert.ok(!existsSync(join(temp, "SHOULD_NOT_EXIST")));
    const retry = run("sh", ["-c", WORKTRUNK_CLONE_SCRIPT, "clone-test", source, temp, name]);
    assert.notEqual(retry.status, 0);
    assert.match(retry.stderr, /destination already exists/);
    assert.equal(readFileSync(join(root, "Development", "README"), "utf8"), "fixture\n");
    const occupied = join(temp, "occupied");
    mkdirSync(occupied);
    writeFileSync(join(occupied, "keep"), "keep");
    assert.notEqual(run("sh", ["-c", WORKTRUNK_CLONE_SCRIPT, "clone-test", source, temp, "occupied"]).status, 0);
    assert.equal(readFileSync(join(occupied, "keep"), "utf8"), "keep");
    const failure = run("sh", ["-c", WORKTRUNK_CLONE_SCRIPT, "clone-test", join(temp, "missing"), temp, "failed"]);
    assert.notEqual(failure.status, 0);
    assert.match(failure.stderr, /Files retained/);
    assert.ok(existsSync(join(temp, "failed")));

    // Exercise the actual terminal argv, including ~/ expansion and shell handoff cwd.
    const shell = join(temp, "shell");
    writeFileSync(shell, '#!/bin/sh\npwd > "$HOME/shell-cwd"\n', { mode: 0o700 });
    mkdirSync(join(temp, "code", "work"), { recursive: true });
    const launch = worktrunkCloneCommand({ url: "https://example.invalid/repo.git", directory: "~/code/work", name: "terminal" }, null);
    launch.argv[4] = source;
    const terminal = run(launch.argv[0], launch.argv.slice(1), { env: { ...process.env, HOME: temp, SHELL: shell } });
    assert.equal(terminal.status, 0, terminal.stderr);
    assert.equal(readFileSync(join(temp, "shell-cwd"), "utf8").trim(), join(temp, "code", "work", "terminal", "Development"));
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
