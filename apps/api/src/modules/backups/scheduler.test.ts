import { describe, expect, test } from 'bun:test';
import { selectDue } from './scheduler';

const at = (iso: string) => new Date(iso);

describe('selectDue', () => {
  const servers = [
    { name: 'daily', schedule: '30 4 * * *' },
    { name: 'hourly', schedule: '30 * * * *' },
    { name: 'evening', schedule: '0 20 * * *' },
    { name: 'off', schedule: null },
  ];

  test('picks the servers whose schedule matches the minute', () => {
    expect(selectDue(servers, [at('2026-12-13T04:30:00')]).map((server) => server.name)).toEqual([
      'daily',
      'hourly',
    ]);
    expect(selectDue(servers, [at('2026-12-13T20:00:00')]).map((server) => server.name)).toEqual([
      'evening',
    ]);
  });

  test('picks nothing when no schedule matches', () => {
    expect(selectDue(servers, [at('2026-12-13T04:31:00')])).toEqual([]);
  });

  test('a server without a schedule is never due', () => {
    expect(selectDue([{ schedule: null }], [at('2026-12-13T04:00:00')])).toEqual([]);
  });

  test('with several minutes a server is selected once if any of them matches', () => {
    const minutes = [
      at('2026-12-13T04:00:00'),
      at('2026-12-13T04:01:00'),
      at('2026-12-13T04:30:00'),
    ];
    expect(selectDue(servers, minutes).map((server) => server.name)).toEqual(['daily', 'hourly']);
    expect(selectDue([{ name: 'b', schedule: '1 4 * * *' }], minutes)).toHaveLength(1);
  });
});
