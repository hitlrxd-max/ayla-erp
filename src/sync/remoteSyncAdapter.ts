import type {SyncAdapter, SyncResult, SyncStatus} from './types';

/**
 * Stubbed RemoteSyncAdapter ready for future API/cloud synchronization
 * without refactoring UI components or SQLite repository queries.
 */
export class RemoteSyncAdapter implements SyncAdapter {
  readonly mode = 'remote' as const;
  private endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = endpoint;
  }

  async getStatus(): Promise<SyncStatus> {
    return {
      mode: 'remote',
      configured: Boolean(this.endpoint),
      lastSyncAt: null,
      pendingChanges: 0,
      endpointConfigured: Boolean(this.endpoint),
    };
  }

  async push(): Promise<SyncResult> {
    return {
      success: false,
      mode: 'remote',
      message: 'المزامنة السحابية مهيأة معمارياً وسيتم تفعيلها عند ربط الخادم الخارجي.',
      timestamp: new Date().toISOString(),
      pendingChanges: 0,
    };
  }

  async pull(): Promise<SyncResult> {
    return {
      success: false,
      mode: 'remote',
      message: 'المزامنة السحابية غير مفعلة بعد.',
      timestamp: new Date().toISOString(),
      pendingChanges: 0,
    };
  }
}
