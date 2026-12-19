import { ValidatorFn } from '@angular/forms';
export const confirmPasswordValidator = (source='password'):ValidatorFn => group =>
  group.get(source)?.value === group.get('confirmPassword')?.value ? null : {passwordMismatch:true};
