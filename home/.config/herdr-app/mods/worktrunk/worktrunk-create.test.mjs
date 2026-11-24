import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadWorktrunkBases, loadWorktrunkProject, createWorktrunkBranch, prepareRemoteWorktrunk } from "./worktrunk-create.js";

test("new worktrees use an exact base, leave new branches untracked, and refuse existing branches or paths", async () => {
  const temp = mkdtempSync(join(tmpdir(), "worktrunk-create-test-"));
  const root = join(temp, "project");
  const git = (...args) => {
    const result = spawnSync("git", args, { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const execute = async (command, args) => {
    if (command === "wt") args = ["--config-set", `worktree-path='${root}/{{ branch | sanitize }}'`, ...args];
    const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  try {
    const source = join(temp, "source");
    git("init", "-b", "main", source);
    git("-C", source, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture");
    mkdirSync(root);
    git("clone", "--bare", source, join(root, ".bare"));
    writeFileSync(join(root, ".git"), "gitdir: ./.bare\n");
    git("-C", root, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
    git("-C", root, "config", "worktree.useRelativePaths", "true");
    git("-C", root, "fetch", "origin");
    git("-C", root, "remote", "set-head", "origin", "--auto");
    git("-C", root, "worktree", "add", "main", "main");
    const bases = await loadWorktrunkBases(execute);
    assert.deepEqual(await loadWorktrunkProject(execute), { name: "project", path: root });
    assert.deepEqual(bases.map(base => base.name), ["origin/main", "main"]);
    git("-C", root, "config", "branch.autoSetupMerge", "always");
    const remote = bases[0];
    const row = await createWorktrunkBranch("feature/new-work", remote, execute);
    assert.equal(row.name, "feature/new-work");
    assert.equal(row.path, join(root, "feature-new-work"));
    assert.equal(git("-C", root, "for-each-ref", "--format=%(upstream)", `refs/heads/${row.name}`), "");
    assert.equal(git("-C", row.path, "rev-parse", "HEAD"), git("-C", root, "rev-parse", remote.ref));
    assert.equal(git("-C", row.path, "status", "--porcelain"), "");
    await assert.rejects(createWorktrunkBranch(row.name, remote, execute), /already exists/);
    const local = await createWorktrunkBranch("local-topic", bases[1], execute);
    const upstream = spawnSync("git", ["-C", local.path, "rev-parse", "--abbrev-ref", "@{upstream}"], { encoding: "utf8" });
    assert.notEqual(upstream.status, 0);
    mkdirSync(join(root, "occupied"));
    writeFileSync(join(root, "occupied", "keep"), "do not overwrite");
    await assert.rejects(createWorktrunkBranch("occupied", remote, execute));
    assert.equal(readFileSync(join(root, "occupied", "keep"), "utf8"), "do not overwrite");
    for (const name of ["", "-force", "@", "^", "bad name", "../escape", "@{-1}", "bad\nname"]) {
      await assert.rejects(createWorktrunkBranch(name, remote, execute), /branch name/);
    }
    assert.equal(git("-C", row.path, "branch", "--show-current"), row.name);
    git("-C", source, "switch", "-c", "remote-topic");
    git("-C", source, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "remote topic");
    git("-C", root, "fetch", "origin");
    const remoteTopic = (await loadWorktrunkBases(execute)).find(base => base.name === "origin/remote-topic");
    const remoteRow = await prepareRemoteWorktrunk(remoteTopic, execute);
    assert.equal(remoteRow.name, "remote-topic");
    assert.equal(git("-C", remoteRow.path, "rev-parse", "HEAD"), git("-C", root, "rev-parse", remoteTopic.ref));
    // Opening an existing remote branch preserves matching tracking.
    assert.equal(git("-C", remoteRow.path, "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/remote-topic");
    git("-C", remoteRow.path, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "local unpublished");
    const unpublished = git("-C", remoteRow.path, "rev-parse", "HEAD");
    assert.deepEqual(await prepareRemoteWorktrunk(remoteTopic, execute), remoteRow);
    assert.equal(git("-C", remoteRow.path, "rev-parse", "HEAD"), unpublished);
    git("-C", root, "worktree", "remove", remoteRow.path);
    git("-C", root, "worktree", "remove", row.path);
    git("-C", root, "worktree", "remove", local.path);
    git("-C", root, "worktree", "remove", join(root, "main"));
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
