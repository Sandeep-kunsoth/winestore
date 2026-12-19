import { ValidatorFn } from '@angular/forms';
export const ageValidator:ValidatorFn = control => {
  if (!control.value) return null;
  const date = new Date(control.value+'T00:00:00.000Z');
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === control.value && control.value <= today ? null : {birthDate:true};
};
