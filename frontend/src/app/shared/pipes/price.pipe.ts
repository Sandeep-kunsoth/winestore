import { Pipe,PipeTransform } from '@angular/core';
import { Paise } from '../../models/api-response.model';
export function formatPaise(paise:Paise|null|undefined):string {
  if (paise == null) return '—';
  const value = BigInt(paise);
  const positive = value < 0n ? -value : value;
  return (value < 0n ? '−' : '') + '₹' + new Intl.NumberFormat('en-IN').format(positive/100n) + '.' + String(positive%100n).padStart(2,'0');
}
@Pipe({name:'inr'}) export class PricePipe implements PipeTransform { transform = formatPaise; }
