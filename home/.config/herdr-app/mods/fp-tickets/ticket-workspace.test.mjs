import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTicketCatalog, openTicketWorkspace } from './ticket-workspace.js';

const ticket = { key: 'SPRINT424-147386', status: 'To Do', summary: 'Dev: Example' };
const reply = value => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
const space = { id: 'workstation/sp1', machine: 'workstation', name: 'SPRINT423-147386', tabs: [] };

test('catalog runs the work machine helper, not wsl.exe or a local Azure CLI', async () => {
  const result = await loadTicketCatalog('workstation', async (command, args, options) => {
    assert.equal(command, 'sh');
    assert.deepEqual(args.slice(-2), ['list', '--json']);
    assert.equal(options.on, 'workstation');
    assert.equal(options.timeout, 600_000, 'Herdr exec uses milliseconds, not seconds');
    return reply([ticket]);
  });
  assert.deepEqual(result, [ticket]);
});

test('selects the local desktop view of an older-sprint space without restarting anything', async () => {
  const calls = [];
  await openTicketWorkspace(ticket, 'workstation', async (command, args, options) => {
    calls.push([command, args, options]);
    assert.equal(command, 'herdr-app');
    assert.equal(options, undefined);
    return args[0] === 'ls' ? reply({ spaces: [space] }) : reply({ ok: true });
  });
  assert.deepEqual(calls.map(call => call[1]), [
    ['ls'], ['do', 'space.select', JSON.stringify({ id: space.id })],
  ]);
});

test('prepares remotely but creates and splits through this desktop on workstation', async () => {
  const calls = [];
  let listings = 0;
  const plan = {
    key: ticket.key, folder: '/work/SPRINT424-147386',
    copilot_argv: ['copilot', '--autopilot', '--yolo'],
    api_argv: ['bash', '-lc', 'api'], ui_argv: ['bash', '-lc', 'ui'],
  };
  await openTicketWorkspace(ticket, 'workstation', async (command, args, options) => {
    calls.push({ command, args, options });
    if (options?.on) {
      assert.equal(options.on, 'workstation');
      assert.deepEqual(args.slice(-2), ['prepare', ticket.key]);
      return reply(plan);
    }
    if (args[0] === 'ls') {
      listings++;
      return reply({ spaces: listings < 3 ? [{ ...space, machine: 'omaterm' }] : [{
        id: 'workstation/new', tabs: [{ terminals: [{ terminal: 'workstation/t1', pane: 'workstation/p1' }] }],
      }] });
    }
    if (args[1] === 'space.new') {
      assert.deepEqual(JSON.parse(args[2]), {
        name: plan.key, machine: 'workstation', folder: plan.folder, argv: plan.copilot_argv,
      });
      return reply({ space: 'workstation/new', terminal: 'workstation/t1' });
    }
    if (args[1] === 'pane.split') return reply({ pane: 'workstation/api' });
    return reply({ ok: true });
  });
  const splits = calls.filter(call => call.args[1] === 'pane.split').map(call => JSON.parse(call.args[2]));
  assert.deepEqual(splits, [
    { pane: 'workstation/p1', direction: 'right', argv: plan.api_argv },
    { pane: 'workstation/api', direction: 'down', argv: plan.ui_argv },
  ]);
  assert.equal(calls.at(-1).args[1], 'space.select');
});

test('remote preparation failure cannot create a local shell or start Copilot', async () => {
  await assert.rejects(openTicketWorkspace(ticket, 'workstation', async (_command, args, options) => {
    if (args[0] === 'ls') return reply({ spaces: [] });
    assert.equal(options.on, 'workstation');
    return { code: 1, stdout: '', stderr: 'configuration unavailable' };
  }), /configuration unavailable/);
});

test('invalid ticket data fails at the remote boundary', async () => {
  await assert.rejects(loadTicketCatalog('workstation', async () => reply([{ key: '../../bad' }])), /invalid ticket catalog/);
});
