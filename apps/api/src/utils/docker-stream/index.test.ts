import { describe, expect, test } from 'bun:test';
import { demuxDockerStream } from '.';

function frame(type: number, text: string): Buffer {
  const payload = Buffer.from(text);
  const header = Buffer.alloc(8);
  header[0] = type;
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

describe('demuxDockerStream', () => {
  test('reads a stdout frame', () => {
    const result = demuxDockerStream(frame(1, 'hello\n'));
    expect(result).toEqual({ stdout: 'hello\n', stderr: '', combined: 'hello\n' });
  });

  test('reads a stderr frame', () => {
    const result = demuxDockerStream(frame(2, 'oops\n'));
    expect(result).toEqual({ stdout: '', stderr: 'oops\n', combined: 'oops\n' });
  });

  test('separates mixed frames and keeps the original order in combined', () => {
    const result = demuxDockerStream(
      Buffer.concat([frame(1, 'a'), frame(2, 'b'), frame(1, 'c'), frame(2, 'd')])
    );
    expect(result.stdout).toBe('ac');
    expect(result.stderr).toBe('bd');
    expect(result.combined).toBe('abcd');
  });

  test('returns empty strings for empty input', () => {
    expect(demuxDockerStream(Buffer.alloc(0))).toEqual({ stdout: '', stderr: '', combined: '' });
  });

  test('keeps the received part of a truncated last frame', () => {
    const truncated = frame(1, 'complete').subarray(0, 8 + 4);
    const result = demuxDockerStream(Buffer.concat([frame(1, 'ok;'), truncated]));
    expect(result.stdout).toBe('ok;comp');
  });

  test('ignores a truncated header', () => {
    const result = demuxDockerStream(Buffer.concat([frame(1, 'ok'), Buffer.from([1, 0, 0])]));
    expect(result.stdout).toBe('ok');
  });

  test('does not split multi-byte characters across frames', () => {
    const [first, second] = [Buffer.from([0xc3]), Buffer.from([0xa4])];
    const header = (length: number) => Buffer.from([1, 0, 0, 0, 0, 0, 0, length]);
    const result = demuxDockerStream(Buffer.concat([header(1), first, header(1), second]));
    expect(result.stdout).toBe('ä');
  });

  test('treats output without frame headers (TTY) as plain stdout', () => {
    const result = demuxDockerStream(Buffer.from('plain tty output\r\n'));
    expect(result.stdout).toBe('plain tty output\r\n');
    expect(result.stderr).toBe('');
  });
});
