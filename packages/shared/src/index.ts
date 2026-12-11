import { z } from 'zod';

export const IpcChannels = {
  appGetVersion: 'app:get-version',
  patientGet: 'patient:get',
  patientList: 'patient:list',
  patientCreate: 'patient:create',
  patientUpdate: 'patient:update',
  patientDelete: 'patient:delete',
  imageGet: 'image:get',
  imageUpload: 'image:upload',
  imageDelete: 'image:delete',
} as const;

export const permissionTable = {
  admin: ['patient:*', 'image:*', 'settings:*'],
  doctor: ['patient:read', 'patient:write', 'image:read', 'image:write'],
  nurse: ['patient:read', 'image:read'],
  auditor: ['patient:read', 'image:read'],
} as const;

export type PermissionRole = keyof typeof permissionTable;
export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels];

export const PatientIdSchema = z.string().uuid();
export type PatientId = z.infer<typeof PatientIdSchema>;
