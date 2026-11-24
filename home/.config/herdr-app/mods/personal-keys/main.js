import { View, div } from "gpui-kit";
import { agents, exec, focused, hc, nextCommand, notify, openOverlay, panes, run, spaces, terminals } from "herdr";
import { openSingleInterface } from "./interface-overlays.js";
import { startFilmPlannerDev } from "./filmplanner-dev.js";

// The personal layout keeps this command receiver loaded without drawing a panel.
export default class PersonalKeys extends View {
  init(_props, cx) {
    this.currentSpace = focused()?.space;
    this.previousSpace = null;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        try {
          await this.handleCommand(command);
        } catch (error) {
          notify({ title: "Personal keybinding failed", body: String(error), level: "error" });
        }
        cx.notify();
      }
    });
  }

  shellArgs() {
    // Remote spaces must use that machine's default, not a local Fish assumption.
    return spaces().find((space) => space.active)?.machine ? {} : { argv: ["fish", "--login"] };
  }

  async showLazygitInWorkspace() {
    const focus = focused();
    const pane = panes().find((pane) => pane.pane === focus?.pane);
    if (!pane?.terminal) throw new Error("Lazygit workspace: focus a terminal pane first");
    this.lazygitSessions ??= {};
    const existing = terminals().find(terminal => terminal.state === "live" &&
      terminal.labels?.["personal.lazygit.pane"] === pane.pane);
    if (existing) {
      run("terminal.show", { pane: pane.pane, terminal: existing.address });
      return;
    }
    const space = spaces().find((space) => space.id === focus?.space);
    const args = ["run", "--bg", "--json", "--no-parent", "--rm", "--label", `personal.lazygit.pane=${pane.pane}`];
    if (space?.machine) args.push("--on", space.machine);
    const cwd = focus?.cwd || space?.folder;
    if (cwd) args.push("--cwd", cwd);
    args.push("--", "lazygit");
    const result = await hc(args);
    if (result.code !== 0) throw new Error(result.stderr || "Lazygit overlay: launch failed");
    const { address } = JSON.parse(result.stdout);
    if (typeof address !== "string" || !address) throw new Error("Lazygit overlay: missing terminal address");
    try {
      // The core reply can precede the app's terminal subscription update.
      // render waits for that update before borrowing the pane's display.
      const needsZoom = !pane.zoomed && panes().filter((item) => item.tab === pane.tab).length > 1;
      if (needsZoom) run("pane.zoom", { pane: pane.pane });
      this.lazygitSessions[pane.pane] = { address, needsZoom, pending: true, seenLive: false };
    } catch (error) {
      run("terminal.kill", { terminal: address });
      throw error;
    }
  }

  async handleCommand(command) {
    switch (command) {
      case "filmplanner_dev": {
        const focus = focused();
        return startFilmPlannerDev(focus, spaces().find(space => space.id === focus?.space), exec);
      }
      case "open_worktrunk":
        return openSingleInterface("worktrunk", exec);
      case "open_sesh":
        return openSingleInterface("sesh", exec);
      case "open_picker":
        return openSingleInterface("picker", exec);
      case "new_space":
        return openSingleInterface("prompt", exec, () => openOverlay({
          mod: "prompt", kind: "dialog", width: 420,
          props: { title: "New space", command: { name: "space.new", args: { argv: ["fish", "--login"] } } },
        }));
      case "new_tab":
        run("tab.new", this.shellArgs());
        return;
      case "split_right":
        run("pane.split", { direction: "right", ...this.shellArgs() });
        return;
      case "split_down":
        run("pane.split", { direction: "down", ...this.shellArgs() });
        return;
      case "cycle_next":
      case "cycle_prev": {
        const focus = focused();
        if (!focus?.pane) return;
        const list = panes().filter((pane) => pane.tab === focus.tab);
        const index = list.findIndex((pane) => pane.pane === focus.pane);
        if (index < 0) return;
        const step = command === "cycle_next" ? 1 : -1;
        run("pane.focus", { pane: list[(index + step + list.length) % list.length].pane });
        return;
      }
      case "lazygit":
        return this.showLazygitInWorkspace();
      case "last_space":
        if (spaces().some((space) => space.id === this.previousSpace)) {
          run("space.select", { id: this.previousSpace });
        }
        return;
      default: {
        const match = /^agent_([1-9])$/.exec(command);
        if (!match) throw new Error(`Unknown personal keybinding: ${command}`);
        const agent = agents()[Number(match[1]) - 1];
        if (agent) run("agent.focus", { terminal: agent.address });
      }
    }
  }

  render() {
    for (const [paneId, session] of Object.entries(this.lazygitSessions ?? {})) {
      const live = terminals().some((terminal) => terminal.address === session.address && terminal.state === "live");
      if (live) {
        session.seenLive = true;
        if (session.pending) {
          session.pending = false;
          run("terminal.show", { pane: paneId, terminal: session.address });
        }
      }
      else if (session.seenLive) {
        const pane = panes().find((pane) => pane.pane === paneId);
        delete this.lazygitSessions[paneId];
        if (session.needsZoom && pane?.zoomed) run("pane.zoom", { pane: pane.pane });
      }
    }
    const space = focused()?.space;
    if (space && space !== this.currentSpace) {
      this.previousSpace = this.currentSpace;
      this.currentSpace = space;
    }
    return div().w(0).h(0);
  }
}
