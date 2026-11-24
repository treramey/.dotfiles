# Worktrunk picker

`Ctrl+Space`, then `w`, opens the Worktrunk picker in `personal` and
`github-workspace`. `Ctrl+W` also opens it in `personal`. It runs
`wt --config-set list.json-schema=2 list --branches --remotes --format=json` in the focused terminal's
directory, on that space's machine. It requires Worktrunk with JSON schema 2
support and Git on that machine. No helper binary is needed.

Reopening within 15 seconds shows a cached preview immediately while fresh data
loads. **Updating...** marks the preview. Search works during the update, but
branch actions wait for fresh data. Errors discard the preview instead of
leaving stale results active. At most six previews are stored in Herdr's local
shared state, isolated by machine and working directory. Creation invalidates
the affected preview. First opens still wait for Worktrunk's full status scan.

Search branch names, paths, commit subjects, or status. Up and Down select,
Enter switches to a space already open for that worktree on the same machine.
Otherwise, it creates a new space with a shell. Ctrl+Enter also reuses an existing
space and starts the selected agent in a new tab there, or starts it in a new
space if none exists. Escape dismisses. Rows show the branch, path, current-worktree
marker, status, and available diff, checks, PR, and commit-age details.

The footer shows **Switch to Space** when a matching space exists, otherwise
**Open in New Space**. **Actions**,
or Ctrl+K, opens a menu with shell, selected-agent, Create Worktree, and Clone Project actions.
Use Up and Down, then Enter to run an action. Escape closes only the menu.
The existing Ctrl+Enter and Ctrl+N shortcuts still work.

**Actions > Refresh**, or **Ctrl+R**, clears all saved picker
previews and reloads the pinned repository from Worktrunk, keeping your search.
It is available after loading finishes, including after a failed load. It does
not fetch Git remotes or change branches. Ctrl+R also works inside Actions.

Local worktrees and local branches always appear first, followed by origin-only
branches labeled `origin/<branch>`. Search covers both groups. Worktrunk represents
branches already available locally as local entries rather than duplicate origin
rows. Their origin tracking names are searchable too. Other remotes are excluded.
Listing uses existing remote refs and does not fetch from origin.

Choose an agent from the header dropdown, or press Ctrl+P and use Up, Down,
and Enter. Pi is the initial default. Your selection is remembered per machine.
Only agents installed on that machine are offered, using Herdr's configured
agent commands. If Pi or your saved agent is unavailable, choose another agent
explicitly. Shell launches remain available if agent discovery fails.

Existing spaces match by their folder path and machine, not branch name alone.
Plain Enter only switches spaces. The explicit agent action stays available
and creates a new agent tab in that space. The picker does not send input to
the active terminal or change its directory. For a branch without a checkout,
it runs `wt switch --no-cd --no-hooks --format=json <branch>` first, using
Worktrunk's configured worktree path. Origin branches become local tracking
branches. Hooks are skipped. Existing worktrees are never switched to another
branch, clobbered, deleted, or merged. Prunable checkouts are excluded.
If space creation fails after checkout creation, the checkout remains for retry.
No repository, missing tools, and connection errors
are shown in the picker, without falling back to another machine.

The repository and machine are pinned when opened. Reopen after changing
repositories. Ctrl+W replaces shell word deletion
in the personal layout, as the old Worktrunk shortcut did.

## Create a worktree branch

In a repository, press **Ctrl+B** or choose **Actions > Create Worktree**. The
shortcut works from the picker and its Actions menu. **Project** shows the current
project name and root path as read-only text.

**Remote Branch** defaults to **Create New Worktree**, with **Worktree Name**
visible and focused. It also lists origin branches. Selecting
an origin branch prepares that branch's checkout, reusing it if it already exists.
Existing local commits and files are not reset. Choose **Create New Worktree**
to reveal **Worktree Name** and create a new branch instead.

**Base Branch** selects only the starting point for a new branch. Choose
`origin/Development` to branch from Development without tracking it. New branches
have no upstream until published, for example with `git push -u origin HEAD`.
The repository default is initially selected, preferring its origin ref.
Opening an existing remote branch preserves its own tracking instead.

Ctrl+P opens Remote Branch. Ctrl+Shift+P opens Base Branch. Both dropdowns
are searchable. Up and Down select, Enter applies, and Escape closes only the dropdown.

Ctrl+Enter prepares the worktree on the pinned machine, then opens or selects
its shell space. New-branch mode uses `wt switch --create --base <ref> --no-cd
--no-hooks --format=json <name>`. Remote-branch mode uses `wt switch --no-cd
--no-hooks --format=json origin/<branch>`. Worktrunk chooses the path using its existing
configuration. It will not overwrite a branch or clobber an occupied directory.
Worktrunk hooks are skipped. Local and origin branches come from cached Git refs,
without fetching. The base selection never sets a push upstream. Nothing is pushed.

If space creation fails after checkout creation, the worktree stays
in place. **Open Worktree** retries the remaining setup without recreating it.
The branch name and base stay fixed for that retry. Back returns to the refreshed
branch list. Failures during checkout creation are shown for inspection, without
deleting any files or branches.

New-branch creation also copies missing local configuration from the selected
base branch's checkout, falling back to the focused checkout if the base has no
checkout. This runs on the selected machine and requires Python 3. It copies
`.env`, `.env.local`, `.env.development`, and `.env.development.local` at the root
and under `film-planner-ui`, plus `filmPlanner/FilmPlanner.API/appsettings.local.json`.
Tracked files are skipped, destinations must be Git-ignored, and existing files
are never overwritten. Copies have owner-only permissions. File contents are
never printed. A copy failure keeps the worktree so setup can be retried.

## Clone a project

Choose **Actions > Clone Project**, or press Ctrl+N in the picker. This works even when
the current directory is not a Git repository. Enter an HTTPS, SSH, or Git URL,
choose a directory, and enter a repository folder name. The URL suggests
the name, which you can edit.

The directory dropdown lists the immediate folders under `~/code/` and `~/Code/`
on the selected space's machine, such as `~/code/work` and `~/Code/personal`.
Either root spelling works. If both are distinct directories, both appear with
their actual casing. If they point to the same directory, it appears once.
It defaults to `work` when available. Ctrl+P opens the dropdown, Up and Down
select, Enter applies, and Escape dismisses it. Reopening the form reloads
the folders. There is no free-text path or local folder browser.
If neither root exists, the folder list is empty, or the machine is unreachable,
cloning is unavailable. Remote failures never use local folders.

Ctrl+Enter starts cloning in a new terminal space on the pinned machine.
Authentication prompts and progress appear there, without the picker's short
command timeout. Git must be installed on that machine. On success, the terminal
opens a shell in the remote's default-branch checkout:

```text
<directory>/<name>/
  .git              # gitdir: ./.bare
  .bare/
  <default-branch>/
```

Setup configures origin tracking refs, reflogs, and relative worktree paths.
Git hooks are disabled during setup. Existing destinations are refused, even
empty directories. Failed clones leave their new directory in place for
inspection. Resolve the error in the terminal and use a new destination when
retrying. Empty repositories or missing default branches retain the bare clone
but cannot create the initial checkout. Nothing is deleted automatically.

Escape or the back arrow returns from the form without starting a clone.

Owned source: `~/.dotfiles/home/.config/herdr-app/mods/worktrunk/`.
The app's `mods/worktrunk` symlink points here. Files reload without restarting.
To restore the old shortcut, set `layout:personal`'s `ctrl-w` to `terminal`
for shell word deletion, or restore the former `personal-keys.worktree` handler
and binding for terminal-based `wt switch`.

Checks:

```sh
node --test ~/.config/herdr-app/mods/worktrunk/*.test.mjs
herdr-app check ~/.config/herdr-app/mods/worktrunk
```
