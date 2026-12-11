import { describe, expect, it } from 'vitest';
import { IpcChannels, PatientIdSchema, permissionTable } from './index';

describe('shared contracts', () => {
  it('uses a typed patient IPC channel', () => {
    expect(IpcChannels.patientGet).toBe('patient:get');
  });

  it('validates patient UUIDs', () => {
    expect(PatientIdSchema.safeParse('ac74fe8d-6f2e-4a70-b6b8-53a4fc45a2ef').success).toBe(true);
    expect(PatientIdSchema.safeParse('not-a-uuid').success).toBe(false);
  });

  it('defines permissions for every role', () => {
    expect(Object.keys(permissionTable)).toEqual(['admin', 'doctor', 'nurse', 'auditor']);
  });
});
