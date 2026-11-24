// Read cached local and origin branches on the pinned repository; never fetch implicitly.
export async function loadWorktrunkBases(execute) {
  const result = await execute("git", ["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"]);
  if (result.code !== 0) throw new Error(result.stderr || "Create Worktree: couldn't list base branches");
  return result.stdout.split("\n").filter(Boolean).flatMap(ref => {
    if (ref === "refs/remotes/origin/HEAD") return [];
    if (ref.startsWith("refs/heads/")) return [{ ref, name: ref.slice(11), remote: false }];
    if (ref.startsWith("refs/remotes/origin/")) return [{ ref, name: ref.slice(13), remote: true }];
    throw new Error("Create Worktree: unexpected base branch ref");
  }).sort((a, b) => Number(b.remote) - Number(a.remote) || a.name.localeCompare(b.name));
}

// Identify the shared project root rather than the currently focused worktree or subdirectory.
export async function loadWorktrunkProject(execute) {
  const result = await execute("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (result.code !== 0) throw new Error(result.stderr || "Create Worktree: couldn't identify the project");
  const common = result.stdout.trim();
  if (!common.startsWith("/")) throw new Error("Create Worktree: invalid project path");
  const path = common.replace(/\/(\.bare|\.git)\/?$/, "");
  return { path, name: path.split("/").filter(Boolean).pop() ?? path };
}

// Open an origin branch without resetting an existing local branch or clobbering its checkout.
export async function prepareRemoteWorktrunk(remote, execute) {
  if (!remote?.remote || !remote.ref.startsWith("refs/remotes/origin/")) {
    throw new Error("Create Worktree: choose an origin branch.");
  }
  const name = remote.ref.slice("refs/remotes/origin/".length);
  const result = await execute("wt", ["switch", "--no-cd", "--no-hooks", "--format=json", `origin/${name}`]);
  if (result.code !== 0) throw new Error(result.stderr || result.stdout || "Create Worktree: couldn't prepare the remote branch");
  const created = JSON.parse(result.stdout);
  if (created.branch !== name || typeof created.path !== "string" || !created.path.startsWith("/")) {
    throw new Error("Create Worktree: unexpected remote checkout result. Check the repository before retrying.");
  }
  return { name, path: created.path };
}

// Only create a new branch, never reuse or overwrite one; execute must target the pinned repo/machine.
export async function createWorktrunkBranch(name, base, execute) {
  if (!name || name !== name.trim() || name.startsWith("-") || ["@", "^"].includes(name)) {
    throw new Error("Create Worktree: enter a new Git branch name, such as feature/my-feature.");
  }
  if (!base || !/^refs\/(heads\/|remotes\/origin\/).+/.test(base.ref)) {
    throw new Error("Create Worktree: choose a base branch.");
  }
  const valid = await execute("git", ["check-ref-format", "--branch", name]);
  if (valid.code !== 0 || valid.stdout.trim() !== name) throw new Error("Create Worktree: invalid Git branch name.");
  const exists = await execute("git", ["show-ref", "--verify", "--quiet", `refs/heads/${name}`]);
  if (exists.code === 0) throw new Error("Create Worktree: that branch already exists. Open it from the branch list.");
  if (exists.code !== 1) throw new Error(exists.stderr || "Create Worktree: couldn't check existing branches");
  const result = await execute("wt", ["switch", "--create", "--base", base.ref, "--no-cd", "--no-hooks", "--format=json", name]);
  if (result.code !== 0) throw new Error(result.stderr || result.stdout || "Create Worktree: creation failed. Check the repository before retrying.");
  const created = JSON.parse(result.stdout);
  if (created.created_branch !== true || created.branch !== name || typeof created.path !== "string" || !created.path.startsWith("/")) {
    throw new Error("Create Worktree: unexpected creation result. Check the repository before retrying.");
  }
  return { name, path: created.path };
}

