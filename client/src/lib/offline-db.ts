import { openDB, type IDBPDatabase } from 'idb';
import type { TransactionPayload } from '../features/transactions/api';

type QueuedPayload = TransactionPayload & { clientRequestId: string };

const DB_NAME = 'smartfinance-offline';
const STORE = 'pending-transactions';

export interface PendingTransaction {
  clientRequestId: string;
  payload: TransactionPayload;
  createdAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'clientRequestId' });
          store.createIndex('createdAt', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

/** Queues a transaction created while offline. The idempotency key is minted once. */
export async function queueTransaction(
  payload: Omit<TransactionPayload, 'clientRequestId'>,
): Promise<PendingTransaction> {
  const clientRequestId = generateUuid();
  const queued: PendingTransaction = {
    clientRequestId,
    payload: { ...payload, clientRequestId } as QueuedPayload,
    createdAt: new Date().toISOString(),
  };
  if (!hasIndexedDb()) return queued;
  const db = await getDb();
  await db.put(STORE, queued);
  window.dispatchEvent(new Event('sf:pending-changed'));
  return queued;
}

export async function listPending(): Promise<PendingTransaction[]> {
  if (!hasIndexedDb()) return [];
  const db = await getDb();
  const all = (await db.getAll(STORE)) as PendingTransaction[];
  return all.sort((x, y) => x.createdAt.localeCompare(y.createdAt)); // oldest first
}

export async function removePending(clientRequestId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await getDb();
  await db.delete(STORE, clientRequestId);
  window.dispatchEvent(new Event('sf:pending-changed'));
}

export async function pendingCount(): Promise<number> {
  if (!hasIndexedDb()) return 0;
  const db = await getDb();
  return db.count(STORE);
}
