import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, setPersistence, browserLocalPersistence, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getDatabase, ref, get, onValue, push, set } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js';
import { firebaseConfig } from '../firebase-config.js';

const invalid = !firebaseConfig?.apiKey || firebaseConfig.apiKey.includes('PASTE_') || !firebaseConfig?.databaseURL || firebaseConfig.databaseURL.includes('YOUR_');
if (invalid) throw new Error('ยังไม่ได้ตั้งค่า website/firebase-config.js');
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export const api = { ref, get, onValue, push, set, signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence };
