import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, inMemoryPersistence, browserSessionPersistence, setPersistence } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue } from 'firebase/database';

// Deliberately emulator-only. No production project or external host can be selected.
export async function openEmulator(role, active = () => true) {
  const ensureActive = () => { if (!active()) throw new Error('Page closed'); };
  ensureActive();
  if (!['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) throw new Error('Local browser required');
  if (role !== undefined && role !== 'tablet' && role !== 'phone') throw new Error('Invalid role');
  const projectId = 'demo-un-triste-ritorno';
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` }, role ? 'f0b-'+role : crypto.randomUUID());
  let closing;
  const close = () => closing ??= deleteApp(app);
  try {
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    await setPersistence(auth, role ? browserSessionPersistence : inMemoryPersistence);
    ensureActive();
    await auth.authStateReady();
    ensureActive();
    const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    ensureActive();
    if (!user.isAnonymous) throw new Error('Anonymous identity required');
    return {
      uid: user.uid,
      read: async path => (await get(ref(db, path))).val(),
      // A server-only read for reconciliation: SDK get() can fall back to local cache.
      // Host and namespace remain fixed to the demo emulator; no token is logged.
      readServer: async path => {
        ensureActive();
        const idToken = await user.getIdToken();
        ensureActive();
        const url = new URL('http://127.0.0.1:9000/'+path.split('/').map(encodeURIComponent).join('/')+'.json');
        url.searchParams.set('ns', projectId+'-default-rtdb');
        url.searchParams.set('auth', idToken);
        const response = await fetch(url, {cache:'no-store',signal:AbortSignal.timeout(10000)});
        ensureActive();
        if (!response.ok) throw Error(response.status===401||response.status===403?'permission_denied':'Server read failed: '+response.status);
        const value = await response.json(); ensureActive(); return value;
      },
      write: (path, value) => set(ref(db, path), value),
      update: (path, values) => update(ref(db, path), values),
      subscribe: (path, next, error) => onValue(ref(db, path), s => next(s.val()), error),
      close
    };
  } catch (error) { try { await close(); } catch (cleanupError) { console.warn('Firebase cleanup failed', cleanupError); } throw error; }
}
