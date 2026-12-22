// Mock of the Firebase Auth surface used by VoltCity (test only)
const M = window.__mock;
export function getAuth() { return M.auth; }
export const browserLocalPersistence = 'local';
export async function setPersistence() {}
export async function signInWithEmailAndPassword(auth, email, pw) {
  const u = M.users[email];
  if (!u || u.pw !== pw) { const e = new Error('invalid'); e.code = 'auth/invalid-credential'; throw e; }
  M.auth.currentUser = { uid: u.uid, email }; M.fireAuth(); return { user: M.auth.currentUser };
}
export function onAuthStateChanged(auth, cb) { M.authCbs.push(cb); setTimeout(() => cb(M.auth.currentUser), 10); return () => {}; }
export async function signOut() { M.auth.currentUser = null; M.fireAuth(); }
