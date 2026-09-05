export { createBrowserClient } from './browser';
export { createServerClient, getUser, requireUser, requireRole } from './server';
export { createAdminClient } from './admin';
export { updateSession } from './middleware';
export {
  signInWithPhone,
  verifyPhoneOtp,
  signInWithPassword,
  signOut,
  type AppRole,
} from './auth';
export type { Database } from '@errand/db-types';
