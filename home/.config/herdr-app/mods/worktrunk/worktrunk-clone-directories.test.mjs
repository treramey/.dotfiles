import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadWorktrunkCloneDirectories } from "./worktrunk-clone-directories.js";

test("clone directories come from the target home and include only immediate folders", async () => {
  const temp = mkdtempSync(join(tmpdir(), "worktrunk-directories-"));
  const homes = { local: join(temp, "local"), workstation: join(temp, "remote") };
  const execute = async (command, args, options) => {
    const home = homes[options.on ?? "local"];
    assert.ok(home, "unexpected machine");
    const result = spawnSync(command, args, { encoding: "utf8", env: { ...process.env, HOME: home } });
    return { code: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  try {
    mkdirSync(join(homes.local, "code", "personal"), { recursive: true });
    mkdirSync(join(homes.workstation, "code", "work", "nested"), { recursive: true });
    mkdirSync(join(homes.workstation, "code", "with spaces "));
    writeFileSync(join(homes.workstation, "code", "not-a-directory"), "ignored");
    assert.deepEqual(await loadWorktrunkCloneDirectories(null, execute), ["~/code/personal"]);
    assert.deepEqual(await loadWorktrunkCloneDirectories("workstation", execute), ["~/code/with spaces ", "~/code/work"]);
    rmSync(join(homes.workstation, "code"), { recursive: true });
    await assert.rejects(loadWorktrunkCloneDirectories("workstation", execute), /couldn't read ~\/code or ~\/Code on workstation/);
    mkdirSync(join(homes.workstation, "Code", "work"), { recursive: true });
    assert.deepEqual(await loadWorktrunkCloneDirectories("workstation", execute), ["~/Code/work"]);
    symlinkSync("Code", join(homes.workstation, "code"));
    assert.deepEqual(await loadWorktrunkCloneDirectories("workstation", execute), ["~/code/work"]);
    rmSync(join(homes.workstation, "code"));
    mkdirSync(join(homes.workstation, "code", "personal"), { recursive: true });
    assert.deepEqual(await loadWorktrunkCloneDirectories("workstation", execute), ["~/code/personal", "~/Code/work"]);
    rmSync(join(homes.workstation, "Code"), { recursive: true });
    rmSync(join(homes.workstation, "code"), { recursive: true });
    mkdirSync(join(homes.workstation, "code"));
    assert.deepEqual(await loadWorktrunkCloneDirectories("workstation", execute), []);
    mkdirSync(join(homes.workstation, "code", "bad\nname"));
    await assert.rejects(loadWorktrunkCloneDirectories("workstation", execute), /cannot be displayed safely/);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
