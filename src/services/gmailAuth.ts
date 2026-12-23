import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, gmailGoogleProvider } from '../lib/firebase';

let isSigningIn = false;
// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;

export const initGmailAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedGmailAccessToken) {
        onAuthSuccess?.(user, cachedGmailAccessToken);
      } else if (!isSigningIn) {
        cachedGmailAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedGmailAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const signInWithGoogleForGmail = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, gmailGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in completed, but no Gmail access token was returned.');
    }
    cachedGmailAccessToken = credential.accessToken;
    return {
      user: result.user,
      accessToken: cachedGmailAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
};

export const getGmailAccessToken = (): string | null => cachedGmailAccessToken;

export const clearGmailAccessToken = (): void => {
  cachedGmailAccessToken = null;
};

export const signOutGmailSession = async (): Promise<void> => {
  cachedGmailAccessToken = null;
  if (auth.currentUser) {
    await signOut(auth);
  }
};
