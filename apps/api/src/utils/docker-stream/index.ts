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
