import type { IpcMain } from 'electron';
import { describe, expect, it } from 'vitest';
import { PaneCommandRegistry } from '../daemon/commandRegistry';
import { registerProfileHandlers } from './profiles';
import type { AppServices } from './types';

function registryWith(profilesEnabled: boolean | undefined): PaneCommandRegistry {
  const registry = new PaneCommandRegistry();
  const serviceFixture = { configManager: { getConfig: () => ({ profilesEnabled }) } };
  // SAFETY: The fixture supplies the only AppServices member the off check reads, and every case stops there.
  const services = serviceFixture as AppServices;
  const ipcMain = { handle: () => undefined };
  // SAFETY: The IpcMain stub only has to accept the channel bindings; the tests invoke the registry directly.
  registerProfileHandlers(ipcMain as IpcMain, services, registry);
  return registry;
}

describe('runpane profiles while Profiles is off', () => {
  it.each(['runpane:profiles:list', 'runpane:profiles:show', 'runpane:profiles:launch'])('%s says Profiles is off and how to turn it on', async (channel) => {
    await expect(registryWith(undefined).invoke(channel, [{ name: 'greenfield', prompt: 'x' }])).rejects.toMatchObject({
      code: 'PROFILES_OFF',
      next: expect.stringContaining('Settings › Advanced › Profiles'),
    });
  });

  it('launching from the app is refused the same way', async () => {
    const response = await registryWith(false).invoke('profiles:launch', [{ profile: 'greenfield', repoId: 1, prompt: 'x' }]);
    expect(response).toMatchObject({ success: false, error: expect.stringContaining('Profiles is off') });
  });

  it('still stops a run while Profiles is off, so a run already started can be ended', async () => {
    await expect(registryWith(false).invoke('runpane:profiles:stop', [{ runId: 'run-1' }])).rejects.toMatchObject({ code: 'PROFILE_RUNNER_NOT_READY' });
    expect(await registryWith(false).invoke('profiles:stop', ['run-1'])).toMatchObject({ success: false });
  });

  it('refuses a stop without a run id', async () => {
    await expect(registryWith(true).invoke('runpane:profiles:stop', [{}])).rejects.toThrow();
  });

  it('still lists runs, so a run already started can be followed', async () => {
    // No runner has started in this test, so reaching it proves the off gate let the call through.
    await expect(registryWith(false).invoke('runpane:profiles:runs', [])).rejects.toMatchObject({ code: 'PROFILE_RUNNER_NOT_READY' });
  });
});

describe('launching while Profiles is on', () => {
  it('gets past the gate to the profile runner', async () => {
    // No runner has started in this test, so its refusal proves the gate let the launch through.
    const response = await registryWith(true).invoke('profiles:launch', [{ profile: 'greenfield', repoId: 1, prompt: 'x' }]);
    expect(response).toMatchObject({ success: false, error: expect.stringContaining('has not started its profile runner') });
  });
});
