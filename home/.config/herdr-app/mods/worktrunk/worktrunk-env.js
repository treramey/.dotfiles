// Copy only ignored local configuration, on the pinned machine, without exposing its contents.
export async function copyWorktrunkEnv(row, base, execute) {
  const result = await execute("python3", ["-c", WORKTRUNK_ENV_COPY, row.path, base.ref]);
  if (result.code !== 0) throw new Error(result.stderr || "Worktree environment copy failed");
}

const WORKTRUNK_ENV_COPY = String.raw`
import os, pathlib, subprocess, sys

def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()

target = pathlib.Path(sys.argv[1]).resolve()
branch = sys.argv[2].removeprefix('refs/heads/').removeprefix('refs/remotes/origin/')
source = None
path = None
for field in git('worktree', 'list', '--porcelain', '-z').split('\0'):
    if field.startswith('worktree '): path = field[9:]
    if field == 'branch refs/heads/' + branch: source = pathlib.Path(path)
if source is None:
    current = subprocess.run(['git', 'rev-parse', '--show-toplevel'], capture_output=True, text=True)
    if current.returncode:
        raise SystemExit('Worktree environment: base has no checkout; open a configured worktree and retry.')
    source = pathlib.Path(current.stdout.strip())
source = source.resolve()
if source == target: sys.exit(0)
names = ['.env', '.env.local', '.env.development', '.env.development.local']
paths = names + ['film-planner-ui/' + name for name in names]
paths += ['filmPlanner/FilmPlanner.API/appsettings.local.json']
for relative in paths:
    src, dst = source / relative, target / relative
    if not src.exists() or dst.exists() or dst.is_symlink(): continue
    if src.is_symlink() or not src.is_file() or not src.resolve().is_relative_to(source):
        raise SystemExit('Worktree environment: refusing unsafe source ' + relative)
    if not dst.parent.resolve().is_relative_to(target):
        raise SystemExit('Worktree environment: refusing unsafe destination ' + relative)
    # Never copy tracked settings or create a secret Git would offer to stage.
    if git('-C', str(source), 'ls-files', '--', relative): continue
    if git('-C', str(target), 'ls-files', '--', relative): continue
    ignored = subprocess.run(['git', '-C', str(target), 'check-ignore', '-q', '--', relative])
    if ignored.returncode:
        raise SystemExit('Worktree environment: destination is not ignored: ' + relative)
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        continue
    try:
        with os.fdopen(fd, 'wb') as out, src.open('rb') as inp:
            out.write(inp.read())
    except BaseException:
        dst.unlink()
        raise
`;
