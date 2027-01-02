import { verifyAuth } from '../auth-utils.js';
import { answer } from './route.js';
export async function requireSuperadmin(request) { const auth = await verifyAuth(request); return !auth ? answer({ error: 'Sign in first' }, 401) : auth.is_superadmin ? auth : answer({ error: 'Only a superadmin can use this page' }, 403); }
