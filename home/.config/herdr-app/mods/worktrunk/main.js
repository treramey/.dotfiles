import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, focused, spaces, theme, props, closeOverlay, home, shared, setShared } from "herdr";
import { decodeWorktrunkCatalog, filterWorktrunkRows, resolveWorktrunkPath, openWorktrunkSpace, findWorktrunkSpace, worktrunkRowDetails } from "./worktrunk-catalog.js";
import { describeWorktrunkError } from "./worktrunk-errors.js";
import { WorktrunkAgents } from "./worktrunk-agents.js";
import { WorktrunkCloneForm } from "./worktrunk-clone-form.js";
import { WorktrunkActions } from "./worktrunk-actions.js";
import { WorktrunkCreateForm } from "./worktrunk-create-form.js";
import { readWorktrunkSnapshot, updateWorktrunkSnapshot, WORKTRUNK_CACHE_KEY } from "./worktrunk-cache.js";

export default class WorktrunkPicker extends View {
  init(_props, cx) {
    const focus = focused();
    const space = spaces().find(space => space.id === focus?.space);
    this.machine = space?.machine ?? null;
    this.folder = focus?.cwd || space?.folder;
    this.catalog = [];
    this.at = 0;
    this.state = "ready";
    this.error = null;
    this.showDetails = false;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search worktrees and branches..." });
    this.agents = new WorktrunkAgents(this.machine, cx, () => this.input.focus());
    this.actions = new WorktrunkActions(cx, () => this.actionEntries(), () => this.input.focus(),
      () => !this.agents.open && this.state !== "opening");
    this.form = null;
    this.cloneForm = new WorktrunkCloneForm(this.machine, cx, cx => this.returnToPicker(cx));
    this.createForm = new WorktrunkCreateForm(this.machine, this.folder, cx, cx => {
      this.returnToPicker(cx);
      this.loadCatalog(cx);
    });
    cx.bind_keys([
      { keystroke: "ctrl-enter", action: "worktrunk_open_agent", context: "WorktrunkPicker" },
      { keystroke: "ctrl-p", action: "worktrunk_choose_agent", context: "WorktrunkPicker" },
      { keystroke: "ctrl-n", action: "worktrunk_clone_project", context: "WorktrunkPicker" },
      { keystroke: "ctrl-b", action: "worktrunk_create_worktree", context: "WorktrunkPicker" },
      { keystroke: "ctrl-k", action: "worktrunk_show_actions", context: "WorktrunkPicker" },
      { keystroke: "ctrl-r", action: "worktrunk_refresh", context: "WorktrunkPicker" },
    ]);
    this.input.on("change", (_e, cx) => { this.at = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => { if (!this.agents.open && !this.actions.open) this.open(this.rows()[this.at], cx); });
    this.input.focus();
    this.loadCatalog(cx);
  }

  rows() { return filterWorktrunkRows(this.catalog, this.input.value()); }

  actionEntries() {
    const row = this.rows()[this.at];
    const agent = this.agents.selected();
    const existing = findWorktrunkSpace(row, this.machine, spaces());
    return [
      ...(row && this.state === "ready" ? [
        { id: "shell", label: existing ? "Switch to Space" : "Open in New Space", keys: ["↵"], run: cx => this.open(row, cx) },
        { id: "agent", label: agent?.icon ? "Open in" : agent ? `Open in ${agent.name}` : "Choose Agent",
          logo: agent?.icon ? t => this.agents.logo(agent, t) : null,
          keys: ["Ctrl", "↵"], run: cx => this.open(row, cx, true) },
      ] : []),
      ...(this.catalog.length && this.state === "ready" ? [
        { id: "create", label: "Create Worktree", keys: ["Ctrl", "B"], run: cx => this.showCreate(cx) },
      ] : []),
      { id: "clone", label: "Clone Project", keys: ["Ctrl", "N"], run: cx => this.showClone(cx) },
      ...(this.state === "ready" ? [
        { id: "refresh", label: "Refresh", keys: ["Ctrl", "R"], run: cx => this.refreshCatalog(cx) },
      ] : []),
    ];
  }

  returnToPicker(cx) {
    this.form = null;
    cx.spawn(async cx => { await cx.sleep(0); this.input.focus(); cx.notify(); });
    cx.notify();
  }

  showCreate(cx) {
    if (this.state !== "ready" || !this.catalog.length || this.agents.open || this.actions.open) return;
    this.form = "create";
    this.saveSnapshot(null);
    this.createForm.activate(this.catalog[0].baseBranch, cx);
    cx.notify();
  }

  showClone(cx) {
    if (this.state === "opening" || this.agents.open || this.actions.open) return;
    this.form = "clone";
    this.cloneForm.activate(cx);
    cx.notify();
  }

  refreshCatalog(cx) {
    // Do not overlap a pending load or launch; an older response must not refill cleared data.
    if (this.state !== "ready" || this.form || this.agents.open || this.actions.open) return;
    setShared(WORKTRUNK_CACHE_KEY, []);
    this.at = 0;
    this.loadCatalog(cx);
  }

  loadCatalog(cx) {
    if (this.state !== "ready") return;
    this.state = "loading";
    this.error = null;
    this.showDetails = false;
    this.catalog = [];
    const snapshot = readWorktrunkSnapshot(shared(WORKTRUNK_CACHE_KEY), this.machine, this.folder);
    if (snapshot) {
      try { this.catalog = decodeWorktrunkCatalog(snapshot); }
      catch { this.saveSnapshot(null); }
    }
    cx.notify();
    cx.spawn(async cx => {
      try {
        if (!this.folder) throw new Error("Worktrunk: focus a terminal inside a Git repository, then reopen Ctrl+W.");
        const result = await exec("wt", ["--config-set", "list.json-schema=2", "list", "--branches", "--remotes", "--format=json"],
          { cwd: this.folder, on: this.machine });
        if (result.code !== 0) throw new Error(result.stderr || result.stdout || "wt list failed");
        const selected = this.rows()[this.at];
        this.catalog = decodeWorktrunkCatalog(result.stdout);
        this.saveSnapshot(result.stdout);
        this.at = Math.max(0, this.rows().findIndex(row => row.name === selected?.name && row.path === selected?.path));
      } catch (error) {
        this.catalog = [];
        this.saveSnapshot(null);
        this.error = describeWorktrunkError(error, this.machine);
      }
      this.state = "ready";
      cx.notify();
    });
  }

  saveSnapshot(stdout) {
    setShared(WORKTRUNK_CACHE_KEY, updateWorktrunkSnapshot(shared(WORKTRUNK_CACHE_KEY), this.machine, this.folder, stdout));
  }

  open(row, cx, withAgent = false) {
    if (!row || this.state !== "ready" || this.agents.open || this.actions.open) return;
    const agent = withAgent ? this.agents.selected() : null;
    if (withAgent && !agent) { this.agents.toggle(cx); return; }
    this.state = "opening";
    this.error = null;
    this.showDetails = false;
    cx.notify();
    cx.spawn(async cx => {
      try {
        if (!row.path) this.saveSnapshot(null);
        row.path = await resolveWorktrunkPath(row, args => exec("wt", args, { cwd: this.folder, on: this.machine }));
        await openWorktrunkSpace(row, this.machine, spaces(), async (name, args) => {
          const result = await exec("herdr-app", ["do", name, JSON.stringify(args)]);
          if (result.code !== 0) throw new Error(result.stderr || result.stdout);
          const value = JSON.parse(result.stdout);
          if (value.error) throw new Error(value.error);
          return value;
        }, agent);
        closeOverlay(props().overlay);
      } catch (error) {
        this.error = describeWorktrunkError(error, this.machine, "open");
        this.state = "ready";
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    if (this.form === "clone") return this.cloneForm.render(t);
    if (this.form === "create") return this.createForm.render(t);
    const rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const start = Math.max(0, this.at - 3);
    const selected = rows[this.at];
    const existing = findWorktrunkSpace(selected, this.machine, spaces());
    return v_flex().id("worktrunk-picker").track_focus(this.handle).key_context("WorktrunkPicker").size_full()
      .rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_action("worktrunk_open_agent", (_e, cx) => { cx.stop_propagation(); this.open(selected, cx, true); })
      .on_action("worktrunk_choose_agent", (_e, cx) => { cx.stop_propagation(); if (!this.actions.open) this.agents.toggle(cx); })
      .on_action("worktrunk_clone_project", (_e, cx) => { cx.stop_propagation(); this.showClone(cx); })
      .on_action("worktrunk_create_worktree", (_e, cx) => { cx.stop_propagation(); this.showCreate(cx); })
      .on_action("worktrunk_show_actions", (_e, cx) => { cx.stop_propagation(); if (!this.agents.open && this.state !== "opening") this.actions.toggle(cx); })
      .on_action("worktrunk_refresh", (_e, cx) => { cx.stop_propagation(); this.refreshCatalog(cx); })
      .on_key_down((event, cx) => {
        if (this.agents.open || this.actions.open) return;
        if (event.key === "escape") {
          if (this.state !== "opening") closeOverlay(props().overlay);
        } else if (event.key === "down" && rows.length) this.at = (this.at + 1) % rows.length;
        else if (event.key === "up" && rows.length) this.at = (this.at + rows.length - 1) % rows.length;
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().h(58).flex_shrink_0().px(16).gap(12).items_center().border_b_1().border_color(t.hover)
        .child(Input.new(this.input).flex_1().min_w(0).h(40).px(0).border_0().bg(t.popover).text_size(17))
        .child(this.agents.render(t)))
      .child(h_flex().px(16).py(12).gap(10).items_center().text_size(12).text_color(t.muted)
        .child(div().truncate().font_semibold().child(!this.machine && this.folder?.startsWith(home() + "/")
          ? "~/" + this.folder.slice(home().length + 1) : this.folder ?? "No repository selected"))
        .when(!this.error && this.state === "ready", el => el.child(div().text_color(t.dim).child(String(rows.length))))
        .when(this.state === "loading" && !!this.catalog.length, el => el.child(div().text_color(t.dim).child("Updating..."))))
      .child(v_flex().flex_1().min_h(0).px(6).gap(3).children(rows.slice(start, start + 4).map((row, index) =>
        h_flex().id(`worktrunk-row-${start + index}`).h(74).flex_shrink_0().px(10).gap(12).items_center().rounded(7)
          .when(this.state === "ready", el => el.cursor_pointer()).when(start + index === this.at, el => el.bg(t.selected)).hover(el => el.bg(t.hover))
          .on_click((_e, cx) => this.open(row, cx))
          .child(svg("mods/worktrunk/folder.svg").size(21).text_color(t.foreground))
          .child(v_flex().flex_1().min_w(0).gap(4)
            .child(h_flex().gap(10).items_center()
              .child(div().max_w(260).truncate().font_semibold().child(row.name))
              .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted)
                .child(!this.machine && row.path.startsWith(home() + "/") ? "~/" + row.path.slice(home().length + 1) : row.path || "No worktree yet")))
            .child(div().text_size(11).text_color(t.muted).child(worktrunkRowDetails(row))))
          .when(row.current, el => el.child(div().text_size(10).text_color(t.accent).child("Current")))
          .child(div().text_size(11).text_color(row.status === "Conflicts" ? t.ansi1 : row.status === "Modified" ? t.ansi3 : t.muted)
            .child(row.status))))
        .when(!rows.length, el => el.child(v_flex().flex_1().items_center().justify_center().gap(12).px(24)
          .child(h_flex().w(48).h(48).items_center().justify_center().rounded(12).bg(t.hover)
            .text_size(26).text_color(t.muted).child(this.error ? "!" : "⑂"))
          .child(div().font_semibold().text_size(15).child(this.error?.title ??
            (this.state === "loading" ? "Loading worktrees..." : this.input.value().trim() ? "No matching worktrees" : "No worktrees found")))
          .child(div().text_size(12).text_color(t.muted).child(this.error?.message ??
            (this.state === "loading" ? "Reading this repository's worktrees." : "Try another search."))))))
      .when(!!this.error && !!rows.length, el => el.child(div().px(16).py(8).text_size(12).text_color(t.ansi1).child(this.error?.title ?? "")))
      .when(!!this.error, el => el.child(v_flex().px(16).pb(10).gap(6)
        .child(div().id("worktrunk-error-details").cursor_pointer().text_size(11).text_color(t.muted)
          .child(this.showDetails ? "▾ Hide details" : "▸ Show details")
          .on_click((_e, cx) => { this.showDetails = !this.showDetails; cx.notify(); }))
        .when(this.showDetails, el => el.child(div().id("worktrunk-error-text").h(90).overflow_y_scrollbar()
          .p(8).rounded(5).bg(t.background).text_size(11).text_color(t.muted).child(this.error?.details ?? "")))))
      .child(h_flex().h(36).flex_shrink_0().px(12).gap(10).items_center().rounded_b(8).border_t_1().border_color(t.hover).bg(t.background)
        .child(div().flex_1().truncate().text_size(11).text_color(t.muted).child(this.state === "opening" ? "Opening..." : `Worktrees · ${this.machine ?? "This computer"}`))
        .when(!!selected && this.state === "ready", el => el.child(h_flex().id("worktrunk-open").gap(7).items_center().cursor_pointer()
          .on_click((_e, cx) => this.open(selected, cx))
          .child(div().text_size(11).font_semibold().child(existing ? "Switch to Space" : "Open in New Space"))
          .child(div().px(5).py(2).rounded(4).bg(t.hover).text_size(11).text_color(t.muted).child("↵"))))
        .when(!!selected && this.state === "ready", el => el.child(div().text_color(t.dim).child("│")))
        .child(this.actions.render(t)));
  }
}
