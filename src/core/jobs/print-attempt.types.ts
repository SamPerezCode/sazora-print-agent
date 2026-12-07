import type { PrintDestination } from '../printers/printer.types.js';

export type PrintAttempt = {
  schemaVersion: 1;
  attemptId: string;
  createdAt: string;
  mode: 'LOCAL_PILOT';
  destination: PrintDestination;
  printer: {
    id: string;
    windowsQueueName: string;
    profileId: string;
  };
  document: {
    fileName: string;
    sha256: string;
  };
};

export type AttemptEvent =
  | {
      type: 'SEND_STARTED';
      occurredAt: string;
    }
  | {
      type: 'AUXILIARY_COMPLETED';
      occurredAt: string;
    }
  | {
      type: 'OUTCOME_UNKNOWN';
      occurredAt: string;
      error: string;
    }
  | {
      type: 'FAILED_BEFORE_SEND';
      occurredAt: string;
      error: string;
    };
