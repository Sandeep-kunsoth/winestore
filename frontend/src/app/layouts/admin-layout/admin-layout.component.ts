import { Component,inject,signal } from '@angular/core';
import { NavigationEnd,Router,RouterLink,RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { LucideAngularModule, PanelLeft, Bell, UserRound } from 'lucide-angular';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { AdminSidebarComponent,adminGroups } from '../../shared/components/admin-sidebar/admin-sidebar.component';
import { BreadcrumbComponent } from '../../shared/components/breadcrumb/breadcrumb.component';
import { NotificationPanelComponent } from '../../shared/components/notification-panel/notification-panel.component';
import { Action } from '../../shared/workflow';
@Component({imports:[RouterLink,RouterOutlet,LucideAngularModule,AdminSidebarComponent,BreadcrumbComponent,NotificationPanelComponent],templateUrl:'./admin-layout.component.html',styleUrl:'./admin-layout.component.scss'})
export class AdminLayoutComponent {
  readonly auth=inject(AuthService);readonly notices=inject(NotificationService);private readonly router=inject(Router);
  readonly collapsed=signal(false);readonly mobile=signal(false);readonly panel=signal('');
  readonly label=signal('Dashboard');readonly action=new Action();
  readonly icons={PanelLeft,Bell,UserRound};
  constructor(){
    this.notices.count().pipe(takeUntilDestroyed()).subscribe({error:()=>undefined});
    this.router.events.pipe(filter(event=>event instanceof NavigationEnd),takeUntilDestroyed()).subscribe(()=>this.update());
    this.update();
  }
  update(){
    const section=this.router.url.split('/')[2]?.split('?')[0];
    this.label.set(adminGroups.flatMap(group=>group.links).find(link=>link.path===section)?.label ?? 'Administration');
    this.panel.set('');this.mobile.set(false);
  }
  toggle(){
    if(matchMedia('(max-width: 800px)').matches)this.mobile.update(value=>!value);
    else this.collapsed.update(value=>!value);
  }
  show(panel:string){this.panel.update(value=>value===panel?'':panel);}
  signOut(){this.action.send(this.auth.logout(),()=>void this.router.navigateByUrl('/auth/login'),'Signed out.');}
}
