import { posix } from 'node:path';
import { createGunzip } from 'node:zlib';
import type { Readable } from 'node:stream';
import tar from 'tar-stream';

/**
 * A data path `/a/b/world` is archived as a tar whose entries all start with `world/` (that is how
 * Docker's archive API works). Restoring puts such an archive into the parent `/a/b`.
 */
export interface RestorePlan {
  /** Folder the archive is extracted into. */
  parent: string;
  /** The one top-level name every entry must have. */
  root: string;
}

export function planRestore(dataPath: string): RestorePlan {
  const clean = posix.normalize(dataPath).replace(/\/+$/, '');
  const root = posix.basename(clean);
  if (!posix.isAbsolute(clean) || root === '' || root === '..') {
    throw new Error(`'${dataPath}' is not a usable data path`);
  }
  return { parent: posix.dirname(clean), root };
}

/** Whether a tar entry lies inside the root folder (no absolute path, no `..`, no other top level). */
export function isEntryInRoot(entryName: string, root: string): boolean {
  if (entryName.startsWith('/')) return false;
  const segments = entryName.split('/').filter((segment) => segment !== '' && segment !== '.');
  return segments[0] === root && !segments.includes('..');
}

/** The parts of a tar header the checks need. */
export interface EntryHeader {
  name: string;
  type?: string | null;
  linkname?: string | null;
}

/** Path without empty and `.` segments, so that two spellings of one path compare equal. */
const normalizedPath = (name: string): string =>
  name
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.')
    .join('/');

/** Whether `path` is one of `links` or lies below one (a write there would follow the link). */
function passesThroughLink(path: string, links: ReadonlySet<string>): boolean {
  const segments = path.split('/');
  return segments.some((_, index) => links.has(segments.slice(0, index + 1).join('/')));
}

/**
 * Why a tar entry must not be restored, or null when it is fine. `links` holds the (normalized)
 * paths of the links seen earlier in the archive; a safe link is added to it.
 *
 * Only files and folders are restored; devices, FIFOs and the like are refused. Links are rare in
 * game data, so the rules are strict instead of resolving them: a symlink must be relative, may
 * only point downwards (no `..` at all) and stay inside the root; a hardlink must point to an
 * archive path inside the root. No entry may lie below a link (that is how `world/x -> /etc` plus
 * `world/x/foo` would write outside the data folder).
 */
export function entryProblem(header: EntryHeader, root: string, links: Set<string>): string | null {
  const { name } = header;
  if (!isEntryInRoot(name, root)) return `entry '${name}' is not inside the folder '${root}'`;
  const path = normalizedPath(name);
  if (passesThroughLink(path, links)) return `entry '${name}' lies below a link`;

  const type = header.type ?? 'file';
  if (type === 'file' || type === 'directory') return null;
  if (type !== 'symlink' && type !== 'link') {
    return `entry '${name}' is a ${type}; only files, folders and plain links can be restored`;
  }

  const target = header.linkname ?? '';
  const safe =
    type === 'symlink'
      ? isRelativeDownwardPath(target) &&
        isEntryInRoot(posix.join(posix.dirname(path), target), root)
      : isEntryInRoot(target, root) && !passesThroughLink(normalizedPath(target), links);
  if (!safe) return `entry '${name}' is a link to '${target}', which is not allowed`;
  links.add(path);
  return null;
}

const isRelativeDownwardPath = (target: string): boolean =>
  target !== '' && !target.startsWith('/') && !target.split('/').includes('..');

const GZIP_MAGIC = [0x1f, 0x8b];

export const isGzip = (firstBytes: Uint8Array): boolean =>
  GZIP_MAGIC.every((byte, index) => firstBytes[index] === byte);

/** Thrown when an archive cannot be restored; the message tells why. */
export class InvalidArchive extends Error {}

/**
 * Reads the whole archive once and checks that it is a tar (optionally gzipped) in which every
 * entry is a safe file, folder or link inside `root` (see entryProblem). Nothing is extracted. Returns the number of entries.
 */
export async function checkArchive(
  source: Readable,
  options: { root: string; gzip: boolean }
): Promise<number> {
  const extract = tar.extract();
  let entries = 0;
  const links = new Set<string>();
  extract.on('entry', (header, stream, next) => {
    entries++;
    // A failing archive destroys this entry stream, too; the error is reported through `extract`.
    stream.on('error', () => undefined);
    const problem = entryProblem(header, options.root, links);
    if (problem) {
      next(new InvalidArchive(problem));
      return;
    }
    stream.on('end', next);
    stream.resume();
  });

  const finished = new Promise<void>((resolve, reject) => {
    extract.on('finish', resolve);
    extract.on('error', reject);
    source.on('error', reject);
  });
  const input = options.gzip ? source.pipe(createGunzip()) : source;
  if (options.gzip) input.on('error', (error) => extract.destroy(error));
  input.pipe(extract);

  try {
    await finished;
  } catch (error) {
    source.destroy();
    if (error instanceof InvalidArchive) throw error;
    throw new InvalidArchive(`not a valid tar archive (${(error as Error).message})`);
  }
  if (entries === 0) throw new InvalidArchive('the archive is empty');
  return entries;
}

/**
 * Re-packs a checked archive: only files, folders and links that pass entryProblem, with
 * normalized names and plain headers (no pax/global headers, no user/group names, no special mode
 * bits). Docker extracts this copy, never the uploaded bytes – so Docker's tar parser cannot read
 * the archive differently from the check. Fails (destroying the output) on the first bad entry.
 */
export function repackArchive(
  source: Readable,
  options: { root: string; gzip: boolean }
): Readable {
  const extract = tar.extract();
  const pack = tar.pack();
  const links = new Set<string>();
  const fail = (error: Error) => {
    source.destroy();
    extract.destroy();
    pack.destroy(error);
  };

  extract.on('entry', (header, stream, next) => {
    stream.on('error', () => undefined);
    const problem = entryProblem(header, options.root, links);
    if (problem) {
      fail(new InvalidArchive(problem));
      return;
    }
    const type = header.type ?? 'file';
    const clean = {
      name: normalizedPath(header.name),
      type,
      mode: (header.mode ?? (type === 'directory' ? 0o755 : 0o644)) & 0o777,
      uid: header.uid ?? 0,
      gid: header.gid ?? 0,
      mtime: header.mtime,
      ...(type === 'symlink' ? { linkname: header.linkname ?? '' } : {}),
      ...(type === 'link' ? { linkname: normalizedPath(header.linkname ?? '') } : {}),
    };
    if (type === 'file') {
      const entry = pack.entry({ ...clean, size: header.size ?? 0 }, (error) =>
        error ? fail(error) : next()
      );
      stream.pipe(entry);
    } else {
      pack.entry(clean, (error) => (error ? fail(error) : undefined));
      stream.on('end', next);
      stream.resume();
    }
  });
  extract.on('finish', () => pack.finalize());
  extract.on('error', (error) => fail(error));
  source.on('error', (error) => fail(error));

  const input = options.gzip ? source.pipe(createGunzip()) : source;
  if (options.gzip) input.on('error', (error) => fail(error));
  input.pipe(extract);
  return pack;
}
