import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Popup } from "gpui-base";
import { exec, spaces, home, closeOverlay, props } from "herdr";
import { loadWorktrunkBases, loadWorktrunkProject, createWorktrunkBranch, prepareRemoteWorktrunk } from "./worktrunk-create.js";
import { openWorktrunkSpace } from "./worktrunk-catalog.js";
import { copyWorktrunkEnv } from "./worktrunk-env.js";

// Create Worktree stays inside the existing overlay and retains partial success for safe retries.
export class WorktrunkCreateForm {
  constructor(machine, folder, cx, back) {
    this.machine = machine;
    this.folder = folder;
    this.back = back;
    this.handle = cx.focus_handle();
    this.name = InputState.new({ placeholder: "feature/my-new-feature" });
    this.search = InputState.new({ placeholder: "Search branches..." });
    this.search.on("change", (_e, cx) => { this.at = 0; cx.notify(); });
    this.menuHandle = cx.focus_handle();
    this.bases = [];
    this.defaultBase = null;
    this.project = null;
    this.remote = null;
    this.menu = null;
    this.at = 0;
    this.created = null;
    this.state = "ready";
    this.error = "";
    cx.bind_keys([
      { keystroke: "ctrl-enter", action: "worktrunk_create_submit", context: "WorktrunkCreate" },
      { keystroke: "escape", action: "worktrunk_create_back", context: "WorktrunkCreate" },
      { keystroke: "ctrl-p", action: "worktrunk_create_remote", context: "WorktrunkCreate" },
      { keystroke: "ctrl-shift-p", action: "worktrunk_create_base", context: "WorktrunkCreate" },
      { keystroke: "enter", action: "worktrunk_create_base_choose", context: "WorktrunkCreateBases" },
      { keystroke: "escape", action: "worktrunk_create_base_dismiss", context: "WorktrunkCreateBases" },
    ]);
  }

  execute(command, args) { return exec(command, args, { cwd: this.folder, on: this.machine }); }

  activate(defaultBranch, cx) {
    this.created = null;
    this.error = "";
    this.menu = null;
    this.name.set_value("");
    this.handle.focus();
    this.state = "loading";
    cx.spawn(async cx => {
      try {
        const execute = (command, args) => this.execute(command, args);
        [this.bases, this.project] = await Promise.all([loadWorktrunkBases(execute), loadWorktrunkProject(execute)]);
        this.defaultBase = this.bases.find(base => base.name === `origin/${defaultBranch}`) ??
          this.bases.find(base => base.name === defaultBranch) ?? this.bases[0] ?? null;
        if (!this.defaultBase) throw new Error("Create Worktree: no base branches found in this repository.");
        this.remote = null;
        this.name.focus();
      } catch (error) { this.error = String(error.message ?? error); this.defaultBase = null; }
      this.state = "ready";
      cx.notify();
    });
  }

  submit(cx) {
    if (this.state !== "ready" || this.menu || !this.defaultBase) return;
    this.state = "creating";
    this.error = "";
    cx.notify();
    cx.spawn(async cx => {
      try {
        const execute = (command, args) => this.execute(command, args);
        if (!this.created) {
          this.created = this.remote ? await prepareRemoteWorktrunk(this.remote, execute)
            : await createWorktrunkBranch(this.name.value(), this.defaultBase, execute);
        }
        if (!this.remote) await copyWorktrunkEnv(this.created, this.defaultBase, execute);
        await openWorktrunkSpace(this.created, this.machine, spaces(), async (name, args) => {
          const result = await exec("herdr-app", ["do", name, JSON.stringify(args)]);
          if (result.code !== 0) throw new Error(result.stderr || result.stdout);
          const response = JSON.parse(result.stdout);
          if (response.error) throw new Error(response.error);
          return response;
        });
        closeOverlay(props().overlay);
      } catch (error) {
        this.error = (this.created ? `Worktree kept at ${this.created.path}. ` : "") + String(error.message ?? error);
        this.state = "ready";
        cx.notify();
      }
    });
  }

  options(kind) {
    const first = kind === "remote" ? { ref: "new", name: "Create New Worktree" }
      : null;
    const query = this.search.value().toLowerCase();
    return [...(first ? [first] : []), ...this.bases.filter(base => kind === "base" || base.remote)].filter(base => base.name.toLowerCase().includes(query));
  }

  toggleBranches(kind, cx) {
    if (this.menu) return this.dismissBranches(cx);
    if (this.state !== "ready" || this.created) return;
    this.menu = kind;
    this.search.set_value("");
    const selected = kind === "remote" ? this.remote : this.defaultBase;
    this.at = Math.max(0, this.options(kind).findIndex(base => base.ref === selected?.ref));
    this.search.focus();
    cx.notify();
  }

  dismissBranches(cx, choice = null) {
    const kind = this.menu;
    cx.spawn(async cx => {
      await cx.sleep(0);
      if (choice) {
        if (kind === "remote") {
          this.remote = choice.ref === "new" ? null : choice;
        } else if (kind === "base") this.defaultBase = choice;
      }
      this.menu = null;
      if (!this.remote && !this.created) this.name.focus();
      else this.handle.focus();
      cx.notify();
    });
  }

  renderBranches(kind, t) {
    const options = this.options(kind);
    const selected = kind === "remote" ? this.remote : this.defaultBase;
    const label = selected?.name ?? (kind === "remote" ? "Create New Worktree" : "Choose base branch");
    const start = Math.max(0, this.at - 4);
    const trigger = h_flex().id(`worktrunk-create-${kind}`).h(36).px(10).gap(8).items_center().rounded(6)
      .border_1().border_color(t.border).bg(t.background).cursor_pointer().on_click((_e, cx) => this.toggleBranches(kind, cx))
      .child(div().flex_1().truncate().child(this.state === "loading" ? "Loading branches..." : label))
      .child(div().text_color(t.muted).child("▾"));
    return Popup.new(`worktrunk-create-${kind}-popup`, trigger).flex_1().min_w(0).anchor("top_right")
      .when(this.menu === kind, el => el.content(v_flex().id(`worktrunk-create-${kind}-choices`).w(370).p(6).gap(3)
        .track_focus(this.menuHandle).key_context("WorktrunkCreateBases").bg(t.popover).rounded(7).border_1().border_color(t.border)
        .on_action("worktrunk_create_base_dismiss", (_e, cx) => { cx.stop_propagation(); this.dismissBranches(cx); })
        .on_action("worktrunk_create_base_choose", (_e, cx) => { cx.stop_propagation(); if (options[this.at]) this.dismissBranches(cx, options[this.at]); })
        .on_mouse_down_out((_e, cx) => this.dismissBranches(cx))
        .on_key_down((event, cx) => {
          if (!["up", "down"].includes(event.key)) return;
          if (options.length) this.at = (this.at + (event.key === "down" ? 1 : options.length - 1)) % options.length;
          cx.stop_propagation(); cx.notify();
        })
        .child(Input.new(this.search).h(34).px(8).border_0().bg(t.popover))
        .children(options.slice(start, start + 5).map((base, index) => h_flex().id(`worktrunk-create-${kind}-${start + index}`)
          .h(32).px(8).gap(8).items_center().rounded(4).cursor_pointer().hover(el => el.bg(t.hover))
          .when(start + index === this.at, el => el.bg(t.selected))
          .on_click((_e, cx) => this.dismissBranches(cx, base))
          .child(div().flex_1().truncate().child(base.name))
          .child(div().text_color(t.accent).child(base.ref === (selected?.ref ?? (kind === "remote" ? "new" : "none")) ? "✓" : ""))))
        .when(!options.length, el => el.child(div().p(8).text_color(t.muted).child("No matching branches")))));
  }

  render(t) {
    const back = cx => { if (this.state !== "creating") this.back(cx); };
    const field = (label, content) => h_flex().gap(18).items_center()
      .child(div().w(130).text_color(t.muted).child(label)).child(content);
    const projectPath = !this.machine && this.project?.path.startsWith(home() + "/")
      ? "~/" + this.project.path.slice(home().length + 1) : this.project?.path;
    return v_flex().id("worktrunk-create-form").track_focus(this.handle).key_context("WorktrunkCreate")
      .size_full().rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_action("worktrunk_create_submit", (_e, cx) => { cx.stop_propagation(); this.submit(cx); })
      .on_action("worktrunk_create_back", (_e, cx) => { cx.stop_propagation(); back(cx); })
      .on_action("worktrunk_create_remote", (_e, cx) => { cx.stop_propagation(); this.toggleBranches("remote", cx); })
      .on_action("worktrunk_create_base", (_e, cx) => { cx.stop_propagation(); this.toggleBranches("base", cx); })
      .child(h_flex().h(58).px(18).items_center().border_b_1().border_color(t.hover)
        .child(h_flex().id("worktrunk-create-back").size(28).items_center().justify_center().rounded(6).bg(t.hover)
          .cursor_pointer().text_color(t.muted).child("←").on_click((_e, cx) => back(cx))))
      .child(v_flex().flex_1().min_h(0).p(24).gap(18)
        .child(field("Project", div().flex_1().min_w(0).py(9).truncate()
          .child(this.project ? `${this.project.name} (${projectPath})` : "Loading project...")))
        .child(field("Remote Branch", this.renderBranches("remote", t)))
        .when(!this.remote, el => el.child(field("Worktree Name", this.created
          ? div().flex_1().child(this.created.name) : Input.new(this.name).flex_1().min_w(0).h(36)
            .px(10).rounded(6).border_1().border_color(t.border).bg(t.background))))
        .when(!this.remote, el => el.child(field("Base Branch", this.renderBranches("base", t))))
        .when(!!this.error, el => el.child(div().id("worktrunk-create-error").max_h(85).overflow_y_scrollbar().text_size(12).text_color(t.ansi1).child(this.error))))
      .child(h_flex().h(36).px(12).gap(8).items_center().rounded_b(8).border_t_1().border_color(t.hover).bg(t.background)
        .child(div().flex_1().text_size(11).text_color(t.muted).child(`Add Worktree · ${this.machine ?? "This computer"}`))
        .child(h_flex().id("worktrunk-create-submit").gap(7).items_center().cursor_pointer().on_click((_e, cx) => this.submit(cx))
          .child(div().font_semibold().text_size(11).child(this.state === "creating" ? "Creating..." : this.created ? "Open Worktree" : "Create Worktree"))
          .children(["Ctrl", "↵"].map(key => div().px(5).py(2).rounded(4).border_1().border_color(t.border).text_size(11).text_color(t.muted).child(key)))));
  }
}
