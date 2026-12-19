import { Component, Injectable, inject, signal } from '@angular/core';
@Injectable({providedIn:'root'})
export class ToastService {
  readonly current = signal<{text:string;error:boolean}|null>(null);
  private timer?:ReturnType<typeof setTimeout>;
  show(text:string,error = false) {
    clearTimeout(this.timer);
    this.current.set({text,error});
    this.timer = setTimeout(() => this.current.set(null),5200);
  }
}
@Component({selector:'ws-toast',template:`<div class="toast-region" aria-live="polite">@if (toast.current(); as message) {
  <div class="toast" [class.toast-error]="message.error"><span>{{message.text}}</span><button type="button" (click)="toast.current.set(null)" aria-label="Dismiss message">×</button></div>
}</div>`})
export class ToastComponent { readonly toast = inject(ToastService); }
