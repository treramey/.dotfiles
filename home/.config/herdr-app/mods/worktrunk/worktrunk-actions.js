import { div } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";

// The Actions menu owns scoped keys and defers execution until its Enter has finished dispatching.
export class WorktrunkActions {
  constructor(cx, entries, restoreFocus, canOpen) {
    this.entries = entries;
    this.restoreFocus = restoreFocus;
    this.canOpen = canOpen;
    this.closing = false;
    this.open = false;
    this.at = 0;
    this.handle = cx.focus_handle();
    cx.bind_keys([
      { keystroke: "enter", action: "worktrunk_action_choose", context: "WorktrunkActions" },
      { keystroke: "escape", action: "worktrunk_action_dismiss", context: "WorktrunkActions" },
      { keystroke: "ctrl-enter", action: "worktrunk_action_agent", context: "WorktrunkActions" },
      { keystroke: "ctrl-n", action: "worktrunk_action_clone", context: "WorktrunkActions" },
      { keystroke: "ctrl-b", action: "worktrunk_action_create", context: "WorktrunkActions" },
      { keystroke: "ctrl-r", action: "worktrunk_action_refresh", context: "WorktrunkActions" },
    ]);
  }

  toggle(cx) {
    if (this.closing || !this.canOpen()) return;
    if (this.open) return this.dismiss(cx);
    this.open = true;
    this.at = 0;
    this.handle.focus();
    cx.notify();
  }

  dismiss(cx, action = null) {
    if (!this.open || this.closing) return;
    this.closing = true;
    cx.spawn(async cx => {
      await cx.sleep(0);
      this.open = false;
      this.closing = false;
      this.restoreFocus();
      if (action) action.run(cx);
      cx.notify();
    });
  }

  render(t) {
    const entries = this.entries();
    this.at = Math.max(0, Math.min(this.at, entries.length - 1));
    const keycaps = keys => keys.map(key => div().px(5).py(2).rounded(4).border_1().border_color(t.border)
      .bg(t.hover).text_size(11).text_color(t.muted).child(key));
    const trigger = h_flex().id("worktrunk-actions-trigger").gap(7).items_center().cursor_pointer()
      .on_click((_e, cx) => this.toggle(cx))
      .child(div().font_semibold().text_size(11).child("Actions"))
      .children(keycaps(["Ctrl", "K"]));
    return Popup.new("worktrunk-actions-popup", trigger).anchor("bottom_right")
      .when(this.open, el => el.content(v_flex().id("worktrunk-actions").w(310).p(6).gap(3)
        .track_focus(this.handle).key_context("WorktrunkActions")
        .bg(t.popover).rounded(8).border_1().border_color(t.border)
        .on_action("worktrunk_action_dismiss", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx); })
        .on_action("worktrunk_action_choose", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx, entries[this.at]); })
        .on_action("worktrunk_action_agent", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx,
          entries.find(entry => entry.id === "agent") ?? entries.find(entry => entry.id === "shell")); })
        .on_action("worktrunk_action_clone", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx, entries.find(entry => entry.id === "clone")); })
        .on_action("worktrunk_action_create", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx, entries.find(entry => entry.id === "create")); })
        .on_action("worktrunk_action_refresh", (_e, cx) => { cx.stop_propagation(); this.dismiss(cx, entries.find(entry => entry.id === "refresh")); })
        .on_mouse_down_out((_e, cx) => this.dismiss(cx))
        .on_key_down((event, cx) => {
          if (!["up", "down"].includes(event.key)) return;
          if (entries.length) this.at = (this.at + (event.key === "down" ? 1 : entries.length - 1)) % entries.length;
          cx.stop_propagation();
          cx.notify();
        })
        .child(div().px(8).py(5).text_size(11).text_color(t.muted).child("Actions"))
        .children(entries.map((entry, index) => h_flex().id(`worktrunk-action-${entry.id}`).h(34).px(8).gap(8)
          .items_center().rounded(5).cursor_pointer().when(index === this.at, el => el.bg(t.selected)).hover(el => el.bg(t.hover))
          .on_click((_e, cx) => this.dismiss(cx, entry))
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(div().truncate().text_size(12).child(entry.label))
            .when(!!entry.logo, el => el.child(entry.logo(t))))
          .children(keycaps(entry.keys))))));
  }
}
