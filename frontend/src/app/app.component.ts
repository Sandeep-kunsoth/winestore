import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LoadingService } from './core/services/loading.service';
import { ToastComponent } from './shared/components/toast/toast.component';
@Component({selector:'ws-root',imports:[RouterOutlet,ToastComponent],templateUrl:'./app.component.html'})
export class AppComponent { readonly loading = inject(LoadingService); }
