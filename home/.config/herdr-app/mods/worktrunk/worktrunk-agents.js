import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";
import { knownAgents, shared, setShared } from "herdr";

// Agent discovery and selection belong to the target machine, never the local PATH.
export class WorktrunkAgents {
  constructor(machine, cx, restoreFocus) {
    this.preference = `worktrunk.agent.${machine ?? "local"}`;
    this.key = shared(this.preference) ?? "pi";
    this.choices = [];
    this.state = "loading";
    this.open = false;
    this.at = 0;
    this.handle = cx.focus_handle();
    this.restoreFocus = restoreFocus;
    cx.bind_keys([
      { keystroke: "escape", action: "worktrunk_agent_dismiss", context: "WorktrunkAgents" },
      { keystroke: "enter", action: "worktrunk_agent_choose", context: "WorktrunkAgents" },
    ]);
    cx.spawn(async cx => {
      try {
        this.choices = (await knownAgents({ on: machine })).filter(agent => agent.installed);
        this.state = "ready";
      } catch (error) {
        this.state = "failed";
        console.log(`Worktrunk agent discovery failed: ${String(error)}`);
      }
      cx.notify();
    });
  }

  selected() { return this.choices.find(agent => agent.key === this.key); }

  toggle(cx) {
    if (this.open) return this.dismiss(cx);
    this.open = true;
    this.at = Math.max(0, this.choices.findIndex(agent => agent.key === this.key));
    this.handle.focus();
    cx.notify();
  }

  dismiss(cx) {
    // Do not let the menu's Enter also submit the parent search input.
    cx.spawn(async cx => {
      await cx.sleep(0);
      this.open = false;
      this.restoreFocus();
      cx.notify();
    });
  }

  choose(agent, cx) {
    if (!agent) return;
    this.key = agent.key;
    setShared(this.preference, agent.key);
    this.dismiss(cx);
  }

  logo(agent, t) {
    if (!agent?.icon) return div().w(16).h(16);
    return agent.tint ? svg(agent.icon).size(16).text_color(t.foreground) : image(agent.icon).size(16);
  }

  render(t) {
    const start = Math.max(0, this.at - 6);
    const label = this.selected()?.name ?? (this.state === "loading" ? "Checking agents" : "Choose agent");
    const trigger = h_flex().id("worktrunk-agent-trigger").px(8).py(5).gap(8).items_center()
      .rounded(5).cursor_pointer().hover(el => el.bg(t.hover))
      .on_click((_e, cx) => this.toggle(cx))
      .when(!!this.selected(), el => el.child(this.logo(this.selected(), t)))
      .child(div().max_w(140).truncate().text_size(12).text_color(t.muted).child(`${label} ▾`))
      .child(h_flex().gap(4).items_center().children(["Ctrl", "P"].map(key =>
        h_flex().h(22).min_w(22).px(5).items_center().justify_center()
          .rounded(5).border_1().border_color(t.selected).bg(t.hover)
          .text_size(11).font_semibold().text_color(t.muted).child(key))));
    return Popup.new("worktrunk-agent-popup", trigger).anchor("top_right")
      .when(this.open, el => el.content(v_flex().id("worktrunk-agents").w(230).max_h(300).p(6).gap(2)
        .track_focus(this.handle).key_context("WorktrunkAgents")
        .bg(t.popover).rounded(7).border_1().border_color(t.border)
        .on_action("worktrunk_agent_dismiss", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx); })
        .on_action("worktrunk_agent_choose", (_e, cx) => { cx.stop_propagation(); this.choose(this.choices[this.at], cx); })
        .on_mouse_down_out((_e, cx) => this.dismiss(cx))
        .on_key_down((event, cx) => {
          if (!["up", "down"].includes(event.key)) return;
          if (this.choices.length) this.at = (this.at + (event.key === "down" ? 1 : this.choices.length - 1)) % this.choices.length;
          cx.stop_propagation();
          cx.notify();
        })
        .child(div().px(8).py(5).text_size(11).text_color(t.muted).child("Open worktree with"))
        .child(v_flex().min_h(0).children(this.choices.slice(start, start + 7).map((agent, index) =>
          h_flex().id(`worktrunk-agent-${agent.key}`).h(32).flex_shrink_0().px(8).gap(8).items_center().rounded(4)
            .cursor_pointer().when(start + index === this.at, el => el.bg(t.selected)).hover(el => el.bg(t.hover))
            .on_click((_e, cx) => this.choose(agent, cx))
            .child(this.logo(agent, t))
            .child(div().flex_1().text_size(12).child(agent.name))
            .child(div().w(14).text_color(t.accent).child(agent.key === this.key ? "✓" : "")))))
        .when(!this.choices.length, el => el.child(div().p(8).text_size(11).text_color(t.muted)
          .child(this.state === "loading" ? "Checking installed agents..." : this.state === "failed"
            ? "Couldn't check agents. Check the machine connection and reopen the picker." : "No agents installed on this machine.")))));
  }
}
