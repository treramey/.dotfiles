import { View, div } from "gpui-kit";
import { agents, exec, focused, nextCommand, notify, openOverlay, panes, run, spaces } from "herdr";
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
    const space = focused()?.space;
    if (space && space !== this.currentSpace) {
      this.previousSpace = this.currentSpace;
      this.currentSpace = space;
    }
    return div().w(0).h(0);
  }
}
