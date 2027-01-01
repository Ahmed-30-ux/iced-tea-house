export type OutboxOrder = {
  localId: string;
  kind?: "order";
  orderNumber: string;
  createdAt: string;
  payload: {
    customerId: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    cupName?: string | null;
    staffUserId?: string | null;
    staffName?: string | null;
    eventDayId?: string | null;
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
  syncedOrderId?: string;
  syncedOrderNumber?: string;
  error?: string;
};

export type OutboxExpense = {
  localId: string;
  kind: "expense";
  createdAt: string;
  payload: {
    eventDayId: string;
    category: string;
    description: string;
    amount: number;
    paymentMethod: string;
  };
  synced: boolean;
  syncedAt?: string;
  error?: string;
};

export type OutboxProductStatus = {
  localId: string;
  kind: "product_status";
  createdAt: string;
  payload: { productId: string; status: "ACTIVE" | "INACTIVE" };
  synced: boolean;
  syncedAt?: string;
  error?: string;
};

export type OutboxRecord = OutboxOrder | OutboxExpense | OutboxProductStatus;

export type StaffSnapshot = {
  products: {
    id: string;
    name: string;
    sellingPrice: number;
    largePrice: number | null;
    costPrice: number;
    currentStock: number;
    categoryId: string | null;
    imageUrl: string | null;
    status: string;
  }[];
  categories: { id: string; name: string }[];
  customers: { id: string; name: string; phone: string | null }[];
  staff: { id: string; name: string; role: string }[];
  settings: {
    discountOptions: number[];
    paymentMethods: string[];
    expenseCategories: string[];
    cardFeePercent: number;
  };
  cupHistory: Record<string, { count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }>;
  phoneHistory: Record<string, { name: string; count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }>;
  recentOrders: {
    id: string;
    orderNumber: string;
    customer: string;
    itemCount: number;
    items: string;
    total: number;
    paymentStatus: string;
    status: string;
    orderDate: string;
    paymentMethod: string | null;
    orderType: string;
    isComplimentary: boolean;
    repeat?: boolean;
  }[];
  drinksSoldToday: number;
  lastOrderNumber: string;
  eventDays: { id: string; eventName: string; name: string; date: string }[];
  eventAssignment: { activeLabel: string | null; closedLabel: string | null; dayId: string | null };
  pulledAt: string;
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

async function put(store: string, value: unknown) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(value);
  await txDone(tx);
  db.close();
}
async function getAll(store: string): Promise<unknown[]> {
  const db = await openDb();
  const tx = db.transaction(store, "readonly");
  const req = tx.objectStore(store).getAll();
  const res = await new Promise<unknown[]>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return res;
}

function makeLocalId(prefix: string) {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function queueOrder(order: Omit<OutboxOrder, "localId" | "kind" | "synced"> & { localId?: string }) {
  const record: OutboxOrder = {
    ...order,
    localId: order.localId || makeLocalId("ord"),
    kind: "order",
    synced: false,
  };
  await put("outbox", record);
  return record;
}
export async function getAllOutboxOrders(): Promise<OutboxOrder[]> {
  const all = (await getAll("outbox")) as OutboxRecord[];
  return all.filter((o): o is OutboxOrder => (o.kind ?? "order") === "order").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function getPendingOrders(): Promise<OutboxOrder[]> {
  const all = (await getAll("outbox")) as OutboxRecord[];
  return all
    .filter((o): o is OutboxOrder => !o.synced && (o.kind ?? "order") === "order")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function markOrderSynced(localId: string, synced?: { orderId?: string; orderNumber?: string }) {
  const all = (await getAll("outbox")) as OutboxOrder[];
  const o = all.find((x) => x.localId === localId);
  if (o) {
    o.synced = true;
    o.syncedAt = new Date().toISOString();
    o.error = undefined;
    if (synced?.orderId) o.syncedOrderId = synced.orderId;
    if (synced?.orderNumber) o.syncedOrderNumber = synced.orderNumber;
    await put("outbox", o);
  }
}
export async function markOrderError(localId: string, error: string) {
  const all = (await getAll("outbox")) as OutboxOrder[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.error = error; await put("outbox", o); }
}

export async function queueExpense(payload: OutboxExpense["payload"]) {
  const record: OutboxExpense = {
    localId: makeLocalId("exp"),
    kind: "expense",
    createdAt: new Date().toISOString(),
    payload,
    synced: false,
  };
  await put("outbox", record);
  return record;
}
export async function getPendingExpenses(): Promise<OutboxExpense[]> {
  const all = (await getAll("outbox")) as OutboxRecord[];
  return all.filter((o): o is OutboxExpense => !o.synced && o.kind === "expense").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function markExpenseSynced(localId: string) {
  const all = (await getAll("outbox")) as OutboxExpense[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.synced = true; o.syncedAt = new Date().toISOString(); o.error = undefined; await put("outbox", o); }
}
export async function markExpenseError(localId: string, error: string) {
  const all = (await getAll("outbox")) as OutboxExpense[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.error = error; await put("outbox", o); }
}

export async function queueProductStatus(payload: OutboxProductStatus["payload"]) {
  const record: OutboxProductStatus = {
    localId: makeLocalId("prd"),
    kind: "product_status",
    createdAt: new Date().toISOString(),
    payload,
    synced: false,
  };
  await put("outbox", record);
  return record;
}
export async function getPendingProductStatuses(): Promise<OutboxProductStatus[]> {
  const all = (await getAll("outbox")) as OutboxRecord[];
  return all.filter((o): o is OutboxProductStatus => !o.synced && o.kind === "product_status").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function markProductStatusSynced(localId: string) {
  const all = (await getAll("outbox")) as OutboxProductStatus[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.synced = true; o.syncedAt = new Date().toISOString(); o.error = undefined; await put("outbox", o); }
}
export async function markProductStatusError(localId: string, error: string) {
  const all = (await getAll("outbox")) as OutboxProductStatus[];
  const o = all.find((x) => x.localId === localId);
  if (o) { o.error = error; await put("outbox", o); }
}

export async function getSyncSnapshot() {
  const all = (await getAll("outbox")) as OutboxRecord[];
  const meta = (await getAll("meta")) as { key: string; value?: unknown }[];
  const last = meta.find((m) => m.key === "lastSync");
  return { pending: all.filter((o) => !o.synced).length, lastSync: (last?.value as string) || null };
}
export async function setLastSync(v: string) {
  await put("meta", { key: "lastSync", value: v });
}
export async function cacheCatalog(key: string, data: unknown) {
  await put("catalog", { key, data, savedAt: new Date().toISOString() });
}
export async function getCachedCatalog<T>(key: string): Promise<T | null> {
  const all = (await getAll("catalog")) as { key: string; data?: unknown }[];
  const row = all.find((r) => r.key === key);
  return (row?.data as T) ?? null;
}
export async function cacheStaffSnapshot(data: StaffSnapshot) {
  await cacheCatalog("staff-snapshot", data);
  await cacheCatalog("pos-catalog", {
    products: data.products.map(({ costPrice: _c, ...rest }) => rest),
    categories: data.categories,
    customers: data.customers,
    staff: data.staff,
    phoneHistory: data.phoneHistory,
    pulledAt: data.pulledAt,
  });
}
export async function getCachedStaffSnapshot(): Promise<StaffSnapshot | null> {
  return getCachedCatalog<StaffSnapshot>("staff-snapshot");
}
