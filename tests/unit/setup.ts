import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { closeDB, DB_NAME } from '../../src/db/db';

// Every test starts with an empty database.
afterEach(async () => {
  await closeDB();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onblocked = () => resolve();
    req.onerror = () => reject(req.error);
  });
});
