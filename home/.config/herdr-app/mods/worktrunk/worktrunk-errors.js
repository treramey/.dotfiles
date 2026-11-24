// Keep CLI diagnostics available without making them the picker's primary message.
export function describeWorktrunkError(error, machine, operation = "load") {
  const details = String(error).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").trim();
  const target = machine ?? "This computer";
  if (operation === "open") return { title: "Couldn't open worktree", message: `Check the connection to ${target}, then try opening it again.`, details };
  if (/not a git repository|focus a terminal inside a Git repository/i.test(details)) {
    return { title: "Not in a Git repository", message: "Open a repository in your terminal, then press Ctrl+W again.", details };
  }
  if (/cannot start wt|wt.*(?:not found|no such file)|(?:command not found).*wt/i.test(details)) {
    return { title: "Worktrunk isn't available", message: `Install wt on ${target} and make sure it's on PATH.`, details };
  }
  if (/offline|unreachable|not connected|connection|timed? ?out/i.test(details)) {
    return { title: "Couldn't reach this machine", message: `Reconnect ${target}, then try again.`, details };
  }
  if (/schema|invalid (?:list item|worktree)|JSON/i.test(details)) {
    return { title: "Couldn't read worktrees", message: `Check that wt on ${target} supports JSON schema 2.`, details };
  }
  return { title: "Couldn't load worktrees", message: "Try again. If this continues, check the error details below.", details };
}
