import { StringDecoder } from 'node:string_decoder';
const FRAME_HEADER_BYTES = 8;
const STREAM_STDOUT = 1;
const STREAM_STDERR = 2;

export type DemuxedStream = {
  stdout: string;
  stderr: string;
  /** stdout and stderr in the order Docker delivered them */
  combined: string;
};

function isFrameHeader(buf: Buffer, offset: number): boolean {
  const type = buf[offset];
  return (
    buf.length - offset >= FRAME_HEADER_BYTES &&
    (type === 0 || type === STREAM_STDOUT || type === STREAM_STDERR) &&
    buf[offset + 1] === 0 &&
    buf[offset + 2] === 0 &&
    buf[offset + 3] === 0
  );
}

/**
 * Splits Docker's multiplexed stream (containers without TTY) into stdout and stderr.
 * Each frame is: 1 byte stream type, 3 zero bytes, uint32 (big endian) payload length, payload.
 * Output of containers with a TTY is not multiplexed and is returned as plain stdout.
 * A truncated last frame keeps the payload bytes that did arrive.
 */
export function demuxDockerStream(buf: Buffer): DemuxedStream {
  if (!isFrameHeader(buf, 0)) {
    const text = buf.toString('utf-8');
    return { stdout: text, stderr: '', combined: text };
  }

  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  const combined: Buffer[] = [];

  let offset = 0;
  while (isFrameHeader(buf, offset)) {
    const type = buf[offset]!;
    const payloadStart = offset + FRAME_HEADER_BYTES;
    const payloadEnd = Math.min(payloadStart + buf.readUInt32BE(offset + 4), buf.length);
    const payload = buf.subarray(payloadStart, payloadEnd);

    if (type === STREAM_STDERR) stderr.push(payload);
    else stdout.push(payload);
    combined.push(payload);
    offset = payloadEnd;
  }

  return {
    stdout: Buffer.concat(stdout).toString('utf-8'),
    stderr: Buffer.concat(stderr).toString('utf-8'),
    combined: Buffer.concat(combined).toString('utf-8'),
  };
}

export type LogLine = { stream: 'stdout' | 'stderr'; line: string };

export interface LogLineDecoder {
  /** Feeds the next chunk of the stream; returns the lines that are complete now. */
  push(chunk: Buffer): LogLine[];
  /** Returns the unfinished last line of each stream; call when the stream has ended. */
  flush(): LogLine[];
}

/**
 * Incremental counterpart of demuxDockerStream for a followed log: frames and lines may be split
 * across chunks. `tty` containers send plain text (stdout only), all others multiplexed frames.
 */
export function createLogLineDecoder(tty: boolean): LogLineDecoder {
  let pending = Buffer.alloc(0);
  const texts = {
    stdout: { decoder: new StringDecoder('utf8'), partial: '' },
    stderr: { decoder: new StringDecoder('utf8'), partial: '' },
  };

  function addText(stream: LogLine['stream'], bytes: Buffer): LogLine[] {
    const state = texts[stream];
    const lines = (state.partial + state.decoder.write(bytes)).split('\n');
    state.partial = lines.pop() ?? '';
    return lines.map((line) => ({ stream, line: line.replace(/\r$/, '') }));
  }

  return {
    push(chunk) {
      if (tty) return addText('stdout', chunk);

      pending = Buffer.concat([pending, chunk]);
      const lines: LogLine[] = [];
      while (pending.length >= FRAME_HEADER_BYTES) {
        const frameEnd = FRAME_HEADER_BYTES + pending.readUInt32BE(4);
        if (pending.length < frameEnd) break;
        const stream = pending[0] === STREAM_STDERR ? 'stderr' : 'stdout';
        lines.push(...addText(stream, pending.subarray(FRAME_HEADER_BYTES, frameEnd)));
        pending = pending.subarray(frameEnd);
      }
      return lines;
    },
    flush() {
      return (['stdout', 'stderr'] as const).flatMap((stream) => {
        const { decoder, partial } = texts[stream];
        const rest = partial + decoder.end();
        texts[stream].partial = '';
        return rest ? [{ stream, line: rest.replace(/\r$/, '') }] : [];
      });
    },
  };
}
