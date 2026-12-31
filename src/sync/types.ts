export type SyncMode = 'local-only' | 'remote';

export interface SyncResult {
  success: boolean;
  mode: SyncMode;
  message: string;
  timestamp: string;
  pendingChanges: number;
}

export interface SyncStatus {
  mode: SyncMode;
  configured: boolean;
  lastSyncAt: string | null;
  pendingChanges: number;
  endpointConfigured: boolean;
}

export interface SyncAdapter {
  readonly mode: SyncMode;
  getStatus(): Promise<SyncStatus>;
  push(): Promise<SyncResult>;
  pull(): Promise<SyncResult>;
}
