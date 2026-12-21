export { EmailSignInError, registerEmailStrategy } from './register.server.js';
export {
  checkEmailSignInLink,
  requestEmailCode,
  requestEmailSignIn,
  verifyEmailCode,
} from './sign-in.server.js';
export { ENTER_CODE, liveCode, normalizeEmail } from './codes.server.js';
export {
  addEmailAddress,
  CONFIRMED_ELSEWHERE,
  confirmedElsewhere,
  dbAddConfirmedEmailAddress,
  listEmailAddresses,
  makePrimaryEmailAddress,
  removeEmailAddress,
  sendEmailAddressCode,
} from './addresses.server.js';
export type { EmailAddress } from './addresses.server.js';
export {
  FIRST_ADDRESS_SIGN_IN_MAX_AGE_MS,
  PROOF_MAX_AGE_MS,
  SIGN_IN_AGAIN,
  signInTooOldForFirstAddress,
  proofAddress,
  proofNeeded,
  proveWithCode,
  sendProofCode,
} from './proof.server.js';
export {
  confirmEmailVerificationCode,
  dbEnsurePrimaryEmail,
  hasVerifiedEmail,
  sendEmailVerificationCode,
} from './verification.server.js';
export { emailLinkRefusal, refusalMessage } from './accounts.server.js';
