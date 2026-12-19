import { Component,input } from '@angular/core';
import { RouterLink,RouterLinkActive } from '@angular/router';
import { LucideAngularModule, LayoutDashboard, Wine, Layers, Boxes, Tag, Users, ShoppingBag, Wallet, Star, Image, ChartNoAxesCombined, FileText, LifeBuoy, Shield, Bell, ClipboardList, Settings, ListTree, Badge } from 'lucide-angular';
export const adminGroups=[
  {title:'Workspace',links:[
    {label:'Dashboard',path:'dashboard',icon:LayoutDashboard},{label:'Products',path:'products',icon:Wine},
    {label:'Categories',path:'categories',icon:Layers},{label:'Subcategories',path:'subcategories',icon:ListTree},{label:'Brands',path:'brands',icon:Badge},
    {label:'Inventory',path:'inventory',icon:Boxes},{label:'Pricing',path:'pricing',icon:Tag},
  ]},
  {title:'Operations',links:[
    {label:'Customers',path:'customers',icon:Users},{label:'Simulated orders',path:'orders',icon:ShoppingBag},
    {label:'Simulated payments',path:'payments',icon:Wallet},{label:'Reviews',path:'reviews',icon:Star},
    {label:'Banners',path:'banners',icon:Image},{label:'Support tickets',path:'support',icon:LifeBuoy},
  ]},
  {title:'Insights and settings',links:[
    {label:'Analytics',path:'analytics',icon:ChartNoAxesCombined},{label:'Reports',path:'reports',icon:FileText},
    {label:'Regulations',path:'regulations',icon:Shield},{label:'Notifications',path:'notifications',icon:Bell},
    {label:'Audit logs',path:'audit-logs',icon:ClipboardList},{label:'Settings',path:'settings',icon:Settings},
  ]},
];
@Component({selector:'ws-admin-sidebar',imports:[RouterLink,RouterLinkActive,LucideAngularModule],template:`
<nav id="admin-navigation" aria-label="Administrator navigation">
@for(group of groups;track group.title){
<section><p>{{group.title}}</p>
@for(link of group.links;track link.path){
<a [routerLink]="['/admin',link.path]" routerLinkActive="active" [title]="collapsed()?link.label:''" [attr.aria-label]="link.label">
<lucide-icon [img]="link.icon" [size]="17" /><span>{{link.label}}</span></a>
}</section>
}
</nav>`,styles:`
nav {padding:.65rem .65rem 1rem;display:grid;gap:.9rem}
section p{font-size:.7rem;text-transform:uppercase;letter-spacing:.08em;color:#e4bebe;margin:.35rem .55rem}
a{display:flex;gap:.6rem;align-items:center;padding:.43rem .55rem;color:#fcf3ee;text-decoration:none;border-radius:5px;font-size:.83rem;white-space:nowrap}
a:hover,a.active{background:#713549;color:white}.active{box-shadow:inset 2px 0 var(--gold)}
:host-context(.admin-collapsed) section p,:host-context(.admin-collapsed) a span{display:none}
:host-context(.admin-collapsed) a{justify-content:center}
`})
export class AdminSidebarComponent {readonly groups=adminGroups;readonly collapsed=input(false);}
