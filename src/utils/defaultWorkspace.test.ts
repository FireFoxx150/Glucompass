import { describe, expect, it } from 'vitest';
import { createDefaultWorkspaces } from './defaultWorkspace';

describe('createDefaultWorkspaces', () => {
  it('starts with one patient and no readings, devices or sample data', () => {
    const [only, ...rest] = createDefaultWorkspaces();
    expect(rest).toHaveLength(0);
    expect(only.entries).toEqual([]);
    expect(only.syncedDevices).toEqual([]);
    expect(only.profile.nhsNumber).toBe('');
  });
});
