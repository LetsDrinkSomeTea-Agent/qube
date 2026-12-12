import { describe, expect, test } from 'bun:test';
import { MinecraftService } from './service';

const detect = (labels: Record<string, string>, image: string) =>
  MinecraftService.detectVariant({ labels, image });

describe('MinecraftService.detectVariant', () => {
  test('prefers the variant label over the image', () => {
    expect(detect({ 'qube.server.variant': 'bedrock' }, 'itzg/minecraft-server:latest')).toBe(
      'bedrock'
    );
    expect(detect({ 'qube.server.variant': 'java' }, 'itzg/minecraft-bedrock-server')).toBe('java');
  });

  test('falls back to the image name', () => {
    expect(detect({}, 'itzg/minecraft-bedrock-server:latest')).toBe('bedrock');
    expect(detect({}, 'itzg/minecraft-server:latest')).toBe('java');
  });

  test('ignores unknown label values', () => {
    expect(detect({ 'qube.server.variant': 'foo' }, 'itzg/minecraft-bedrock-server')).toBe(
      'bedrock'
    );
  });
});

describe('MinecraftService.getConsoleCommand', () => {
  test('uses rcon-cli for java and send-command for bedrock', () => {
    expect(MinecraftService.getConsoleCommand('java')).toEqual(['rcon-cli']);
    expect(MinecraftService.getConsoleCommand('bedrock')).toEqual(['send-command']);
  });
});
