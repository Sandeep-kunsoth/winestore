import { Component,effect,inject,signal } from '@angular/core';
import { Router,RouterLink,RouterLinkActive,NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable,catchError,filter,of } from 'rxjs';
import { LucideAngularModule, Bell, ChevronDown, GlassWater, Heart, Menu, ShoppingBag, UserRound, X } from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { imageUrl } from '../../../core/services/api.service';
import { CartService } from '../../../core/services/cart.service';
import { WishlistService } from '../../../core/services/wishlist.service';
import { CategoryService } from '../../../core/services/category.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SettingsService } from '../../../core/services/settings.service';
import { Category, Subcategory } from '../../../models/category.model';
import { Resource,Action } from '../../workflow';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { NotificationPanelComponent } from '../notification-panel/notification-panel.component';
import { SearchBarComponent } from '../search-bar/search-bar.component';
@Component({selector:'ws-navbar',imports:[RouterLink,RouterLinkActive,LucideAngularModule,SearchBarComponent,NotificationPanelComponent,ClickOutsideDirective],templateUrl:'./navbar.component.html',styleUrl:'./navbar.component.scss'})
export class NavbarComponent {
  readonly auth=inject(AuthService); readonly cart=inject(CartService); readonly wishlist=inject(WishlistService);
  readonly notices=inject(NotificationService);
  private readonly categories=inject(CategoryService);
  private readonly router=inject(Router);
  readonly settings=inject(SettingsService).publicSettings;
  readonly name=signal('winestore');
  readonly logo=signal('');
  readonly announcement=signal('');
  readonly category=new Resource<Category[]>();
  readonly subcategory=new Resource<Subcategory[]>();
  readonly menu=signal(false);
  readonly open=signal<string|null>(null);
  readonly icons={Bell,ChevronDown,GlassWater,Heart,Menu,ShoppingBag,UserRound,X};
  readonly action=new Action();
  private accountId?:string;
  constructor() {
    this.auth.restore().pipe(takeUntilDestroyed()).subscribe();
    this.settings.pipe(catchError(()=>of(null)),takeUntilDestroyed()).subscribe(settings=>{
      if(settings?.storeName && settings.storeName!=='Winestore') this.name.set(settings.storeName);
      if(settings?.storeLogo) this.logo.set(imageUrl(settings.storeLogo,''));
      if(settings?.publicAnnouncement) this.announcement.set(settings.publicAnnouncement);
    });
    this.category.load(this.categories.list());
    this.subcategory.load(this.categories.subcategories());
    this.router.events.pipe(filter(event=>event instanceof NavigationEnd),takeUntilDestroyed()).subscribe(()=>{this.open.set(null);this.menu.set(false);});
    effect(cleanup=>{
      const user=this.auth.user();
      if(this.accountId===user?._id) return;
      this.accountId=user?._id;
      this.cart.state.set(null);this.wishlist.state.set(null);this.notices.unread.set(0);
      if (!user) return;
      const requests:Observable<unknown>[]=user.role==='customer'?[this.cart.get(),this.wishlist.get(),this.notices.count()]:[this.notices.count()];
      const subscriptions=requests.map(request=>request.subscribe({error:()=>undefined}));
      cleanup(()=>subscriptions.forEach(subscription=>subscription.unsubscribe()));
    });
  }
  toggle(section:string) {
    this.open.update(current=>current===section?null:section);
  }
  private hovered:string|null=null;
  closeAccount(){if(['account','notifications'].includes(this.open() ?? ''))this.open.set(null);}
  close(id:string){if(this.open()===id){this.open.set(null);this.hovered=null;}}
  hover(id:string){
    if(!this.menu() && matchMedia('(hover:hover)').matches){this.hovered=id;this.open.set(id);}
  }
  selectMenu(id:string){
    if(this.hovered!==id || this.open()!==id)this.toggle(id);
    this.hovered=null;
  }
  leave(group:HTMLElement,id:string){if(!this.menu() && !group.contains(document.activeElement))this.close(id);}
  blur(event:FocusEvent,group:HTMLElement,id:string){
    if(!group.contains(event.relatedTarget as Node|null))this.close(id);
  }
  expand(event:Event,group:HTMLElement,id:string){
    event.preventDefault();
    this.open.set(id);
    requestAnimationFrame(()=>group.querySelector('a')?.focus());
  }
  linksFor(category:Category) { return this.subcategory.data()?.filter(row=>row.category===category._id) ?? []; }
  signOut() { this.action.send(this.auth.logout(),()=>{this.open.set(null);void this.router.navigateByUrl('/');},'Signed out.'); }
}
