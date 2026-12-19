import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize, take } from 'rxjs';
import { messageOf } from '../core/interceptors/error.interceptor';
import { ToastService } from './components/toast/toast.component';

export class Resource<T> {
  readonly data = signal<T|null>(null);
  readonly error = signal('');
  readonly busy = signal(true);
  private readonly destroy = inject(DestroyRef);
  private subscription?:{unsubscribe():void};
  load(request:Observable<T>, clear = false) {
    this.subscription?.unsubscribe();
    this.error.set('');
    if (clear) this.data.set(null);
    this.busy.set(true);
    this.subscription = request.pipe(takeUntilDestroyed(this.destroy),finalize(() => this.busy.set(false))).subscribe({
      next:value=>this.data.set(value), error:error=>this.error.set(messageOf(error)),
    });
  }
}
export class Action {
  readonly busy=signal(false);
  readonly error=signal('');
  private readonly toast=inject(ToastService);
  private readonly destroy=inject(DestroyRef);
  async run<T>(fn:()=>Promise<T>, success?:(value:T)=>void, message?:string) {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try {
      const result = await fn();
      if (!this.destroy.destroyed) {
        if (message) this.toast.show(message);
        success?.(result);
      }
    } catch (error) {
      if (!this.destroy.destroyed) this.error.set(messageOf(error));
    } finally { if (!this.destroy.destroyed) this.busy.set(false); }
  }
  send<T>(request:Observable<T>, success?:(value:T)=>void, message?:string) {
    return this.run(() => new Promise<T>((resolve,reject) => {
      request.pipe(take(1),takeUntilDestroyed(this.destroy)).subscribe({next:resolve,error:reject,complete:()=>reject(new Error('Request closed.'))});
    }),success,message);
  }
}

