import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from '../../shared/components/sidebar/sidebar.component';
@Component({imports:[RouterOutlet,SidebarComponent],template:'<div class="wrap page account-body"><ws-sidebar /><section aria-label="Customer workspace"><router-outlet /></section></div>'})
export class CustomerLayoutComponent {}
