import { signIn as google } from '../google/signIn.js';
import { FirebaseGoogleLoginUI } from './ui.js';

export const signIn = { LoginUI: FirebaseGoogleLoginUI, label: google.label, Mark: google.Mark };
