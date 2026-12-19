import { Pipe,PipeTransform } from '@angular/core';
@Pipe({name:'dateFormat'})
export class DateFormatPipe implements PipeTransform {
  transform(value:string|null|undefined) { return value && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value)) : '—'; }
}
