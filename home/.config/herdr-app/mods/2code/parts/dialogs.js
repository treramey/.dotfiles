// Project rename dialog.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, theme, closeOverlay } from "herdr";
import { t } from "../lib/i18n.js";
import { renameProject, projectName } from "../lib/projects.js";
import { button } from "../lib/ui.js";

const close = () => closeOverlay(props().overlay);

function frame(th, title, body, actions) {
  return v_flex().size_full().p(18).gap(12).bg(th.popover).text_color(th.foreground).text_size(13)
    .child(div().text_size(15).font_semibold().child(title))
    .children(body)
    .child(div().flex_1())
    .child(h_flex().gap(8).justify_end().children(actions));
}

export class Rename {
  init(p, cx) {
    this.p = p;
    const derived = projectName({ path: p.path });
    this.input = InputState.new({ value: p.name ?? "", placeholder: derived });
    this.input.on("submit", () => this.save());
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
  }

  save() {
    const derived = projectName({ path: this.p.path });
    const name = this.input.value().trim();
    renameProject(this.p.path, this.p.machine ?? null, name === derived ? "" : name);
    close();
  }

  render() {
    const th = theme();
    return frame(th, t("rename"), [
      div().text_size(12).text_color(th.muted).child(t("projectName")),
      div().px(10).rounded(6).border_1().border_color(th.accent).bg(th.background).child(Input.new(this.input).h(32).text_size(13).text_color(th.foreground)),
      div().text_size(11.5).text_color(th.dim).child(t("namePlaceholder")),
    ], [button("cancel", th, t("cancel"), close), button("save", th, t("save"), () => this.save(), { primary: true })]);
  }
}
