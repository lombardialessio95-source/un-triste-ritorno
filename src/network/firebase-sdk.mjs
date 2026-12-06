import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, inMemoryPersistence, browserSessionPersistence, setPersistence } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue } from 'firebase/database';

// Deliberately emulator-only. No production project or external host can be selected.
export async function openEmulator(role)  {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) throw new Error('Local browser required');
  if (role !== undefined && role !== 'tablet' && role !== 'phone') throw new Error('Invalid role');
  const projectId = 'demo-un-triste-ritorno';
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` }, role ? 'f0b-'+role : crypto.randomUUID());
  try {
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    await setPersistence(auth, role ? browserSessionPersistence : inMemoryPersistence);
    await auth.authStateReady();
    const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    if (!user.isAnonymous) throw new Error('Anonymous identity required');
    return {
      uid: user.uid,
      read: async path => (await get(ref(db, path))).val(),
      write: (path, value) => set(ref(db, path), value),
      update: (path, values) => update(ref(db, path), values),
      subscribe: (path, next, error) => onValue(ref(db, path), s => next(s.val()), error),
      close: () => deleteApp(app)
    };
  } catch (error) { await deleteApp(app); throw error; }
}
