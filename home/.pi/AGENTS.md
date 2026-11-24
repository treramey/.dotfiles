- For independent reviews, use Shepherdr’s read-only `reviewer` profile
  (`agent/shepherdr/profiles/reviewer/profile.json`). Don’t install a separate
  review extension or local command for this workflow.
- Update Pi itself through Omarchy/Mise. Keep published npm package sources
  unversioned in `agent/settings.json` so `pi update --extensions` can update them.
- Keep source-only `pi-chill` first. Load skills from `@howaboua/pi-stuff`
  with its extensions disabled, and extensions from `@howaboua/pi-extensions`.
  Add individual sources only for packages missing from both bundles.
- Load Agent Comms alongside Codex Conversion, not alongside standalone Notes
  Compaction or Agent Board. Manage Notes and Board separately with `/notes`
  and `/board`.
- Don’t assume Codex Guardian reviews or blocks calls; check for explicit rules.
- Keep native skill discovery enabled for the live `~/.agents/skills/` workspace.
  Prefer Howaboua’s overlapping skills by excluding the personal variants in
  `agent/settings.json`, not by deleting them.
- Keep `omarchy-system` as the saved theme. Let the Omarchy theme hook supply
  the generated palette rather than overriding the theme in the Pi launcher.
