import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from './firebase-applet-config.json';
import { isCapacitorNativeApp } from './utils/capacitorStudentBridge';

export const firebaseApp = initializeApp(firebaseConfig);
export { firebaseConfig };

export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInSupervisorWithGoogle() {
  const desktopBridge =
    typeof window !== 'undefined'
      ? (window as unknown as {
          istijwabiDesktop?: {
            isElectron?: boolean;
            signInWithGoogle?: () => Promise<{ idToken?: string; accessToken?: string }>;
          };
        }).istijwabiDesktop
      : undefined;

  if (desktopBridge?.isElectron && typeof desktopBridge.signInWithGoogle === 'function') {
    const tokens = await desktopBridge.signInWithGoogle();
    if (!tokens || (!tokens.idToken && !tokens.accessToken)) {
      throw new Error('تعذر استلام بيانات المصادقة من المتصفح.');
    }
    const credential = GoogleAuthProvider.credential(
      tokens.idToken || null,
      tokens.accessToken || null
    );
    return signInWithCredential(auth, credential);
  }

  return signInWithPopup(auth, googleProvider);
}

export async function signInStudentWithGoogle() {
  if (isCapacitorNativeApp()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result?.credential?.idToken;
    if (!idToken) {
      throw new Error('تعذر استلام رمز المصادقة من Google على جهاز الأندرويد.');
    }
    const credential = GoogleAuthProvider.credential(idToken);
    return signInWithCredential(auth, credential);
  }
  return signInWithPopup(auth, googleProvider);
}

export async function signOutSupervisor() {
  return signOut(auth);
}

export async function signOutStudent() {
  if (isCapacitorNativeApp()) {
    try {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut();
    } catch {
      // ignore native signOut fallback errors
    }
  }
  return signOut(auth);
}
