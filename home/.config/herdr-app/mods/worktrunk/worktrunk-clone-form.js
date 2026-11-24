import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Popup } from "gpui-base";
import { exec, closeOverlay, props } from "herdr";
import { worktrunkCloneCommand } from "./worktrunk-clone.js";
import { loadWorktrunkCloneDirectories } from "./worktrunk-clone-directories.js";

// Clone Project form stays pinned to the picker's machine, including directory interpretation.
export class WorktrunkCloneForm {
  constructor(machine, cx, back) {
    this.machine = machine;
    this.back = back;
    this.handle = cx.focus_handle();
    this.url = InputState.new({ placeholder: "https://github.com/owner/repository.git" });
    this.directory = null;
    this.directories = [];
    this.directoryState = "idle";
    this.directoryError = "";
    this.directoryOpen = false;
    this.directoryAt = 0;
    this.directoryHandle = cx.focus_handle();
    this.name = InputState.new({ placeholder: "repository" });
    this.state = "ready";
    this.error = "";
    this.suggestedName = "";
    this.url.on("change", (_e, cx) => {
      const suggested = this.url.value().trim().replace(/\/+$/, "").split(/[/:]/).pop().replace(/\.git$/, "");
      if (!this.name.value() || this.name.value() === this.suggestedName) this.name.set_value(suggested);
      this.suggestedName = suggested;
      cx.notify();
    });
    cx.bind_keys([
      { keystroke: "ctrl-enter", action: "worktrunk_clone_submit", context: "WorktrunkClone" },
      { keystroke: "escape", action: "worktrunk_clone_back", context: "WorktrunkClone" },
      { keystroke: "ctrl-p", action: "worktrunk_clone_directories", context: "WorktrunkClone" },
      { keystroke: "enter", action: "worktrunk_clone_directory_choose", context: "WorktrunkCloneDirectories" },
      { keystroke: "escape", action: "worktrunk_clone_directory_dismiss", context: "WorktrunkCloneDirectories" },
    ]);
  }

  activate(cx) {
    this.url.focus();
    if (this.directoryState === "loading") return;
    this.directoryState = "loading";
    this.directoryError = "";
    cx.spawn(async cx => {
      try {
        this.directories = await loadWorktrunkCloneDirectories(this.machine, exec);
        if (!this.directories.includes(this.directory)) {
          this.directory = this.directories.find(path => path === "~/code/work") ??
            this.directories.find(path => path === "~/Code/work") ?? this.directories[0] ?? null;
        }
        this.directoryState = "ready";
      } catch (error) {
        this.directories = [];
        this.directory = null;
        this.directoryState = "failed";
        this.directoryError = String(error.message ?? error);
      }
      cx.notify();
    });
  }

  submit(cx) {
    if (this.state !== "ready" || this.directoryOpen) return;
    if (this.directoryState !== "ready" || !this.directories.includes(this.directory)) {
      this.error = "Choose an available directory under ~/code or ~/Code before cloning.";
      cx.notify();
      return;
    }
    let args;
    try {
      args = worktrunkCloneCommand({ url: this.url.value(), directory: this.directory, name: this.name.value() }, this.machine);
    } catch (error) { this.error = String(error.message ?? error); cx.notify(); return; }
    this.state = "opening";
    this.error = "";
    cx.notify();
    cx.spawn(async cx => {
      try {
        const result = await exec("herdr-app", ["do", "space.new", JSON.stringify(args)]);
        if (result.code !== 0) throw new Error(result.stderr || result.stdout);
        const response = JSON.parse(result.stdout);
        if (response.error) throw new Error(response.error);
        closeOverlay(props().overlay);
      } catch (error) {
        this.error = String(error.message ?? error);
        this.state = "ready";
        cx.notify();
      }
    });
  }

  toggleDirectories(cx) {
    if (this.directoryOpen) return this.dismissDirectories(cx);
    if (this.state !== "ready") return;
    this.directoryOpen = true;
    this.directoryAt = Math.max(0, this.directories.indexOf(this.directory));
    this.directoryHandle.focus();
    cx.notify();
  }

  dismissDirectories(cx) {
    cx.spawn(async cx => {
      await cx.sleep(0);
      this.directoryOpen = false;
      this.url.focus();
      cx.notify();
    });
  }

  chooseDirectory(directory, cx) {
    if (!this.directories.includes(directory)) return;
    this.directory = directory;
    this.error = "";
    this.dismissDirectories(cx);
  }

  renderDirectories(t) {
    const label = this.directoryState === "loading" ? "Loading directories..." : this.directory ?? "No directories available";
    const trigger = h_flex().id("worktrunk-clone-directory").flex_1().min_w(0).h(36).px(10).gap(10)
      .items_center().rounded(6).border_1().border_color(t.border).bg(t.background).cursor_pointer()
      .on_click((_e, cx) => this.toggleDirectories(cx))
      .child(div().flex_1().truncate().child(label))
      .children(["Ctrl", "P"].map(key => div().px(5).py(2).rounded(4).border_1().border_color(t.border)
        .text_size(11).text_color(t.muted).child(key)))
      .child(div().text_color(t.muted).child("▾"));
    const start = Math.max(0, this.directoryAt - 5);
    return Popup.new("worktrunk-clone-directory-popup", trigger).flex_1().min_w(0).anchor("top_right")
      .when(this.directoryOpen, el => el.content(v_flex().id("worktrunk-clone-directories").w(340).p(6).gap(2)
        .track_focus(this.directoryHandle).key_context("WorktrunkCloneDirectories")
        .bg(t.popover).rounded(7).border_1().border_color(t.border)
        .on_action("worktrunk_clone_directory_dismiss", (_e, cx) => { cx.stop_propagation(); this.dismissDirectories(cx); })
        .on_action("worktrunk_clone_directory_choose", (_e, cx) => { cx.stop_propagation(); this.chooseDirectory(this.directories[this.directoryAt], cx); })
        .on_mouse_down_out((_e, cx) => this.dismissDirectories(cx))
        .on_key_down((event, cx) => {
          if (!["up", "down"].includes(event.key)) return;
          if (this.directories.length) this.directoryAt = (this.directoryAt + (event.key === "down" ? 1 : this.directories.length - 1)) % this.directories.length;
          cx.stop_propagation();
          cx.notify();
        })
        .children(this.directories.slice(start, start + 6).map((directory, index) =>
          h_flex().id(`worktrunk-clone-directory-${start + index}`).h(32).px(8).gap(8).items_center().rounded(4)
            .cursor_pointer().when(start + index === this.directoryAt, el => el.bg(t.selected)).hover(el => el.bg(t.hover))
            .on_click((_e, cx) => this.chooseDirectory(directory, cx))
            .child(div().flex_1().truncate().child(directory))
            .child(div().text_color(t.accent).child(directory === this.directory ? "✓" : ""))))
        .when(!this.directories.length, el => el.child(div().p(8).text_size(12).text_color(t.muted)
          .child(this.directoryState === "loading" ? "Loading directories..." : "No directories available")))));
  }

  render(t) {
    const back = cx => { if (this.state === "ready") this.back(cx); };
    const field = (label, input) => h_flex().gap(18).items_center()
      .child(div().w(125).text_color(t.muted).child(label))
      .child(Input.new(input).flex_1().min_w(0).h(36).px(10).rounded(6).border_1().border_color(t.border).bg(t.background));
    return v_flex().id("worktrunk-clone-form").track_focus(this.handle).key_context("WorktrunkClone")
      .size_full().rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_action("worktrunk_clone_submit", (_e, cx) => { cx.stop_propagation(); this.submit(cx); })
      .on_action("worktrunk_clone_back", (_e, cx) => { cx.stop_propagation(); back(cx); })
      .on_action("worktrunk_clone_directories", (_e, cx) => { cx.stop_propagation(); this.toggleDirectories(cx); })
      .child(h_flex().h(58).px(18).gap(14).items_center().border_b_1().border_color(t.hover)
        .child(div().id("worktrunk-clone-back").cursor_pointer().text_color(t.muted).child("←")
          .on_click((_e, cx) => back(cx)))
        .child(div().font_semibold().text_size(17).child("Clone Project")))
      .child(v_flex().flex_1().min_h(0).p(24).gap(16)
        .child(field("Repository URL", this.url))
        .child(h_flex().gap(18).items_center()
          .child(div().w(125).text_color(t.muted).child("Directory"))
          .child(this.renderDirectories(t)))
        .child(field("Repository Name", this.name))
        .child(div().text_size(12).text_color(t.muted)
          .child(`Creates a .bare repository and a checkout of its default branch on ${this.machine ?? "This computer"}. The destination must not exist.`))
        .child(div().text_size(12).text_color(t.dim)
          .child("Cloning runs in a new terminal space. Follow progress and authentication there."))
        .when(!!this.error || !!this.directoryError || (this.directoryState === "ready" && !this.directories.length), el =>
          el.child(div().id("worktrunk-clone-error").max_h(65).overflow_y_scrollbar().text_size(12).text_color(t.ansi1)
            .child(this.directoryError || this.error || `No directories found in ~/code or ~/Code on ${this.machine ?? "This computer"}. Create work or personal there, then reopen this form.`))))
      .child(h_flex().h(36).px(12).gap(8).items_center().rounded_b(8).border_t_1().border_color(t.hover).bg(t.background)
        .child(div().flex_1().text_size(11).text_color(t.muted).child(this.machine ?? "This computer"))
        .child(h_flex().id("worktrunk-clone-submit").gap(7).items_center().cursor_pointer()
          .on_click((_e, cx) => this.submit(cx))
          .child(div().font_semibold().text_size(11).child(this.state === "opening" ? "Opening..." : "Clone Project"))
          .children(["Ctrl", "↵"].map(key => div().px(5).py(2).rounded(4).border_1().border_color(t.border)
            .text_size(11).text_color(t.muted).child(key)))));
  }
}
