import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, inMemoryPersistence, setPersistence } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, set, onValue } from 'firebase/database';

// Deliberately emulator-only. No production project or external host can be selected.
export async function openEmulator() {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) throw new Error('Local browser required');
  const projectId = 'demo-un-triste-ritorno';
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` }, crypto.randomUUID());
  try {
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    await setPersistence(auth, inMemoryPersistence);
    const { user } = await signInAnonymously(auth);
    return {
      uid: user.uid,
      read: async path => (await get(ref(db, path))).val(),
      write: (path, value) => set(ref(db, path), value),
      subscribe: (path, next, error) => onValue(ref(db, path), s => next(s.val()), error),
      close: () => deleteApp(app)
    };
  } catch (error) { await deleteApp(app); throw error; }
}
