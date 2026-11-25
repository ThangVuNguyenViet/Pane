import { describe, expect, it } from 'vitest';
import { isForkBuild } from './forkBuild';

describe('isForkBuild', () => {
  it('reads forkBuild from the packaged build info', () => {
    expect(isForkBuild('/r', () => JSON.stringify({ forkBuild: true }))).toBe(true);
    expect(isForkBuild('/r', () => JSON.stringify({ forkBuild: false }))).toBe(false);
  });

  it('reads a missing, old or broken build info as not a fork', () => {
    expect(isForkBuild('/r', () => undefined)).toBe(false);
    expect(isForkBuild('/r', () => JSON.stringify({ version: '2.4.254' }))).toBe(false);
    expect(isForkBuild('/r', () => '{nope')).toBe(false);
  });

  it('looks in the asar first, then the unpacked app', () => {
    const asked: string[] = [];
    isForkBuild('/r', file => { asked.push(file); return undefined; });
    expect(asked).toEqual(['/r/app.asar/main/dist/buildInfo.json', '/r/app/main/dist/buildInfo.json']);
  });
});
