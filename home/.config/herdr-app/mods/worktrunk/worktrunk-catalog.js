// Decode Worktrunk schema 2 with local entries first, then origin-only branches.
export function decodeWorktrunkCatalog(stdout) {
  const data = JSON.parse(stdout);
  if (data?.schema !== 2 || !Array.isArray(data.items)) {
    throw new Error("Worktrunk: expected wt list JSON schema 2. Update wt on this machine.");
  }
  const rows = data.items.flatMap(item => {
    if (!item || typeof item !== "object") throw new Error("Worktrunk: invalid list item");
    if (item.remote != null && typeof item.remote !== "string") throw new Error("Worktrunk: invalid branch remote");
    if (item.remote && item.remote !== "origin") return [];
    const tree = item.worktree;
    if ((tree && (typeof tree.path !== "string" || !tree.path)) ||
        (item.branch != null && typeof item.branch !== "string") || (!tree && !item.branch)) {
      throw new Error("Worktrunk: invalid worktree path or branch");
    }
    if (tree?.prunable) return [];
    const changes = tree?.changes;
    const status = !tree ? (item.remote ? "Origin" : "Local branch") : changes?.conflicted ? "Conflicts" :
      changes && ["staged", "modified", "untracked", "renamed", "deleted"].some(key => changes[key])
        ? "Modified" : changes ? "Clean" : "Unknown";
    return [{ name: item.remote ? `origin/${item.branch}` : item.branch ?? "Detached HEAD", path: tree?.path ?? "",
      remote: item.remote ?? null,
      tracking: item.upstream?.remote === "origin" && typeof item.upstream.branch === "string" ? `origin/${item.upstream.branch}` : "",
      current: tree?.current === true, main: tree?.main === true, status,
      symbols: typeof item.display?.symbols === "string" ? item.display.symbols : "",
      headDiff: tree?.changes?.diff ?? null,
      baseBranch: typeof data.repo?.default_branch === "string" ? data.repo.default_branch : "base",
      base: item.default_branch ?? null,
      ci: typeof item.checks?.status === "string" ? item.checks.status : "",
      pr: Number.isInteger(item.pr?.number) ? item.pr.number : null,
      committedAt: typeof item.head?.committed_at === "string" ? item.head.committed_at : "",
      shortSha: typeof item.head?.short_sha === "string" ? item.head.short_sha : "",
      subject: typeof item.head?.subject === "string" ? item.head.subject : "" }];
  });
  return [...rows.filter(row => !row.remote), ...rows.filter(row => row.remote === "origin")];
}

// Explain wt's measured fields in words; omit unknown values rather than imply zero.
export function worktrunkRowDetails(row, now = Date.now()) {
  const parts = [];
  const diff = value => value && Number.isFinite(value.added) && Number.isFinite(value.deleted)
    ? `+${value.added} −${value.deleted}` : null;
  if (diff(row.headDiff)) {
    parts.push(`HEAD ${diff(row.headDiff)}`);
  }
  if (row.base && Number.isFinite(row.base.ahead) && Number.isFinite(row.base.behind)) {
    parts.push(`${row.baseBranch} ↑${row.base.ahead} ↓${row.base.behind}`);
  }
  if (diff(row.base?.diff) && (row.base.diff.added || row.base.diff.deleted)) {
    parts.push(diff(row.base.diff));
  }
  if (row.ci) parts.push(`Checks ${row.ci}`);
  if (row.pr) parts.push(`PR #${row.pr}`);
  const timestamp = Date.parse(row.committedAt);
  const days = Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 86400000)) : null;
  if (days !== null) parts.push(`${days}d`);
  return parts.join(" · ");
}

// Search both local and origin names while preserving local-first priority.
export function filterWorktrunkRows(rows, query) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(row => words.every(word =>
    `${row.name} ${row.tracking ?? ""} ${row.path} ${row.subject} ${row.status}`.toLowerCase().includes(word)));
}

// Create missing checkouts through wt's configured path policy, without hooks or clobbering.
export async function resolveWorktrunkPath(row, execute) {
  if (row.path) return row.path;
  const result = await execute(["switch", "--no-cd", "--no-hooks", "--format=json", row.name]);
  if (result.code !== 0) throw new Error(result.stderr || result.stdout || "Worktrunk: couldn't prepare worktree");
  const created = JSON.parse(result.stdout);
  if (typeof created.path !== "string" || !created.path) throw new Error("Worktrunk: switch returned no worktree path");
  return created.path;
}

// Match a branch's resolved worktree on its machine, never a branch name alone.
export function findWorktrunkSpace(row, machine, liveSpaces) {
  if (!row?.path) return null;
  const path = row.path.replace(/\/+$/, "") || "/";
  return liveSpaces.find(space => (space.machine ?? null) === (machine ?? null) &&
    typeof space.folder === "string" && (space.folder.replace(/\/+$/, "") || "/") === path) ?? null;
}

// Reuse a worktree space; explicit agent launches get a new tab there, never a duplicate space.
export async function openWorktrunkSpace(row, machine, liveSpaces, command, agent = null) {
  if (!row.path) throw new Error("Worktrunk: prepare the branch's worktree before opening a space");
  const existing = findWorktrunkSpace(row, machine, liveSpaces);
  if (existing && !agent) return command("space.select", { id: existing.id });
  if (agent && (!agent.installed || !Array.isArray(agent.run) || !agent.run.length ||
      !agent.run.every(arg => typeof arg === "string"))) {
    throw new Error("Worktrunk: selected agent is unavailable on this machine");
  }
  if (existing) {
    await command("space.select", { id: existing.id });
    return command("tab.new", { space: existing.id, folder: row.path, name: agent.name, argv: agent.run });
  }
  return command("space.new", { name: row.name, folder: row.path, ...(machine ? { machine } : {}),
    ...(agent ? { argv: agent.run, tab: agent.name } : {}) });
}
