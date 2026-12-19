import { Component } from '@angular/core';
import { RouterLink,RouterLinkActive } from '@angular/router';
export const customerLinks=[
  ['Overview','/account'],['My profile','/account/profile'],['Saved addresses','/account/addresses'],['Demo orders','/orders'],
  ['My reviews','/account/reviews'],['Recently viewed','/account/recently-viewed'],['Notifications','/account/notifications'],
  ['Support tickets','/account/support'],['Change password','/account/change-password'],['Account settings','/account/settings'],
];
@Component({selector:'ws-sidebar',imports:[RouterLink,RouterLinkActive],template:`
<nav class="panel account-sidebar" aria-label="My account">@for(link of links;track link[1]){
<a [routerLink]="link[1]" routerLinkActive="active" [routerLinkActiveOptions]="{exact:link[1]==='/account'}">{{link[0]}}</a>}
</nav>`})
export class SidebarComponent {readonly links=customerLinks;}
