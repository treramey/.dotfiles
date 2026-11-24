const TICKET_KEY = /^[A-Za-z][A-Za-z0-9-]{0,30}[A-Za-z0-9]$/;

async function ticketRemoteCommand(machine, args, execute) {
  const result = await execute('sh', ['-lc', 'exec "$HOME/.local/bin/fp-ticket" "$@"', 'fp-ticket', ...args],
    { on: machine, timeout: 600_000 });
  if (result.code !== 0) throw new Error(`Ticket picker: ${machine}: ${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout);
}

async function ticketDesktopCommand(command, args, execute) {
  // App commands must run on the desktop displaying this picker, never on the work machine.
  const result = await execute('herdr-app', ['do', command, JSON.stringify(args)]);
  if (result.code !== 0) throw new Error(`Ticket picker: ${result.stderr || result.stdout}`);
  const value = JSON.parse(result.stdout);
  if (value.error) throw new Error(`Ticket picker: ${JSON.stringify(value.error)}`);
  return value;
}

async function ticketDesktopSpaces(execute) {
  const result = await execute('herdr-app', ['ls']);
  if (result.code !== 0) throw new Error(`Ticket picker: ${result.stderr || result.stdout}`);
  const value = JSON.parse(result.stdout);
  if (!Array.isArray(value.spaces)) throw new Error('Ticket picker: invalid desktop space list');
  return value.spaces;
}

function matchingTicketSpace(spaces, ticket, machine) {
  const id = ticket.key.split('-').at(-1);
  return spaces.find(space => space.machine === machine &&
    (space.name === ticket.key || space.name?.endsWith(`-${id}`)));
}

/** Load Azure DevOps tickets using credentials on the work machine, not the desktop. */
export async function loadTicketCatalog(machine, execute) {
  const rows = await ticketRemoteCommand(machine, ['list', '--json'], execute);
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row.key === 'string' &&
      TICKET_KEY.test(row.key) && typeof row.status === 'string' && typeof row.summary === 'string')) {
    throw new Error('Ticket picker: invalid ticket catalog');
  }
  return rows;
}

/** Prepare on the work machine, but select and create spaces in this desktop's machine namespace. */
export async function openTicketWorkspace(ticket, machine, execute) {
  const existing = matchingTicketSpace(await ticketDesktopSpaces(execute), ticket, machine);
  if (existing) return ticketDesktopCommand('space.select', { id: existing.id }, execute);

  const plan = await ticketRemoteCommand(machine, ['prepare', ticket.key], execute);
  if (!plan || typeof plan.key !== 'string' || !TICKET_KEY.test(plan.key) ||
      plan.key.split('-').at(-1) !== ticket.key.split('-').at(-1) ||
      typeof plan.folder !== 'string' || !plan.folder.startsWith('/') ||
      !['copilot_argv', 'api_argv', 'ui_argv'].every(field =>
        Array.isArray(plan[field]) && plan[field].length && plan[field].every(arg => typeof arg === 'string'))) {
    throw new Error('Ticket picker: invalid work machine launch plan');
  }
  // Preparation can take minutes. Another picker may have opened the same ticket meanwhile.
  const appeared = matchingTicketSpace(await ticketDesktopSpaces(execute), ticket, machine);
  if (appeared) return ticketDesktopCommand('space.select', { id: appeared.id }, execute);

  const created = await ticketDesktopCommand('space.new', {
    name: plan.key, machine, folder: plan.folder, argv: plan.copilot_argv,
  }, execute);
  try {
    const spaces = await ticketDesktopSpaces(execute);
    const pane = spaces.flatMap(space => space.tabs).flatMap(tab => tab.terminals)
      .find(terminal => terminal.terminal === created.terminal)?.pane;
    if (!pane) throw new Error('Copilot pane was not found');
    const api = await ticketDesktopCommand('pane.split', { pane, direction: 'right', argv: plan.api_argv }, execute);
    await ticketDesktopCommand('pane.split', { pane: api.pane, direction: 'down', argv: plan.ui_argv }, execute);
    await ticketDesktopCommand('space.select', { id: created.space }, execute);
  } catch (error) {
    throw new Error(`Ticket picker: ${plan.key} space kept for inspection. ${error.message ?? error}`);
  }
}
