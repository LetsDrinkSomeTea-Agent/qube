import { describe, expect, test } from 'bun:test';
import {
  describeSteps,
  EMPTY_TRACKER,
  isJobFinished,
  nextPercent,
  parseJobEvent,
  pipelineStages,
  trackJob,
  visibleJobs,
} from './deploy-progress';
import type { DeployJob } from '@/types/deploy';

const MB = 1024 * 1024;

describe('pipelineStages', () => {
  test('zeigt Starting nur, wenn der Server starten soll', () => {
    expect(pipelineStages(true)).toEqual(['queued', 'pulling', 'creating', 'starting', 'done']);
    expect(pipelineStages(false)).toEqual(['queued', 'pulling', 'creating', 'done']);
  });
});

describe('pipelineStages beim Ändern der Einstellungen', () => {
  test('stoppt den alten Server nach dem Laden des Images', () => {
    expect(pipelineStages(true, 'update')).toEqual([
      'queued',
      'pulling',
      'stopping',
      'creating',
      'starting',
      'done',
    ]);
  });

  test('startet nur, wenn der Server vorher lief', () => {
    expect(pipelineStages(false, 'update')).not.toContain('starting');
  });
});

describe('describeSteps', () => {
  const stages = pipelineStages(true);
  const states = (steps: ReturnType<typeof describeSteps>) => steps.map((step) => step.state);

  test('markiert frühere Schritte als erledigt und den aktuellen als aktiv', () => {
    expect(states(describeSteps(stages, 'creating', null))).toEqual([
      'complete',
      'complete',
      'active',
      'pending',
      'pending',
    ]);
  });

  test('übersprungenes Pulling (Image vorhanden) gilt als erledigt', () => {
    expect(states(describeSteps(stages, 'creating', 'queued'))[1]).toBe('complete');
  });

  test('done: alles erledigt', () => {
    expect(states(describeSteps(stages, 'done', 'starting')).every((s) => s === 'complete')).toBe(
      true
    );
  });

  test('error: die zuletzt gesehene Stufe ist fehlgeschlagen', () => {
    expect(states(describeSteps(stages, 'error', 'pulling'))).toEqual([
      'complete',
      'failed',
      'pending',
      'pending',
      'pending',
    ]);
  });

  test('error ohne bekannte Vorstufe trifft den ersten Schritt', () => {
    expect(states(describeSteps(stages, 'error', null))[0]).toBe('failed');
  });

  test('trägt die Beschriftungen', () => {
    expect(describeSteps(stages, 'queued', null).map((step) => step.label)).toEqual([
      'Queued',
      'Downloading image',
      'Creating',
      'Starting',
      'Done',
    ]);
  });
});

describe('nextPercent', () => {
  test('unbestimmt, solange kein belastbarer Gesamtwert da ist', () => {
    expect(nextPercent(null, undefined)).toBeNull();
    expect(nextPercent(null, { current: 1 * MB, total: 2 * MB })).toBeNull();
  });

  test('berechnet den Anteil', () => {
    expect(nextPercent(null, { current: 100 * MB, total: 400 * MB })).toBe(25);
  });

  test('springt nie zurück, wenn total wächst', () => {
    const first = nextPercent(null, { current: 100 * MB, total: 100 * MB });
    expect(first).toBe(100);
    expect(nextPercent(first, { current: 100 * MB, total: 336 * MB })).toBe(100);
    const half = nextPercent(null, { current: 50 * MB, total: 100 * MB });
    expect(nextPercent(half, { current: 60 * MB, total: 300 * MB })).toBe(50);
    expect(nextPercent(half, { current: 90 * MB, total: 100 * MB })).toBe(90);
  });

  test('behält den letzten Wert ohne neuen Fortschritt', () => {
    expect(nextPercent(42, undefined)).toBe(42);
  });

  test('begrenzt auf 0–100', () => {
    expect(nextPercent(null, { current: 500 * MB, total: 100 * MB })).toBe(100);
  });
});

describe('isJobFinished', () => {
  test('done und error beenden den Job', () => {
    expect(isJobFinished({ stage: 'done' })).toBe(true);
    expect(isJobFinished({ stage: 'error' })).toBe(true);
    expect(isJobFinished({ stage: 'pulling' })).toBe(false);
  });
});

const job = (patch: Partial<DeployJob>): DeployJob => ({
  id: 'j1',
  game: 'scribblers',
  name: 'Test',
  stage: 'queued',
  startedAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...patch,
});

describe('trackJob', () => {
  test('merkt die letzte Stufe vor einem Fehler', () => {
    const pulling = trackJob(EMPTY_TRACKER, job({ stage: 'pulling' }));
    const failed = trackJob(pulling, job({ stage: 'error', error: 'boom' }));
    expect(failed.lastStage).toBe('pulling');
    expect(failed.job?.error).toBe('boom');
  });

  test('Prozent bleibt über Ereignisse monoton', () => {
    const a = trackJob(
      EMPTY_TRACKER,
      job({ stage: 'pulling', progress: { current: 90 * MB, total: 100 * MB } })
    );
    const b = trackJob(
      a,
      job({ stage: 'pulling', progress: { current: 100 * MB, total: 336 * MB } })
    );
    expect(a.percent).toBe(90);
    expect(b.percent).toBe(90);
  });
});

describe('parseJobEvent', () => {
  test('liest einen Job', () => {
    expect(parseJobEvent(JSON.stringify(job({ stage: 'creating' })))?.stage).toBe('creating');
  });

  test('ignoriert Ungültiges', () => {
    expect(parseJobEvent('nope')).toBeNull();
    expect(parseJobEvent('{"id":"x","stage":"weird"}')).toBeNull();
    expect(parseJobEvent('42')).toBeNull();
  });
});

describe('visibleJobs', () => {
  test('blendet erfolgreich beendete Jobs aus, Fehler bleiben', () => {
    const jobs = [
      job({ id: 'a', stage: 'done' }),
      job({ id: 'b', stage: 'error' }),
      job({ id: 'c', stage: 'pulling' }),
    ];
    expect(visibleJobs(jobs).map((j) => j.id)).toEqual(['b', 'c']);
  });
});
