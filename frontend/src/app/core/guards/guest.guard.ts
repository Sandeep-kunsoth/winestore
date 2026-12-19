import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
export const guestGuard:CanActivateFn = () => {
  const router = inject(Router);
  return inject(AuthService).restore().pipe(map(user => !user || router.parseUrl(user.role === 'admin' ? '/admin/dashboard' : '/')));
};
