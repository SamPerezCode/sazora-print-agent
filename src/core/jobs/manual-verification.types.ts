export type ManualObservation = 'CONFIRMED_OK' | 'PRINTED_WITH_ISSUES' | 'NOT_CONFIRMED';

export type ManualVerification = {
  schemaVersion: 1;
  attemptId: string;
  source: 'MANUAL_USER';
  observation: ManualObservation;
  note: string;
  recordedAt: string;
};

export type SaveManualVerificationRequest = {
  attemptId: string;
  observation: ManualObservation;
  note: string;
};

export const observationLabels: Record<ManualObservation, string> = {
  CONFIRMED_OK: 'Salió correctamente',
  PRINTED_WITH_ISSUES: 'Salió con problemas',
  NOT_CONFIRMED: 'No pude confirmarlo',
};
