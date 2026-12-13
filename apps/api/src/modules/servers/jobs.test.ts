import { describe, expect, test } from 'bun:test';
import { JobRegistry, isJobFinished } from './jobs';

const MINUTE = 60_000;

function setup() {
  let time = Date.parse('2026-01-01T00:00:00Z');
  const registry = new JobRegistry({ now: () => time, retentionMs: 10 * MINUTE });
  return { registry, advance: (ms: number) => (time += ms) };
}

describe('JobRegistry', () => {
  test('a new job is queued and can be read and listed', () => {
    const { registry } = setup();
    const job = registry.create({ game: 'terraria', name: 'T' });
    expect(job).toMatchObject({ game: 'terraria', name: 'T', stage: 'queued' });
    expect(job.startedAt).toBe(job.updatedAt);
    expect(registry.get(job.id)).toEqual(job);
    expect(registry.get('missing')).toBeUndefined();
    expect(registry.list()).toEqual([job]);
  });

  test('lists the newest job first', () => {
    const { registry, advance } = setup();
    const first = registry.create({ game: 'a', name: 'first' });
    advance(1000);
    const second = registry.create({ game: 'a', name: 'second' });
    expect(registry.list().map((j) => j.id)).toEqual([second.id, first.id]);
  });

  test('walks through the stages and stamps updatedAt', () => {
    const { registry, advance } = setup();
    const { id } = registry.create({ game: 'g', name: 'n' });
    advance(1000);
    registry.update(id, { stage: 'pulling', progress: { current: 5, total: 10 } });
    expect(registry.get(id)).toMatchObject({
      stage: 'pulling',
      progress: { current: 5, total: 10 },
    });

    registry.update(id, { stage: 'creating', progress: undefined, containerId: 'abc' });
    const creating = registry.get(id)!;
    expect(creating.progress).toBeUndefined();
    expect(creating.containerId).toBe('abc');
    expect(creating.updatedAt).not.toBe(creating.startedAt);

    registry.update(id, { stage: 'done' });
    expect(isJobFinished(registry.get(id)!)).toBe(true);
  });

  test('ignores updates of unknown jobs', () => {
    const { registry } = setup();
    expect(registry.update('missing', { stage: 'done' })).toBeUndefined();
  });

  test('notifies subscribers until they unsubscribe', () => {
    const { registry } = setup();
    const { id } = registry.create({ game: 'g', name: 'n' });
    const stages: string[] = [];
    const unsubscribe = registry.subscribe(id, (job) => stages.push(job.stage));
    registry.update(id, { stage: 'creating' });
    unsubscribe();
    registry.update(id, { stage: 'starting' });
    expect(stages).toEqual(['creating']);
  });

  test('removes finished jobs after the retention time, keeps running ones', () => {
    const { registry, advance } = setup();
    const finished = registry.create({ game: 'g', name: 'finished' });
    const failed = registry.create({ game: 'g', name: 'failed' });
    const running = registry.create({ game: 'g', name: 'running' });
    registry.update(finished.id, { stage: 'done' });
    registry.update(failed.id, { stage: 'error', error: 'boom' });

    advance(9 * MINUTE);
    expect(registry.list()).toHaveLength(3);

    advance(2 * MINUTE);
    expect(registry.get(finished.id)).toBeUndefined();
    expect(registry.get(failed.id)).toBeUndefined();
    expect(registry.get(running.id)).toBeDefined();
  });
});
