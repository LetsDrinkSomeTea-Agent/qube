import { describe, expect, test } from 'bun:test';
import { ServerService } from './service';

async function rejection(run: () => Promise<unknown>): Promise<{ code: number; response: string }> {
  try {
    await run();
  } catch (error) {
    return error as { code: number; response: string };
  }
  throw new Error('expected an error');
}

describe('ServerService.deploy validation', () => {
  test('a subdomain is only for web games and games with SRV records', async () => {
    const error = await rejection(() =>
      ServerService.deploy({ game: 'terraria', name: 'T', subdomain: 'terraria' })
    );
    expect(error).toMatchObject({
      code: 400,
      response: 'subdomain: only for web games and games with SRV records',
    });
  });

  test('an unknown game is a 404', async () => {
    const error = await rejection(() => ServerService.deploy({ game: 'nope', name: 'x' }));
    expect(error.code).toBe(404);
  });
});
