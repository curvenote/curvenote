import type { App } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getConfig } from '../../../app-config.server.js';

// firebase-admin is imported on first use rather than at startup: it brings in Firestore and the
// Google gRPC stack, hundreds of files that would otherwise load on every cold start.

let app: App | null = null;
let auth: Auth | null = null;
let firestore: Firestore | null = null;

async function getServerApp() {
  if (app) return app;

  const config = await getConfig();
  const { initializeApp, getApps, cert, getApp } = await import('firebase-admin/app');
  const emulator = config.auth?.firebase?.emulator;
  if (emulator) {
    // The Admin SDK talks to the emulator, without credentials, while this is set.
    process.env.FIREBASE_AUTH_EMULATOR_HOST = emulator.host;
    app = getApps().length === 0 ? initializeApp({ projectId: emulator.projectId }) : getApp();
    return app;
  }

  const credential = cert(JSON.parse(config.auth?.firebase?.secretKeyfile ?? 'invalid'));

  if (getApps().length === 0) {
    app = credential ? initializeApp({ credential }) : initializeApp();
  } else {
    app = getApp();
  }

  return app;
}

async function getServerAuth() {
  if (auth) return auth;
  const serverApp = await getServerApp();
  const { getAuth } = await import('firebase-admin/auth');
  auth = getAuth(serverApp);
  return auth;
}

async function getServerFirestore() {
  if (firestore) return firestore;
  const serverApp = await getServerApp();
  const { getFirestore } = await import('firebase-admin/firestore');
  firestore = getFirestore(serverApp);
  return firestore;
}

export { getServerAuth, getServerFirestore };
