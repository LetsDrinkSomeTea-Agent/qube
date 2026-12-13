import { describe, expect, test } from 'bun:test';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import tar from 'tar-stream';
import {
  InvalidArchive,
  checkArchive,
  entryProblem,
  isEntryInRoot,
  isGzip,
  planRestore,
  repackArchive,
} from './restore';

describe('planRestore', () => {
  test('the archive goes into the parent of the data path', () => {
    expect(planRestore('/root/.local/share/Terraria/Worlds')).toEqual({
      parent: '/root/.local/share/Terraria',
      root: 'Worlds',
    });
    expect(planRestore('/data')).toEqual({ parent: '/', root: 'data' });
  });

  test('ignores a trailing slash', () => {
    expect(planRestore('/config/')).toEqual({ parent: '/', root: 'config' });
  });

  test.each(['/', '', 'data', '..', '/a/..'])('rejects %p', (path) => {
    expect(() => planRestore(path)).toThrow('not a usable data path');
  });
});

describe('isEntryInRoot', () => {
  test.each(['data', 'data/', 'data/world/level.dat', './data/x', 'data//x'])(
    'accepts %p',
    (name) => {
      expect(isEntryInRoot(name, 'data')).toBe(true);
    }
  );

  test.each(['other/x', '/data/x', 'data/../../etc/passwd', '../data/x', 'database/x', '', '.'])(
    'rejects %p',
    (name) => {
      expect(isEntryInRoot(name, 'data')).toBe(false);
    }
  );
});

test('isGzip looks at the magic bytes', () => {
  expect(isGzip(gzipSync('x'))).toBe(true);
  expect(isGzip(new Uint8Array([0x75, 0x73]))).toBe(false);
  expect(isGzip(new Uint8Array())).toBe(false);
});

async function buildTar(names: string[]): Promise<Buffer> {
  const pack = tar.pack();
  for (const name of names) {
    if (name.endsWith('/')) pack.entry({ name, type: 'directory' });
    else pack.entry({ name }, 'content');
  }
  pack.finalize();
  const chunks: Buffer[] = [];
  for await (const chunk of pack) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

const stream = (data: Buffer) => Readable.from([data]);

describe('checkArchive', () => {
  test('accepts a tar with everything below the root', async () => {
    const archive = await buildTar(['data/', 'data/a.txt', 'data/sub/b.txt']);
    expect(await checkArchive(stream(archive), { root: 'data', gzip: false })).toBe(3);
  });

  test('accepts a gzipped tar', async () => {
    const archive = gzipSync(await buildTar(['data/', 'data/a.txt']));
    expect(await checkArchive(stream(archive), { root: 'data', gzip: true })).toBe(2);
  });

  test('rejects an entry outside the root', async () => {
    const archive = await buildTar(['data/a.txt', 'etc/passwd']);
    await expect(checkArchive(stream(archive), { root: 'data', gzip: false })).rejects.toThrow(
      "entry 'etc/passwd' is not inside the folder 'data'"
    );
  });

  test('rejects an archive of another server (different root folder)', async () => {
    const archive = await buildTar(['Worlds/', 'Worlds/x.wld']);
    await expect(
      checkArchive(stream(archive), { root: 'data', gzip: false })
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test('rejects data that is not a tar', async () => {
    await expect(
      checkArchive(stream(Buffer.from('hello world '.repeat(100))), { root: 'data', gzip: false })
    ).rejects.toThrow('not a valid tar archive');
  });

  test('rejects broken gzip', async () => {
    await expect(
      checkArchive(stream(Buffer.from('not gzip at all')), { root: 'data', gzip: true })
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test('rejects an empty archive', async () => {
    await expect(
      checkArchive(stream(await buildTar([])), { root: 'data', gzip: false })
    ).rejects.toThrow('empty');
  });
});

type Entry = { name: string; type?: tar.Headers['type']; linkname?: string };

async function buildTarOf(entries: Entry[]): Promise<Buffer> {
  const pack = tar.pack();
  for (const { name, type, linkname } of entries) {
    if (type === 'directory') pack.entry({ name, type });
    else if (type) pack.entry({ name, type, linkname }, undefined as never);
    else pack.entry({ name }, 'content');
  }
  pack.finalize();
  const chunks: Buffer[] = [];
  for await (const chunk of pack) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

const check = async (entries: Entry[]) =>
  checkArchive(stream(await buildTarOf(entries)), { root: 'data', gzip: false });

describe('checkArchive and links', () => {
  test('accepts a valid archive with folders, files and harmless links', async () => {
    expect(
      await check([
        { name: 'data/', type: 'directory' },
        { name: 'data/world/level.dat' },
        { name: 'data/latest', type: 'symlink', linkname: 'world/level.dat' },
        { name: 'data/world/copy.dat', type: 'link', linkname: 'data/world/level.dat' },
      ])
    ).toBe(4);
  });

  test('rejects an absolute symlink', async () => {
    await expect(check([{ name: 'data/x', type: 'symlink', linkname: '/etc' }])).rejects.toThrow(
      "link to '/etc'"
    );
  });

  test.each(['..', '../..', '../etc', 'a/../../etc', 'a/../b'])(
    'rejects the symlink target %p (no ".." at all)',
    async (linkname) => {
      await expect(
        check([{ name: 'data/sub/x', type: 'symlink', linkname }])
      ).rejects.toBeInstanceOf(InvalidArchive);
    }
  );

  test('rejects an empty symlink target', async () => {
    await expect(check([{ name: 'data/x', type: 'symlink', linkname: '' }])).rejects.toBeInstanceOf(
      InvalidArchive
    );
  });

  test('rejects a symlink in place of the root folder itself', async () => {
    await expect(
      check([{ name: 'data', type: 'symlink', linkname: 'elsewhere' }])
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test('rejects an entry whose path leads through an earlier symlink', async () => {
    await expect(
      check([{ name: 'data/x', type: 'symlink', linkname: 'sub' }, { name: 'data/x/foo' }])
    ).rejects.toThrow("'data/x/foo' lies below a link");
  });

  test('rejects the classic escape: symlink to /etc, then a file below it', async () => {
    await expect(
      check([
        { name: 'data/world/', type: 'directory' },
        { name: 'data/world/x', type: 'symlink', linkname: '/etc' },
        { name: 'data/world/x/foo' },
      ])
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test('rejects a hardlink to a path outside the root', async () => {
    await expect(
      check([{ name: 'data/passwd', type: 'link', linkname: 'etc/passwd' }])
    ).rejects.toThrow("link to 'etc/passwd'");
    await expect(
      check([{ name: 'data/passwd', type: 'link', linkname: '/etc/passwd' }])
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test('rejects a hardlink to a path below a symlink', async () => {
    await expect(
      check([
        { name: 'data/x', type: 'symlink', linkname: 'sub' },
        { name: 'data/y', type: 'link', linkname: 'data/x/foo' },
      ])
    ).rejects.toBeInstanceOf(InvalidArchive);
  });

  test.each(['character-device', 'block-device', 'fifo'] as const)('rejects a %s', async (type) => {
    await expect(check([{ name: 'data/dev', type }])).rejects.toThrow(`is a ${type}`);
  });
});

describe('entryProblem', () => {
  test('remembers links across calls', () => {
    const links = new Set<string>();
    expect(entryProblem({ name: './data/a', type: 'symlink', linkname: 'b' }, 'data', links)).toBe(
      null
    );
    expect(entryProblem({ name: 'data/a//c', type: 'file' }, 'data', links)).toContain('below');
    expect(entryProblem({ name: 'data/a', type: 'file' }, 'data', links)).toContain('below');
    expect(entryProblem({ name: 'data/b', type: 'file' }, 'data', links)).toBe(null);
  });
});

describe('repackArchive', () => {
  const build = (entries: Array<{ header: Record<string, unknown>; body?: string }>) => {
    const pack = tar.pack();
    for (const { header, body } of entries) pack.entry(header as unknown as tar.Headers, body);
    pack.finalize();
    return pack;
  };
  const read = async (archive: Readable) => {
    const extract = tar.extract();
    const seen: Array<{ name: string; type?: string | null; mode?: number; body: string }> = [];
    extract.on('entry', (header, stream, next) => {
      let body = '';
      stream.on('data', (chunk: Buffer) => (body += chunk.toString()));
      stream.on('end', () => {
        seen.push({ name: header.name, type: header.type, mode: header.mode, body });
        next();
      });
    });
    const done = new Promise((resolve, reject) => {
      extract.on('finish', resolve);
      extract.on('error', reject);
      archive.on('error', reject);
    });
    archive.pipe(extract);
    await done;
    return seen;
  };

  test('keeps valid entries with normalized names and plain modes', async () => {
    const out = await read(
      repackArchive(
        build([
          { header: { name: './world/', type: 'directory', mode: 0o4755 } },
          { header: { name: 'world//a.txt', mode: 0o6644 }, body: 'hi' },
        ]),
        { root: 'world', gzip: false }
      )
    );
    expect(out).toEqual([
      { name: 'world', type: 'directory', mode: 0o755, body: '' },
      { name: 'world/a.txt', type: 'file', mode: 0o644, body: 'hi' },
    ]);
  });

  test('fails on an entry outside the root instead of passing it on', async () => {
    const archive = repackArchive(
      build([
        { header: { name: 'world/ok.txt' }, body: 'ok' },
        { header: { name: 'world/x', type: 'symlink', linkname: '/etc' } },
      ]),
      { root: 'world', gzip: false }
    );
    const drained = new Promise((resolve, reject) => {
      archive.on('error', reject);
      archive.on('end', resolve);
      archive.on('data', () => undefined);
    });
    await expect(drained).rejects.toBeInstanceOf(InvalidArchive);
  });
});
