import type { LocalConfig } from '../../infrastructure/config/local-config-store.js';
import type {
  SaveManualVerificationRequest,
  ManualVerification,
} from '../../core/jobs/manual-verification.types.js';
import type {
  PilotSampleId,
  PilotSampleAvailability,
} from '../../infrastructure/printing/pilot-samples.js';
import type {
  AssignmentEditorModel,
  SaveDestinationsRequest,
} from '../../infrastructure/config/destination-assignment-service.js';
import type {
  CatalogSnapshot,
  CatalogPreview,
} from '../../core/printers/catalog.types.js';

import type { AttemptHistoryRow } from '../../infrastructure/storage/attempt-history.js';
import type { PilotPrintResponse } from '../../infrastructure/printing/print-pilot-sample.js';
import type { ConfigSnapshot } from '../../infrastructure/config/config-service.js';

export type InstalledPrinter = {
  name: string;
  deviceId: string;
};

export type ListPrintersResponse =
  | {
      ok: true;
      printers: InstalledPrinter[];
      queriedAt: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ReadConfigResponse =
  | {
      ok: true;
      config: LocalConfig;
      queriedAt: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ListAttemptsResponse =
  | {
      ok: true;
      attempts: AttemptHistoryRow[];
      queriedAt: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ChangePrinterQueueRequest = {
  printerId: string;
  windowsQueueName: string;
  expectedRevision: string;
};

export type ReadConfigSnapshotResponse =
  | {
      ok: true;
      snapshot: ConfigSnapshot;
    }
  | {
      ok: false;
      error: string;
    };

export type ChangePrinterQueueResponse =
  | {
      ok: true;
      cancelled: true;
    }
  | {
      ok: true;
      changed: boolean;
      snapshot: ConfigSnapshot;
    }
  | {
      ok: false;
      error: string;
    };

declare global {
  interface Window {
    sazoraAgent?: {
      renameRemotePrinter: (request: {
        printerId: string;
        name: string;
        expectedName: string;
      }) => Promise<
        | {
            ok: true;
            printer: {
              printerId: string;
              name: string;
              localQueueName: string;
            };
          }
        | { ok: false; error: string }
      >;
      automaticStatus: () => Promise<AutomaticResponse>;
      startAutomatic: () => Promise<AutomaticResponse>;
      stopAutomatic: () => Promise<AutomaticResponse>;
      inspectRemoteDocument: (
        jobId: string,
      ) => Promise<
        | { ok: true; inspection: RemoteInspection }
        | { ok: false; error: string }
      >;
      executeRemoteDocument: () => Promise<RemoteInboxResponse>;
      readRemoteInbox: () => Promise<RemoteInboxResponse>;
      receiveRemoteDocument: () => Promise<RemoteInboxResponse>;
      readRemoteBindingEditor: () => Promise<
        | {
            ok: true;
            model: {
              connection: RemoteConnection;
              pending: { agentId: string; body: RemoteBindingRequest } | null;
            };
          }
        | { ok: false; error: string }
      >;
      saveRemoteBinding: (request: RemoteBindingRequest) => Promise<
        | {
            ok: true;
            result: {
              status: 'SAVED' | 'RECONCILED' | 'UNCERTAIN';
              printerId: string | null;
              connection?: RemoteConnection;
              message: string;
            };
          }
        | { ok: false; error: string; code?: string }
      >;
      registerRemotePrinter: (request: {
        name: string;
        localQueueName: string;
        pdfWidth: number;
        compatibilityConfirmed: boolean;
      }) => Promise<
        | {
            ok: true;
            printer: {
              printerId: string;
              name: string;
              localQueueName: string;
            };
          }
        | { ok: false; error: string }
      >;
      readRemoteConnection: () => Promise<RemoteResponse>;
      refreshRemoteContext: () => Promise<RemoteResponse>;
      enrollRemote: (request: {
        origin: string;
        name: string;
        enrollmentCode: string;
      }) => Promise<RemoteResponse>;
      saveManualVerification: (
        request: SaveManualVerificationRequest,
      ) => Promise<
        | { ok: true; cancelled: true }
        | { ok: true; verification: ManualVerification }
        | { ok: false; error: string }
      >;
      readAssignmentEditor: () => Promise<
        | { ok: true; model: AssignmentEditorModel }
        | { ok: false; error: string }
      >;
      saveDestinations: (
        request: SaveDestinationsRequest,
      ) => Promise<
        | { ok: true; cancelled: true }
        | { ok: true; changed: boolean; model: AssignmentEditorModel }
        | { ok: false; error: string }
      >;
      readCatalog: () => Promise<
        { ok: true; snapshot: CatalogSnapshot } | { ok: false; error: string }
      >;
      previewCatalogImport: () => Promise<
        | { ok: true; cancelled: true }
        | { ok: true; token: string; preview: CatalogPreview }
        | { ok: false; error: string }
      >;
      applyCatalogImport: (
        token: string,
      ) => Promise<
        | { ok: true; cancelled: true }
        | { ok: true; snapshot: CatalogSnapshot }
        | { ok: false; error: string }
      >;
      listPrinters: () => Promise<ListPrintersResponse>;
      readConfig: () => Promise<ReadConfigResponse>;
      listAttempts: () => Promise<ListAttemptsResponse>;
      listPilotSamples: () => Promise<
        | { ok: true; samples: PilotSampleAvailability[] }
        | { ok: false; error: string }
      >;
      registerBarraSample: () => Promise<
        | { ok: true; cancelled: true }
        | { ok: true; samples: PilotSampleAvailability[] }
        | { ok: false; error: string }
      >;
      printPilotSample: (
        sampleId: PilotSampleId,
      ) => Promise<
        { ok: true; result: PilotPrintResponse } | { ok: false; error: string }
      >;
      readConfigSnapshot: () => Promise<ReadConfigSnapshotResponse>;

      changePrinterQueue: (
        request: ChangePrinterQueueRequest,
      ) => Promise<ChangePrinterQueueResponse>;
    };
  }
}

export type RemoteDestination = {
  kind: string;
  preparationAreaId?: string;
  name?: string;
};
export type RemoteInbox = {
  requiresReview?: boolean;
  reportPending?: boolean;
  status: string;
  message: string;
  job?: {
    jobId: string;
    destination: string;
    sourceType: string;
    queueName: string;
    pdfWidth: number;
    pages?: number;
    state: string;
    originalJobId: string | null;
    expiresAt: string;
  };
};
export type AutomaticStatus = {
  enabled: boolean;
  inFlight: boolean;
  phase: string;
  message: string;
  lastCheckAt: string | null;
  inbox: RemoteInbox | null;
};
export type AutomaticResponse =
  { ok: true; automatic: AutomaticStatus } | { ok: false; error: string };
export type RemoteInboxResponse =
  { ok: true; inbox: RemoteInbox } | { ok: false; error: string };
export type RemoteInspection = {
  jobId: string;
  state: string;
  localStatus: string | null;
  hasLocalIntent: boolean;
  activeAttemptId: string | null;
  auxiliaryStatus: string | null;
  spoolerStatus: string | null;
  physicalStatus: string | null;
  requiresReview: boolean;
  queueName?: string;
  pdfWidth?: number;
  byteLength?: number;
  sha256?: string;
};
export type RemoteBindingRequest = {
  destination: RemoteDestination;
  printerId: string | null;
  expectedPrinterId: string | null;
};
export type RemoteConnection = {
  origin: string;
  name: string;
  installationId: string;
  agentId: string;
  businessId: string;
  locationId: string;
  status: string;
  context: null | {
    queriedAt: string;
    destinations: RemoteDestination[];
    printers: {
      printerId: string;
      name: string;
      localQueueName: string;
      isActive: boolean;
    }[];
    bindings: { printerId: string; destination: RemoteDestination }[];
  };
};
export type RemoteResponse =
  { ok: true; connection: RemoteConnection } | { ok: false; error: string };
