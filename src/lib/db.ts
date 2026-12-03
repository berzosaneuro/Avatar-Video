import type { Quality } from "./audio";

/** Almacén local (IndexedDB). Las grabaciones no salen de este dispositivo. */

export interface Take {
  id: string;
  promptId: string;
  text: string;
  wav: ArrayBuffer;
  durationSec: number;
  quality: Quality;
  createdAt: number;
}

const DB_NAME = "clon-digital";
const STORE = "takes";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listTakes(): Promise<Take[]> {
  const db = await open();
  const all = await wrap(db.transaction(STORE).objectStore(STORE).getAll() as IDBRequest<Take[]>);
  db.close();
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveTake(take: Take): Promise<void> {
  const db = await open();
  await wrap(db.transaction(STORE, "readwrite").objectStore(STORE).put(take));
  db.close();
}

export async function removeTake(id: string): Promise<void> {
  const db = await open();
  await wrap(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
  db.close();
}
