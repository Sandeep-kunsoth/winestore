import { requireRole } from './auth.guard';
export const customerGuard = requireRole('customer');
