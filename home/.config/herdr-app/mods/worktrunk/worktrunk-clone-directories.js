// Accept both code root spellings on the target machine, preserving real path casing.
export async function loadWorktrunkCloneDirectories(machine, execute) {
  const result = await execute("sh", ["-c", `
found=false
for root in code Code; do
  [ -d "$HOME/$root" ] || continue
  if [ "$root" = Code ] && [ "$HOME/code" -ef "$HOME/Code" ]; then continue; fi
  found=true
  cd "$HOME/$root" || exit 1
  for directory in ./* ./.[!.]* ./..?*; do
    [ -d "$directory" ] || continue
    printf '%s/%s\\0' "$root" "\${directory#./}"
  done
done
$found || { printf 'Neither ~/code nor ~/Code exists.\\n' >&2; exit 1; }
`], { on: machine });
  if (result.code !== 0) throw new Error(`Clone Project: couldn't read ~/code or ~/Code on ${machine ?? "This computer"}. ${result.stderr.trim()}`);
  const names = result.stdout.split("\0").filter(Boolean);
  if (names.some(name => !/^(code|Code)\/[^/\\\x00-\x1f]+$/.test(name) || [".", ".."].includes(name.slice(5)))) {
    throw new Error("Clone Project: code root contains a directory name that cannot be displayed safely.");
  }
  return [...new Set(names)].sort((a, b) => a.localeCompare(b)).map(name => `~/${name}`);
}
