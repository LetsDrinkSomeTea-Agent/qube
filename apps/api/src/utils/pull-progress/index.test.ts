import { describe, expect, test } from 'bun:test';
import { applyPullEvent, sumPullProgress } from '.';
import type { PullEvent, PullLayers } from '.';

function fold(events: PullEvent[]): PullLayers {
  return events.reduce<PullLayers>((layers, event) => applyPullEvent(layers, event), new Map());
}

describe('pull progress', () => {
  test('is unknown before any layer reports a size', () => {
    const layers = fold([
      { status: 'Pulling from itzg/minecraft-server', id: 'latest' },
      { status: 'Pulling fs layer', id: 'aaa' },
      { status: 'Waiting', id: 'bbb' },
    ]);
    expect(sumPullProgress(layers)).toBeUndefined();
  });

  test('adds up the bytes of all downloading layers', () => {
    const layers = fold([
      { status: 'Downloading', id: 'aaa', progressDetail: { current: 100, total: 1000 } },
      { status: 'Downloading', id: 'bbb', progressDetail: { current: 50, total: 500 } },
      { status: 'Downloading', id: 'aaa', progressDetail: { current: 600, total: 1000 } },
    ]);
    expect(sumPullProgress(layers)).toEqual({ current: 650, total: 1500 });
  });

  test('a finished layer counts as fully downloaded', () => {
    const layers = fold([
      { status: 'Downloading', id: 'aaa', progressDetail: { current: 900, total: 1000 } },
      { status: 'Download complete', id: 'aaa' },
      { status: 'Extracting', id: 'aaa', progressDetail: { current: 10, total: 1000 } },
      { status: 'Pull complete', id: 'aaa' },
    ]);
    expect(sumPullProgress(layers)).toEqual({ current: 1000, total: 1000 });
  });

  test('layers that already exist do not count', () => {
    const layers = fold([
      { status: 'Already exists', id: 'aaa' },
      { status: 'Downloading', id: 'bbb', progressDetail: { current: 5, total: 10 } },
    ]);
    expect(sumPullProgress(layers)).toEqual({ current: 5, total: 10 });
  });

  test('ignores events without layer id or size and does not mutate its input', () => {
    const start = fold([
      { status: 'Downloading', id: 'aaa', progressDetail: { current: 1, total: 2 } },
    ]);
    const after = applyPullEvent(start, { status: 'Digest: sha256:abc' });
    expect(after).toBe(start);
    applyPullEvent(start, { status: 'Pull complete', id: 'aaa' });
    expect(sumPullProgress(start)).toEqual({ current: 1, total: 2 });
    expect(applyPullEvent(start, { status: 'Downloading', id: 'ccc', progressDetail: {} })).toBe(
      start
    );
  });
});
