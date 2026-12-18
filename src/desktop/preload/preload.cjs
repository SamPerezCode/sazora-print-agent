const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sazoraAgent', {
  renameRemotePrinter: (request) =>
    ipcRenderer.invoke('remote:rename-printer', {
      printerId: request.printerId,
      name: request.name,
      expectedName: request.expectedName,
    }),
  automaticStatus: () => ipcRenderer.invoke('automatic:status'),
  startAutomatic: () => ipcRenderer.invoke('automatic:start'),
  stopAutomatic: () => ipcRenderer.invoke('automatic:stop'),
  inspectRemoteDocument: (jobId) =>
    ipcRenderer.invoke('remote:inspect-document', jobId),
  executeRemoteDocument: () => ipcRenderer.invoke('remote:execute-document'),
  readRemoteInbox: () => ipcRenderer.invoke('remote:inbox'),
  receiveRemoteDocument: () => ipcRenderer.invoke('remote:receive-document'),
  readRemoteBindingEditor: () => ipcRenderer.invoke('remote:binding-editor'),
  saveRemoteBinding: (request) =>
    ipcRenderer.invoke('remote:save-binding', {
      destination: request.destination,
      printerId: request.printerId,
      expectedPrinterId: request.expectedPrinterId,
    }),
  registerRemotePrinter: (request) =>
    ipcRenderer.invoke('remote:register-printer', {
      name: request.name,
      localQueueName: request.localQueueName,
      pdfWidth: request.pdfWidth,
      compatibilityConfirmed: request.compatibilityConfirmed,
    }),
  readRemoteConnection: () => ipcRenderer.invoke('remote:read'),
  refreshRemoteContext: () => ipcRenderer.invoke('remote:context'),
  enrollRemote: (request) =>
    ipcRenderer.invoke('remote:enroll', {
      origin: request.origin,
      name: request.name,
      enrollmentCode: request.enrollmentCode,
    }),
  saveManualVerification: (request) =>
    ipcRenderer.invoke('attempts:save-manual-verification', {
      attemptId: request.attemptId,
      observation: request.observation,
      note: request.note,
    }),
  readAssignmentEditor: () => ipcRenderer.invoke('destinations:read-editor'),
  saveDestinations: (request) =>
    ipcRenderer.invoke('destinations:save', {
      printerId: request.printerId,
      destinationIds: request.destinationIds,
      expectedRevision: request.expectedRevision,
      expectedCatalogRevision: request.expectedCatalogRevision,
    }),
  readCatalog: () => ipcRenderer.invoke('catalog:read'),
  previewCatalogImport: () => ipcRenderer.invoke('catalog:preview-import'),
  applyCatalogImport: (token) =>
    ipcRenderer.invoke('catalog:apply-import', token),
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  readConfig: () => ipcRenderer.invoke('config:read'),
  listAttempts: () => ipcRenderer.invoke('attempts:list'),
  listPilotSamples: () => ipcRenderer.invoke('pilot:list-samples'),
  registerBarraSample: () => ipcRenderer.invoke('pilot:register-barra-sample'),
  printPilotSample: (sampleId) =>
    ipcRenderer.invoke('pilot:print-sample', sampleId),
  readConfigSnapshot: () => ipcRenderer.invoke('config:read-snapshot'),

  changePrinterQueue: (request) =>
    ipcRenderer.invoke('config:change-printer-queue', {
      printerId: request.printerId,
      windowsQueueName: request.windowsQueueName,
      expectedRevision: request.expectedRevision,
    }),
});
