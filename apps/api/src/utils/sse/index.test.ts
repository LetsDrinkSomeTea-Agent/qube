import { describe, expect, test } from 'bun:test';
import { formatSseData, sseResponse, throttleLatest } from '.';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('formatSseData', () => {
  test('is one data line terminated by a blank line', () => {
    expect(formatSseData({ stage: 'done' })).toBe('data: {"stage":"done"}\n\n');
  });

  test('keeps line breaks inside the payload escaped', () => {
    expect(formatSseData({ line: 'a\nb' })).toBe('data: {"line":"a\\nb"}\n\n');
  });
});

describe('sseResponse', () => {
  test('streams the sent payloads, ends on request and cleans up once', async () => {
    let cleanups = 0;
    const timeouts: number[] = [];
    const request = new Request('http://localhost/x');
    const response = sseResponse(
      request,
      { timeout: (_request, seconds) => void timeouts.push(seconds) },
      ({ send, end }) => {
        send({ n: 1 });
        send({ n: 2 });
        queueMicrotask(end);
        return () => void cleanups++;
      }
    );

    expect(response.headers.get('content-type')).toStartWith('text/event-stream');
    expect(await response.text()).toBe('data: {"n":1}\n\ndata: {"n":2}\n\n');
    expect(cleanups).toBe(1);
    expect(timeouts).toEqual([0]);
  });

  test('runs the cleanup when the request is aborted', async () => {
    let cleanups = 0;
    const abort = new AbortController();
    const request = new Request('http://localhost/x', { signal: abort.signal });
    sseResponse(request, null, () => () => void cleanups++);

    abort.abort();
    abort.abort();
    expect(cleanups).toBe(1);
  });

  test('runs the cleanup when the client cancels the body', async () => {
    let cleanups = 0;
    const response = sseResponse(
      new Request('http://localhost/x'),
      null,
      () => () => void cleanups++
    );
    await response.body!.cancel();
    expect(cleanups).toBe(1);
  });

  test('cleans up when the source ends while opening', async () => {
    let cleanups = 0;
    const response = sseResponse(new Request('http://localhost/x'), null, ({ end }) => {
      end();
      return () => void cleanups++;
    });
    expect(await response.text()).toBe('');
    expect(cleanups).toBe(1);
  });
});

describe('throttleLatest', () => {
  test('sends the first value at once and collapses the following ones to the newest', async () => {
    const sent: number[] = [];
    const throttle = throttleLatest((value: number) => sent.push(value), 40);
    throttle.push(1);
    throttle.push(2);
    throttle.push(3);
    expect(sent).toEqual([1]);

    await sleep(80);
    expect(sent).toEqual([1, 3]);
  });

  test('flush sends the pending value immediately, cancel drops it', async () => {
    const sent: number[] = [];
    const throttle = throttleLatest((value: number) => sent.push(value), 1000);
    throttle.push(1);
    throttle.push(2);
    throttle.flush();
    expect(sent).toEqual([1, 2]);

    throttle.push(3);
    throttle.cancel();
    await sleep(10);
    expect(sent).toEqual([1, 2]);
  });
});
