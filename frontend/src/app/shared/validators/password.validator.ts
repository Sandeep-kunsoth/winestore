import { ValidatorFn } from '@angular/forms';
export const passwordValidator:ValidatorFn = control => {
  const value = String(control.value ?? '');
  return !value || (value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9\s]/.test(value) && new TextEncoder().encode(value).length <= 72) ? null : {strongPassword:true};
};
