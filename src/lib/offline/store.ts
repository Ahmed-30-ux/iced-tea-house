export type OutboxOrder = {
  localId: string;
  orderNumber: string;
  createdAt: string;
  payload: {
    customerId: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    cupName?: string | null;
    staffUserId?: string | null;
    staffName?: string | null;
    discount: number;
    paymentMethod: string;
    amountPaid: number;
    paymentStatus: string;
    status: string;
    orderType: string;
    isComplimentary: boolean;
    source: string;
    items: { productId: string; productName: string; quantity: number; unitPrice: number; costPrice: number; instructions: string }[];
  };
  synced: boolean;
  syncedAt?: string;
  error?: string;
};

const DB_NAME = "ith-offline";
const DB_VER = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("outbox")) {
        const s = db.createObjectStore("outbox", { keyPath: "localId" });
        s.createIndex("by_synced", "synced");
        s.createIndex("by_createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains("catalog")) {
        db.createObjectStore("catalog", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function put(store: string, value: any) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(value);
  await txDone(tx);
  db.close();
}
async function getAll(store: string): Promise<any[]> {
  const db = await openDb();
  const tx = db.transaction(store, "readonly");
  const req = tx.objectStore(store).getAll();
  const res = await new Promise<any[]>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return res;
}
async function del(store: string, key: string) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(key);
  await txDone(tx);
  db.close();
}

export async function queueOrder(order: OutboxOrder) {
  await put("outbox", order);
}
export async function getPendingOrders(): Promise<OutboxOrder[]> {
  const all = (await getAll("outbox")) as OutboxOrder[];
  return all.filter((o) => !o.synced).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function markOrderSynced(localId: string) {
  const all = (await getAll("outbox")) as OutboxOrder[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.synced = true; o.syncedAt = new Date().toISOString(); o.error = undefined; await put("outbox", o); }
}
export async function markOrderError(localId: string, error: string) {
  const all = (await getAll("outbox")) as OutboxOrder[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.error = error; await put("outbox", o); }
}
export async function getSyncSnapshot() {
  const pending = await getPendingOrders();
  const meta = (await getAll("meta")) as any[];
  const last = meta.find((m) => m.key === "lastSync");
  return { pending: pending.length, lastSync: (last?.value as string) || null };
}
export async function setLastSync(v: string) {
  await put("meta", { key: "lastSync", value: v });
}
export async function cacheCatalog(key: string, data: any) {
  await put("catalog", { key, data, savedAt: new Date().toISOString() });
}
export async function getCachedCatalog<T>(key: string): Promise<T | null> {
  const all = (await getAll("catalog")) as any[];
  const row = all.find((r) => r.key === key);
  return (row?.data as T) ?? null;
}
