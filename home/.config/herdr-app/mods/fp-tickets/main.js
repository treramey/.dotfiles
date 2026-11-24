import { View, div } from 'gpui-kit';
import { v_flex, h_flex, InputState, Input } from 'gpui-base';
import { exec, theme, props, closeOverlay } from 'herdr';
import { loadTicketCatalog, openTicketWorkspace } from './ticket-workspace.js';

// The desktop owns focus and layout. Azure credentials, worktrees and services stay on workstation.
export default class FilmPlannerTickets extends View {
  init(_props, cx) {
    this.machine = props()?.machine ?? 'workstation';
    this.tickets = [];
    this.state = 'loading';
    this.error = '';
    this.at = 0;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: 'Search your Dev: tickets...' });
    this.input.on('change', (_event, cx) => { this.at = 0; cx.notify(); });
    this.input.on('submit', (_event, cx) => this.open(this.rows()[this.at], cx));
    this.input.focus();
    cx.spawn(async cx => {
      try {
        this.tickets = await loadTicketCatalog(this.machine, exec);
      } catch (error) {
        this.error = String(error.message ?? error);
      }
      this.state = 'ready';
      cx.notify();
    });
  }

  rows() {
    const query = this.input.value().trim().toLowerCase();
    return this.tickets.filter(ticket => `${ticket.key} ${ticket.status} ${ticket.summary}`.toLowerCase().includes(query));
  }

  open(ticket, cx) {
    if (!ticket || this.state !== 'ready') return;
    this.state = 'opening';
    this.error = '';
    cx.notify();
    cx.spawn(async cx => {
      try {
        await openTicketWorkspace(ticket, this.machine, exec);
        closeOverlay(props().overlay);
      } catch (error) {
        this.error = String(error.message ?? error);
        this.state = 'ready';
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const start = Math.max(0, this.at - 7);
    return v_flex().id('fp-ticket-picker').track_focus(this.handle).size_full().rounded(8)
      .overflow_hidden().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((event, cx) => {
        if (event.key === 'escape' && this.state !== 'opening') return closeOverlay(props().overlay);
        if (!rows.length || !['up', 'down'].includes(event.key)) return;
        this.at = (this.at + (event.key === 'down' ? 1 : rows.length - 1)) % rows.length;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().h(58).flex_shrink_0().px(16).items_center().border_b_1().border_color(t.hover)
        .child(Input.new(this.input).flex_1().h(40).px(0).border_0().bg(t.popover).text_size(17)))
      .child(v_flex().flex_1().min_h(0).p(6).gap(2)
        .children(rows.slice(start, start + 8).map((ticket, index) =>
          v_flex().id(`fp-ticket-${ticket.key}`).px(12).py(8).gap(4).rounded(6).cursor_pointer()
            .when(start + index === this.at, el => el.bg(t.selected)).hover(el => el.bg(t.hover))
            .on_click((_event, cx) => this.open(ticket, cx))
            .child(h_flex().gap(12).child(div().font_semibold().child(ticket.key))
              .child(div().text_color(t.muted).child(ticket.status)))
            .child(div().truncate().child(ticket.summary))))
        .when(!rows.length, el => el.child(div().p(16).text_color(t.muted)
          .child(this.state === 'loading' ? 'Loading Azure DevOps tickets...' : 'No matching Dev: tickets'))))
      .when(!!this.error, el => el.child(div().px(16).py(8).text_color(t.ansi1).child(this.error)))
      .child(div().px(16).py(10).border_t_1().border_color(t.hover).text_color(t.muted)
        .child(this.state === 'opening' ? `Preparing worktree on ${this.machine}...`
          : `${this.machine} · Enter to open · Esc to cancel`));
  }
}
