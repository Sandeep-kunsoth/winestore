import { Component,input } from '@angular/core';
import { KeyValuePipe } from '@angular/common';
import { formatPaise } from '../../pipes/price.pipe';

export function words(value:string) {
  const label=value.replace(/Paise$/,'').replace(/^_id$/,'ID').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
  return label.charAt(0).toUpperCase()+label.slice(1);
}
export function readable(value:unknown,key=''):string {
  if (value == null || value === '') return '—';
  if (/Paise$/.test(key) && /^(?:-)?\d+$/.test(String(value))) return formatPaise(String(value));
  if (typeof value === 'boolean') return value?'Yes':'No';
  if (Array.isArray(value)) return value.length ? value.map(item=>readable(item)).join(', ') : 'None';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') return Object.entries(value).filter(([k])=>!hiddenFields.has(k)).map(([k,v])=>words(k)+' · '+readable(v,k)).join(' · ') || '—';
  return '—';
}
const hiddenFields=new Set(['__v','passwordHash','refreshSessions','emailVerification','passwordReset','pendingChange','adminOperation']);
@Component({selector:'ws-record',imports:[KeyValuePipe],template:`
<dl class="content-grid">@for (entry of record() | keyvalue; track entry.key) {
  @if (!excluded.has(entry.key)) {<div><dt>{{words(entry.key)}}</dt><dd>{{readable(entry.value,entry.key)}}</dd></div>}
}</dl>`})
export class RecordViewComponent {
  record=input.required<Record<string,unknown>>(); readonly excluded=hiddenFields; readonly words=words; readonly readable=readable;
}
