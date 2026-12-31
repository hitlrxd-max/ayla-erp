import type {SyncAdapter, SyncResult, SyncStatus} from './types';

export class LocalOnlyAdapter implements SyncAdapter {
  readonly mode = 'local-only' as const;

  async getStatus(): Promise<SyncStatus> {
    return {
      mode: 'local-only',
      configured: true,
      lastSyncAt: null,
      pendingChanges: 0,
      endpointConfigured: false,
    };
  }

  async push(): Promise<SyncResult> {
    return {
      success: true,
      mode: 'local-only',
      message: 'النظام يعمل محلياً أولاً (SQLite) — لا يوجد خادم مزامنة مفعّل حالياً.',
      timestamp: new Date().toISOString(),
      pendingChanges: 0,
    };
  }

  async pull(): Promise<SyncResult> {
    return {
      success: true,
      mode: 'local-only',
      message: 'البيانات محفوظة محلياً داخل المتصفح (IndexedDB).',
      timestamp: new Date().toISOString(),
      pendingChanges: 0,
    };
  }
}
