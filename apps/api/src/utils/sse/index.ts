const KEEPALIVE_INTERVAL_MS = 15_000;
const SSE_KEEPALIVE = ': keepalive\n\n';

/** One Server-Sent Event: the payload as a single JSON line (JSON never contains a raw newline). */
export function formatSseData(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

/** What the source of an SSE response can do. */
export interface SseSink {
  send(payload: unknown): void;
  /** Ends the response after the payloads sent so far. */
  end(): void;
}

/** The server's per-request idle timeout switch (Bun's `server.timeout`), as far as we use it. */
export interface IdleTimeoutControl {
  timeout(request: Request, seconds: number): void;
}

/**
 * `text/event-stream` response. `open` starts the source and returns its cleanup function; the
 * cleanup runs exactly once, whether the source ends, the client disconnects or the request is
 * aborted. A keepalive comment goes out every 15 s so proxies keep the connection.
 */
export function sseResponse(
  request: Request,
  server: IdleTimeoutControl | null,
  open: (sink: SseSink) => () => void
): Response {
  // Bun closes connections that are silent for 10 s by default, which is shorter than our keepalive.
  server?.timeout(request, 0);

  const encoder = new TextEncoder();
  let finish = () => {};

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let finished = false;
      const keepalive = setInterval(
        () => controller.enqueue(encoder.encode(SSE_KEEPALIVE)),
        KEEPALIVE_INTERVAL_MS
      );
      let cleanup = () => {};

      finish = () => {
        if (finished) return;
        finished = true;
        clearInterval(keepalive);
        request.signal.removeEventListener('abort', finish);
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      };

      request.signal.addEventListener('abort', finish);
      cleanup = open({
        send: (payload) => {
          if (!finished) controller.enqueue(encoder.encode(formatSseData(payload)));
        },
        end: () => finish(),
      });
      // The source may have ended while opening, before `cleanup` was assigned.
      if (finished) cleanup();
      // The client may already be gone: an abort that happened earlier is not signalled again.
      else if (request.signal.aborted) finish();
    },
    cancel: () => finish(),
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
}

/**
 * Passes the latest value on at most once per `intervalMs`: the first one immediately, the
 * following ones are collapsed to the newest. `flush` sends the pending value now.
 */
export function throttleLatest<T>(send: (value: T) => void, intervalMs: number) {
  let lastSentAt = Number.NEGATIVE_INFINITY;
  let pending: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const { value } = pending;
    pending = null;
    lastSentAt = Date.now();
    send(value);
  };

  return {
    push(value: T) {
      pending = { value };
      const wait = lastSentAt + intervalMs - Date.now();
      if (wait <= 0) flush();
      else timer ??= setTimeout(flush, wait);
    },
    flush,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
    },
  };
}
