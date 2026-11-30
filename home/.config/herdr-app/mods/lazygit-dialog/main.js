import { View, div } from "gpui-kit";
import { checking, closeOverlay, exec, focused, nextCommand, notify, openOverlay, props, spaces, terminals } from "herdr";

const LABELS = { "dotfiles.lazygit": "dialog" };
const READ_THEME = 'cat "${XDG_STATE_HOME:-$HOME/.local/state}/omarchy/current/theme/herdr-app.json"';
const CONNECT = `printf '%s\n' "$1" | hc connect`;
const DISCOVER = `
if [ "$(git --no-optional-locks rev-parse --is-inside-work-tree 2>/dev/null)" != true ]; then
  printf '%s\n' 'The focused folder is not inside a Git worktree.' >&2
  exit 1
fi
path=$(command -v lazygit) && [ -x "$path" ] || {
  printf '%s\n' 'Install lazygit or add it to PATH on this machine.' >&2
  exit 1
}
printf '%s\n%s' "$path" "$PATH"`;

const LAUNCH = `
# Core's first paint omits palette changes. Wait for the overlay's viewer to
# resize the 1x1 startup PTY before writing colors or starting the TUI.
PATH="$1"
tries=0
while :; do
  size=$(stty size) || exit 1
  [ "$size" = '1 1' ] || break
  tries=$((tries + 1))
  if [ "$tries" -ge 200 ]; then
    printf '%s\\n' 'Herdr did not attach the lazygit terminal.' >&2
    exit 1
  fi
  sleep 0.05
done
printf '%s' "$3"
"$2"
status=$?
if [ "$status" -ne 0 ]; then
  printf '\nLazygit exited with status %s. Press Enter to close.\n' "$status"
  read -r _
fi`;

// Only used if a copy closes while hc run is in flight. A known name lets us
// clean up even if that copy no longer exists by the time the address arrives.
const ABANDON = `
for delay in 0 1 2 4 8; do
  sleep "$delay"
  hc kill "$1" >/dev/null 2>&1 && exit 0
done`;

// Layouts swap the receiver, but the same native dialog can stay open.
let starting = null;
let shown = null;

const isRgb = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

async function popupTheme() {
  // The theme hook's Herdr copy can lag or be absent. Read Omarchy's current
  // generated theme locally on each open, including for remote terminals.
  const result = await exec("/bin/sh", ["-c", READ_THEME], { timeout: 3000 });
  if (result.code !== 0) throw new Error(result.stderr.trim() || "Could not read the active Omarchy theme.");
  const { background, foreground, cursor, ansi } = JSON.parse(result.stdout);
  if (![background, foreground, cursor].every(isRgb) || !Array.isArray(ansi) || ansi.length !== 16 || !ansi.every(isRgb)) {
    throw new Error("The active Omarchy theme has an invalid terminal palette.");
  }
  const osc = (value) => `\x1b]${value}\x1b\\`;
  const palette = ansi.map((color, index) => osc(`4;${index};${color}`)).join("") +
    osc(`10;${foreground}`) + osc(`11;${background}`) + osc(`12;${cursor}`);
  return { palette, chrome: { background, foreground } };
}

function target() {
  const focus = focused();
  const space = spaces().find((space) => focus ? space.id === focus.space : space.active);
  const address = focus?.shown ?? focus?.terminal;
  const record = address && terminals().find((terminal) => terminal.address === address);
  const on = address ? (/^([^/]+)\//.exec(address)?.[1] ?? null) : space?.machine ?? null;
  const cwd = (!focus?.shown && focus?.cwd) || record?.foreground?.cwd || record?.cwd ||
    (on === space?.machine && space.folder);
  if (!cwd) throw new Error("Focus a terminal in the Git worktree first.");
  return { cwd, on };
}

function abandon(address) {
  // exec starts the cleanup independently of the disappearing view's tasks.
  return exec("/bin/sh", ["-c", ABANDON, "lazygit-cleanup", address], { timeout: 20000 });
}

async function endTerminal(address) {
  try {
    const result = await exec("hc", ["kill", "--json", address], { timeout: 10000 });
    if (result.code === 0) return;
    const output = result.stderr.trim() || result.stdout.trim();
    let error;
    try { error = JSON.parse(output)?.error; } catch { /* Keep the original output. */ }
    if (error?.kind === "not_found") return;
    throw new Error(error?.message || output || `hc kill exited ${result.code}.`);
  } catch (error) {
    notify({ title: "Could not stop lazygit", body: String(error?.message ?? error), level: "warning" });
  }
}

export default class LazygitDialog extends View {
  init(_props, cx) {
    const p = props();
    this.address = p?.terminal;
    this.overlay = p?.overlay;
    this.chrome = p?.chrome;
    if (this.address) {
      shown = this.address;
      return;
    }
    if (checking()) return;
    cx.spawn(async () => {
      for (;;) {
        if (await nextCommand() === "open") await this.open();
      }
    });
  }

  async open() {
    if (starting || shown) return;
    const attempt = {};
    starting = this.attempt = attempt;
    try {
      const { cwd, on } = target();
      const found = await exec("/bin/sh", ["-c", DISCOVER], { cwd, on, timeout: 5000 });
      if (this.attempt !== attempt) return;
      if (found.code !== 0) throw new Error(found.stderr.trim() || "Could not check the Git worktree.");
      const newline = found.stdout.indexOf("\n");
      if (newline <= 0) throw new Error("Could not resolve lazygit on PATH.");
      const path = found.stdout.slice(0, newline);
      const loginPath = found.stdout.slice(newline + 1);
      const { palette, chrome } = await popupTheme();
      if (this.attempt !== attempt) return;
      const name = `lg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      // The CLI does not expose terminal.run's initial size.
      const request = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "terminal.run", params: {
        argv: ["/bin/sh", "-c", LAUNCH, "lazygit", loginPath, path, palette],
        size: { cols: 1, rows: 1 }, cwd, on, name, labels: LABELS, no_parent: true, rm: true,
      } });
      attempt.target = on ? `${on}/${name}` : name;
      const result = await exec("/bin/sh", ["-c", CONNECT, "lazygit-start", request], { timeout: 8000 });
      if (this.attempt !== attempt) return;
      if (result.code !== 0) throw new Error(result.stderr.trim() || result.stdout.trim() || `hc connect exited ${result.code}.`);
      const response = JSON.parse(result.stdout);
      if (response.error) throw new Error(response.error.message);
      const address = response.result?.address;
      if (typeof address !== "string" || !address) throw new Error("Core returned no terminal address.");
      attempt.address = address;
      openOverlay({ kind: "dialog", modal: true, width: 0.92, height: 0.88, layout: {
        type: "column", resizable: false, children: [
          { type: "block", size: { px: 28 }, content: { mod: "lazygit-dialog", props: { terminal: address, chrome } } },
          { type: "block", content: { terminal: address } },
        ],
      } });
      shown = address;
    } catch (error) {
      if (this.attempt !== attempt) return;
      if (attempt.address) await endTerminal(attempt.address);
      else if (attempt.target) abandon(attempt.target).catch(console.log);
      notify({ title: "Lazygit didn't open", body: String(error?.message ?? error), level: "error" });
    } finally {
      if (this.attempt === attempt) this.attempt = null;
      if (starting === attempt) starting = null;
    }
  }

  async close() {
    if (this.address) {
      if (shown === this.address) shown = null;
      // q exits lazygit and Herdr closes the native overlay. If the app closes
      // the overlay first, the header ends the otherwise detached terminal.
      await endTerminal(this.address);
      return;
    }
    const attempt = this.attempt;
    this.attempt = null;
    if (attempt && starting === attempt) starting = null;
    if (attempt?.target) await abandon(attempt.target);
  }

  render() {
    if (!this.address) return div().w(0).h(0);
    const t = this.chrome;
    return div().size_full().flex().items_center().justify_between().px(10)
      .bg(t.background).text_color(t.foreground).text_size(12).child("Lazygit")
      .child(div().id("close-lazygit").px(6).cursor_pointer().text_color(t.foreground)
        .hover((s) => s.bg(t.foreground).text_color(t.background)).on_click(() => closeOverlay(this.overlay)).child("Close"));
  }
}
