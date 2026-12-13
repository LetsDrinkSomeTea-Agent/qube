import { describe, expect, test } from 'bun:test';
import { createLogLineDecoder, demuxDockerStream } from '.';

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

describe('createLogLineDecoder', () => {
  test('splits frames into lines per stream', () => {
    const decoder = createLogLineDecoder(false);
    const lines = decoder.push(Buffer.concat([frame(1, 'a\nb\n'), frame(2, 'err\r\n')]));
    expect(lines).toEqual([
      { stream: 'stdout', line: 'a' },
      { stream: 'stdout', line: 'b' },
      { stream: 'stderr', line: 'err' },
    ]);
  });

  test('joins frames and lines that are split across chunks', () => {
    const decoder = createLogLineDecoder(false);
    const bytes = Buffer.concat([frame(1, 'hel'), frame(1, 'lo\nwor'), frame(1, 'ld\n')]);
    const lines = [...bytes].flatMap((byte) => decoder.push(Buffer.from([byte])));
    expect(lines.map((l) => l.line)).toEqual(['hello', 'world']);
  });

  test('keeps a multi-byte character that is cut in the middle', () => {
    const decoder = createLogLineDecoder(false);
    const euro = Buffer.from('€\n');
    const lines = [
      ...decoder.push(frame(1, '')),
      ...decoder.push(
        Buffer.concat([Buffer.from([1, 0, 0, 0, 0, 0, 0, euro.length]), euro.subarray(0, 1)])
      ),
      ...decoder.push(euro.subarray(1)),
    ];
    expect(lines).toEqual([{ stream: 'stdout', line: '€' }]);
  });

  test('flush returns the unfinished last line', () => {
    const decoder = createLogLineDecoder(false);
    expect(decoder.push(frame(1, 'done\nprompt> '))).toEqual([{ stream: 'stdout', line: 'done' }]);
    expect(decoder.flush()).toEqual([{ stream: 'stdout', line: 'prompt> ' }]);
    expect(decoder.flush()).toEqual([]);
  });

  test('a TTY stream is plain stdout text', () => {
    const decoder = createLogLineDecoder(true);
    expect(decoder.push(Buffer.from('one\r\ntw'))).toEqual([{ stream: 'stdout', line: 'one' }]);
    expect(decoder.push(Buffer.from('o\n'))).toEqual([{ stream: 'stdout', line: 'two' }]);
  });
});
