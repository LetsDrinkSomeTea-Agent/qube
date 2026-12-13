import { describe, expect, test } from 'bun:test';
import { createAutoStopMonitor } from './autostop';
import type { RunningServer } from './autostop';
import type { AutomationModel } from './model';

const MINUTE = 60_000;
const server = (overrides: Partial<RunningServer> = {}): RunningServer => ({
  key: 'aaaaaaaaaaaa',
  name: 'Survival',
  containerId: 'c1',
  startedAt: '2026-12-13T09:00:00Z',
  supportsPlayers: true,
  ...overrides,
});
const settings = (idleMinutes: number | null): AutomationModel.automation => ({
  backup: { schedule: null, keep: 7 },
  autoStop: { idleMinutes },
});

/** A monitor with a fake clock, fake servers and a log of stops. */
function setup(initial: { servers?: RunningServer[]; idleMinutes?: number | null } = {}) {
  const state = {
    time: new Date('2026-12-13T10:00:00Z').getTime(),
    servers: initial.servers ?? [server()],
    idleMinutes: initial.idleMinutes === undefined ? 30 : initial.idleMinutes,
    players: 0 as number | null,
    locked: false,
    stopFails: false,
    stopped: [] as string[],
  };
  const monitor = createAutoStopMonitor({
    now: () => new Date(state.time),
    listRunning: async () => state.servers,
    settingsOf: async () => settings(state.idleMinutes),
    countPlayers: async () => state.players,
    isLocked: () => state.locked,
    stop: async (running) => {
      if (state.stopFails) throw new Error('docker down');
      state.stopped.push(running.key);
    },
  });
  const minutes = async (count: number) => {
    state.time += count * MINUTE;
    await monitor.check();
  };
  return { state, monitor, minutes };
}

describe('auto-stop monitor', () => {
  test('the first check without players starts the idle time, nothing is stopped yet', async () => {
    const { state, monitor } = setup();
    await monitor.check();
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).toEqual({
      since: new Date('2026-12-13T10:00:00Z'),
      stopsAt: new Date('2026-12-13T10:30:00Z'),
    });
    expect(state.stopped).toEqual([]);
  });

  test('players coming back reset the idle time', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    state.players = 2;
    await minutes(20);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).toBeNull();
    state.players = 0;
    await minutes(20);
    await minutes(20);
    expect(state.stopped).toEqual([]);
    await minutes(10);
    expect(state.stopped).toEqual(['aaaaaaaaaaaa']);
  });

  test('a failing query changes nothing: it neither starts nor resets the idle time', async () => {
    const { state, monitor, minutes } = setup();
    state.players = null;
    await monitor.check();
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).toBeNull();
    state.players = 0;
    await minutes(1);
    state.players = null;
    await minutes(5);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:01:00Z'));
  });

  test('stops exactly once when the idle time is over', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    await minutes(29);
    expect(state.stopped).toEqual([]);
    await minutes(1);
    expect(state.stopped).toEqual(['aaaaaaaaaaaa']);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).toBeNull();
    // still listed as running for a moment: counts from scratch, no second stop
    await minutes(1);
    await minutes(1);
    expect(state.stopped).toHaveLength(1);
  });

  test('a stop that fails is not fatal; the idle time starts over', async () => {
    const { state, minutes } = setup();
    state.stopFails = true;
    await minutes(0);
    await minutes(30);
    state.stopFails = false;
    await minutes(1);
    expect(state.stopped).toEqual([]);
    await minutes(30);
    expect(state.stopped).toEqual(['aaaaaaaaaaaa']);
  });

  test('ignores a game without player list and a server with auto-stop off', async () => {
    const { state, monitor, minutes } = setup({ servers: [server({ supportsPlayers: false })] });
    await monitor.check();
    await minutes(100);
    expect(state.stopped).toEqual([]);

    const off = setup({ idleMinutes: null });
    await off.monitor.check();
    await off.minutes(100);
    expect(off.state.stopped).toEqual([]);
    expect(off.monitor.idleOf('aaaaaaaaaaaa', null)).toBeNull();
  });

  test('turning the auto-stop off forgets the idle time', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    state.idleMinutes = null;
    await minutes(5);
    state.idleMinutes = 30;
    await minutes(1);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:06:00Z'));
  });

  test('skips a locked server without changing its state', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    state.locked = true;
    await minutes(60);
    expect(state.stopped).toEqual([]);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:00:00Z'));
    state.locked = false;
    await minutes(1);
    expect(state.stopped).toEqual(['aaaaaaaaaaaa']);
  });

  test('forgets servers that are no longer running', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    state.servers = [];
    await minutes(5);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).toBeNull();
    state.servers = [server()];
    await minutes(1);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:06:00Z'));
  });

  test('a restart or a replaced container counts from scratch', async () => {
    const { state, monitor, minutes } = setup();
    await monitor.check();
    // same container id, started again
    state.servers = [server({ startedAt: '2026-12-13T10:09:00Z' })];
    await minutes(9);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:09:00Z'));
    expect(state.stopped).toEqual([]);
    // replaced by a new container
    state.servers = [server({ containerId: 'c2', startedAt: '2026-12-13T10:20:00Z' })];
    await minutes(11);
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)?.since).toEqual(new Date('2026-12-13T10:20:00Z'));
    expect(state.stopped).toEqual([]);
  });

  test('checks every server, also when one fails', async () => {
    const stopped: string[] = [];
    const monitor = createAutoStopMonitor({
      now: () => new Date('2026-12-13T10:00:00Z'),
      listRunning: async () => [server({ key: 'bbbbbbbbbbbb', name: 'Broken' }), server()],
      settingsOf: async (key) => {
        if (key === 'bbbbbbbbbbbb') throw new Error('unreadable');
        return settings(30);
      },
      countPlayers: async () => 0,
      isLocked: () => false,
      stop: async (running) => void stopped.push(running.key),
    });
    await monitor.check();
    expect(monitor.idleOf('aaaaaaaaaaaa', 30)).not.toBeNull();
  });
});
