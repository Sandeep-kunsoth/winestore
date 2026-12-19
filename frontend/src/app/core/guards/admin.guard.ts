import { requireRole } from './auth.guard';
export const adminGuard = requireRole('admin');
