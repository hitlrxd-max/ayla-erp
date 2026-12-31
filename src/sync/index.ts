import {LocalOnlyAdapter} from './localOnlyAdapter';
import {RemoteSyncAdapter} from './remoteSyncAdapter';
import type {SyncAdapter} from './types';

const remoteEndpoint = (import.meta.env.VITE_SYNC_API_URL as string | undefined)?.trim() ?? '';

export const activeSyncAdapter: SyncAdapter = remoteEndpoint
  ? new RemoteSyncAdapter(remoteEndpoint)
  : new LocalOnlyAdapter();

export type {SyncAdapter, SyncMode, SyncResult, SyncStatus} from './types';
