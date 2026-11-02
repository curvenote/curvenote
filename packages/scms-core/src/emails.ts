/**
 * Email templates for server code: `@curvenote/scms-core/emails`.
 *
 * Kept apart from `./server` because the templates load react-email. Server code imports this
 * only when it renders an email, so react-email isn't loaded at startup.
 */
export * from './services/emails/index.js';
