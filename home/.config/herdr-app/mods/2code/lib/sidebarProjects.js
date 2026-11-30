import { machines, panes, spaces } from "herdr";
import { place, repoOf } from "./git.js";
import { githubAvatar, githubOwner } from "./os.js";
import { addProject, checkouts, projectKey, projectName, savedProjects } from "./projects.js";

const GIT_TIMEOUT = 3_000;
const RETRY = 15_000;

export class SidebarProjects {
  constructor() {
    this.repos = new Map(); // machine and live folder -> discovery result
    this.meta = new Map(); // saved project key -> checkouts and avatar
    this.polling = new Set();
    this.priority = new Set();
  }

  snapshot() {
    const live = spaces(), all = panes();
    const on = live.find((s) => s.active)?.machine ?? null;
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name));
    const places = live.flatMap((space) => {
      const path = place(space, all), machine = space.machine ?? null;
      return path ? [{ space, path, machine, key: projectKey({ path, machine }) }] : [];
    });
    const keys = new Set(places.map((at) => at.key));
    for (const key of this.repos.keys()) if (!keys.has(key)) this.repos.delete(key);
    return { on, ready, places };
  }

  due({ key }) {
    return (this.repos.get(key)?.next ?? 0) <= Date.now();
  }

  async resolve({ key, path, machine }, cx) {
    if (!this.due({ key })) return;
    const previous = this.repos.get(key);
    const entry = { next: Infinity };
    this.repos.set(key, entry);
    try {
      const repo = await repoOf(path, machine, GIT_TIMEOUT);
      const { places } = this.snapshot();
      if (this.repos.get(key) !== entry || !places.some((at) => at.key === key)) return;
      entry.repo = repo ?? { main: path, top: path };
      addProject(entry.repo.main, machine);
    } catch (error) {
      const message = String(error);
      if (previous?.error !== message) console.log(`2code: cannot identify project at ${key}: ${message}`);
      entry.error = message;
      entry.next = Date.now() + RETRY;
    }
    cx.notify();
  }

  poll(cx) {
    const { places, ready } = this.snapshot(), saved = savedProjects();
    // A failing or slow host cannot stop the other hosts from refreshing.
    for (const on of ready) {
      if (this.polling.has(on)) continue;
      const mine = places.filter((at) => at.machine === on);
      if (!mine.length && !saved.some((p) => (p.machine ?? null) === on)) continue;
      this.polling.add(on);
      cx.spawn(async (cx) => {
        try {
          for (const at of mine) await this.resolve(at, cx);
          for (const p of savedProjects()) {
            if ((p.machine ?? null) === on) await this.refreshProject(p, cx);
          }
        } finally {
          this.polling.delete(on);
        }
      });
    }
  }

  async refreshProject(p, cx) {
    const key = projectKey(p);
    if (!this.meta.has(key)) this.meta.set(key, {});
    const meta = this.meta.get(key);
    try {
      const list = await checkouts(p.path, p.machine, GIT_TIMEOUT);
      if (JSON.stringify(list) !== JSON.stringify(meta.checkouts)) {
        meta.checkouts = list;
        cx.notify();
      }
      delete meta.error;
    } catch (error) {
      const message = String(error);
      if (meta.error !== message) console.log(`2code: cannot list worktrees for ${key}: ${message}`);
      meta.error = message;
    }
    if (!("avatar" in meta)) {
      meta.avatar = null;
      const owner = await githubOwner(p.path, p.machine, GIT_TIMEOUT).catch(() => null);
      meta.avatar = await githubAvatar(owner);
      if (meta.avatar) cx.notify();
    }
  }

  visible(cx) {
    const { on, ready, places } = this.snapshot();
    const active = places.find(({ space }) => space.active);
    // Give the selected space its own lookup rather than queueing behind a poll.
    if (active && ready.has(on) && !this.priority.has(on) && this.due(active)) {
      this.priority.add(on);
      cx.spawn(async (cx) => {
        try { await this.resolve(active, cx); }
        finally { this.priority.delete(on); }
      });
    }
    return { on, projects: this.rows(on, places) };
  }

  rows(on, places) {
    const saved = savedProjects().filter((p) => (p.machine ?? null) === on);
    const projects = new Map(saved.map((p) => [p.path, p]));
    const checkoutRoots = new Map(saved.map((p) => [p.path, p.path]));
    for (const p of saved) {
      for (const c of this.meta.get(projectKey(p))?.checkouts ?? []) {
        if (!checkoutRoots.has(c.path)) checkoutRoots.set(c.path, p.path);
      }
    }

    // The live space is the source of truth for visibility. A temporary folder
    // row is never saved, and a known checkout can group before Git answers.
    const opened = new Map();
    for (const at of places) {
      if (at.machine !== on) continue;
      const repo = this.repos.get(at.key)?.repo;
      const main = repo?.main ?? checkoutRoots.get(at.path) ?? at.path;
      const path = repo?.top ?? at.path;
      if (!projects.has(main)) projects.set(main, { path: main, machine: on });
      if (!opened.has(main)) opened.set(main, []);
      opened.get(main).push({ path, space: at.space });
    }

    return [...projects.values()].map((p) => {
      const key = projectKey(p), meta = this.meta.get(key);
      const mine = opened.get(p.path) ?? [];
      const list = meta?.checkouts ?? [{ path: p.path, branch: null, main: true }];
      const profiles = list.map((c) => ({ ...c, space: mine.find((x) => x.path === c.path)?.space ?? null }));
      for (const { path, space } of mine) {
        if (!profiles.some((x) => x.space?.id === space.id)) {
          const duplicate = profiles.some((x) => x.path === path);
          profiles.push({ path, branch: space.branch, main: path === p.path, space, duplicate });
        }
      }
      for (const x of profiles) if (!x.branch && x.space?.branch) x.branch = x.space.branch;
      return { path: p.path, machine: on, on, key, name: projectName(p), profiles, avatar: meta?.avatar ?? null };
    });
  }
}
