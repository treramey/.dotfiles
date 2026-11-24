// Start both dev servers on the focused worktree's machine and leave their tab visible.
export async function startFilmPlannerDev(focus, space, execute) {
  if (!focus || !space) throw new Error("Film Planner: focus a project terminal first");
  const existing = space.tabs?.find(tab => tab.name === "filmplanner-dev");
  if (existing) {
    const result = await execute("herdr-app", ["do", "tab.select", JSON.stringify({ id: existing.id })]);
    if (result.code !== 0) throw new Error(result.stderr || result.stdout);
    const response = JSON.parse(result.stdout);
    if (response.error) throw new Error(response.error);
    return;
  }
  const options = { cwd: focus.cwd || space.folder, on: space.machine };
  const rootResult = await execute("git", ["rev-parse", "--show-toplevel"], options);
  if (rootResult.code !== 0) throw new Error(rootResult.stderr || "Film Planner: not a Git worktree");
  const root = rootResult.stdout.trim();
  const api = `${root}/filmPlanner`;
  const ui = `${root}/film-planner-ui`;
  for (const path of [`${api}/FilmPlanner.API/FilmPlanner.API.csproj`, `${ui}/package.json`]) {
    const result = await execute("test", ["-f", path], options);
    if (result.code !== 0) throw new Error(`Film Planner: missing ${path}`);
  }
  const app = async (command, args) => {
    const result = await execute("herdr-app", ["do", command, JSON.stringify(args)]);
    if (result.code !== 0) throw new Error(result.stderr || result.stdout);
    const response = JSON.parse(result.stdout);
    if (response.error) throw new Error(response.error);
    return response;
  };
  const tab = await app("tab.new", {
    space: space.id, name: "filmplanner-dev", folder: api,
  });
  try {
    // tab.new wraps argv in a persistent interactive shell; replace that shell instead.
    const started = await execute("hc", ["send", tab.terminal,
      "exec dotnet watch --project FilmPlanner.API --launch-profile https"]);
    if (started.code !== 0) throw new Error(started.stderr || started.stdout);
    const listing = await execute("herdr-app", ["ls"]);
    if (listing.code !== 0) throw new Error(listing.stderr || "Film Planner: couldn't find the new pane");
    const created = JSON.parse(listing.stdout).spaces.flatMap(item => item.tabs).find(item => item.id === tab.tab);
    const pane = created?.terminals.find(item => item.terminal === tab.terminal)?.pane;
    if (!pane) throw new Error("Film Planner: API tab created, but its pane was not found");
    await app("pane.split", {
      pane, direction: "right",
      argv: ["sh", "-c", 'cd "$1" && exec pnpm dev', "filmplanner-ui", ui],
    });
  } catch (error) {
    throw new Error(`Film Planner: dev tab kept for inspection. ${error.message ?? error}`);
  }
}
