import test from "node:test";
import assert from "node:assert/strict";
import { startFilmPlannerDev } from "./filmplanner-dev.js";

test("dev launch pins remote worktree and leaves the new split tab selected", async () => {
  const commands = [];
  const execute = async (command, args, options) => {
    if (command === "git" || command === "test") {
      assert.deepEqual(options, { cwd: "/repo/topic/subdir", on: "workstation" });
      return { code: 0, stdout: command === "git" ? "/repo/topic\n" : "" };
    }
    if (command === "hc") {
      assert.deepEqual(args, ["send", "api", "exec dotnet watch --project FilmPlanner.API --launch-profile https"]);
      return { code: 0, stdout: "{}" };
    }
    assert.equal(command, "herdr-app");
    assert.equal(options, undefined);
    if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ spaces: [{ tabs: [
      { id: "new-tab", terminals: [{ terminal: "api", pane: "api-pane" }] },
    ] }] }) };
    const action = { command: args[1], args: JSON.parse(args[2]) };
    commands.push(action);
    return { code: 0, stdout: JSON.stringify(action.command === "tab.new" ? { tab: "new-tab", terminal: "api" } : {}) };
  };
  await startFilmPlannerDev({ cwd: "/repo/topic/subdir", tab: "original" }, { id: "remote-space", machine: "workstation" }, execute);
  assert.equal(commands[0].args.space, "remote-space");
  assert.equal(commands[0].args.folder, "/repo/topic/filmPlanner");
  assert.equal(commands[0].args.argv, undefined);
  assert.equal(commands[1].args.pane, "api-pane");
  assert.equal(commands[1].args.argv.at(-1), "/repo/topic/film-planner-ui");
  assert.deepEqual(commands.map(action => action.command), ["tab.new", "pane.split"]);
});

test("missing projects fail before creating a tab", async () => {
  await assert.rejects(startFilmPlannerDev({ cwd: "/wrong", tab: "original" }, { id: "space", machine: null }, async command => {
    assert.notEqual(command, "herdr-app");
    return command === "git" ? { code: 0, stdout: "/wrong\n" } : { code: 1 };
  }), /missing .*FilmPlanner.API.csproj/);
});

test("repeated launch selects the existing dev tab without starting more servers", async () => {
  const calls = [];
  await startFilmPlannerDev({ tab: "original" }, {
    id: "space", tabs: [{ name: "filmplanner-dev", id: "existing-dev" }],
  }, async (command, args) => {
    calls.push([command, args]);
    return { code: 0, stdout: "{}" };
  });
  assert.deepEqual(calls, [["herdr-app", ["do", "tab.select", '{"id":"existing-dev"}']]]);
});
