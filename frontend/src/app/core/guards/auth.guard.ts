import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { Role } from '../../models/user.model';
export function requireRole(role?:Role):CanActivateFn {
  return (_route, state) => {
    const router = inject(Router);
    return inject(AuthService).restore().pipe(map(user => {
      if (!user) return router.createUrlTree(['/auth/login'], {queryParams:{returnUrl:state.url}});
      return !role || user.role === role ? true : router.createUrlTree(['/forbidden']);
    }));
  };
}
export const authGuard = requireRole();
