// Clone project arguments are passed literally to a terminal, never interpolated into shell code.
export function worktrunkCloneCommand({ url, directory, name }, machine) {
  url = url.trim();
  name = name.trim();
  if (!url || /[\x00-\x20]/.test(url) || url.startsWith("-") ||
      !(/^(https?:\/\/|ssh:\/\/|git:\/\/)/.test(url) || /^[\w.-]+@[\w.-]+:.+/.test(url))) {
    throw new Error("Clone Project: enter an HTTPS, SSH, or Git repository URL.");
  }
  const category = /^~\/(code|Code)\//.test(directory) ? directory.slice(7) : "";
  if (!category || category === "." || category === ".." || /[/\\\x00-\x1f]/.test(category)) {
    throw new Error("Clone Project: select a parent directory directly under ~/code or ~/Code.");
  }
  if (!name || name === "." || name === ".." || name.startsWith("-") || /[/\\\x00-\x1f]/.test(name)) {
    throw new Error("Clone Project: repository name must be one folder name.");
  }
  return { name, tab: "Clone Project", ...(machine ? { machine } : {}),
    argv: ["sh", "-c", WORKTRUNK_CLONE_TERMINAL, "worktrunk-clone", url, directory, name, WORKTRUNK_CLONE_SCRIPT] };
}

// The clone script only claims a new root. Failures retain that root for inspection, never delete it.
export const WORKTRUNK_CLONE_SCRIPT = `set -eu
url=$1
parent=$2
name=$3
case "$parent" in '~') parent=$HOME ;; '~/'*) parent=$HOME/\${parent#??} ;; esac
cd -- "$parent"
root=$PWD/$name
mkdir -- "$root" || { printf '\nClone Project: destination already exists or cannot be created: %s\n' "$root" >&2; exit 1; }
trap 'printf "\nClone Project: setup incomplete. Files retained at %s\n" "$root" >&2' EXIT
git -c core.hooksPath=/dev/null clone --bare -- "$url" "$root/.bare"
cd -- "$root"
printf '%s\n' 'gitdir: ./.bare' > .git
git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'
git config core.logAllRefUpdates true
git config worktree.useRelativePaths true
git -c core.hooksPath=/dev/null fetch --prune origin
branch=$(git symbolic-ref --short HEAD)
git show-ref --verify --quiet "refs/remotes/origin/$branch" || { printf '\nClone Project: remote default branch is missing or empty. Bare repository retained.\n' >&2; exit 1; }
git symbolic-ref refs/remotes/origin/HEAD "refs/remotes/origin/$branch"
git -c core.hooksPath=/dev/null worktree add -- "$branch" "$branch"
git -C "$branch" branch --set-upstream-to="origin/$branch" "$branch"
trap - EXIT
printf '\nClone Project: ready at %s/%s\n' "$root" "$branch"
`;

// A visible terminal owns long-running Git and authentication, avoiding the mod exec timeout.
const WORKTRUNK_CLONE_TERMINAL = `
if sh -c "$4" worktrunk-setup "$1" "$2" "$3"; then
  parent=$2
  case "$parent" in '~') parent=$HOME ;; '~/'*) parent=$HOME/\${parent#??} ;; esac
  root=$parent/$3
  branch=$(git -C "$root" symbolic-ref --short HEAD)
  cd -- "$root/$branch" || exit 1
else
  printf '\nClone failed. Review the error above before retrying.\n'
fi
exec "\${SHELL:-/bin/sh}" -l
`;
