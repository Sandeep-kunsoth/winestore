import { Component,input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Beer, Wine, Martini, Grape, CupSoda, GlassWater, LucideAngularModule, ArrowUpRight } from 'lucide-angular';
import { Category } from '../../../models/category.model';
@Component({selector:'ws-category-card',imports:[RouterLink,LucideAngularModule],template:`
<a class="category-card" [routerLink]="['/',category().slug]">
  <span class="category-symbol"><lucide-icon [img]="icons[category().icon || ''] || defaultIcon"  [size]="24" /></span>
  <strong>{{category().name}}</strong><small>{{category().productCount ?? 0}} beverages</small>
  <span class="category-arrow"><lucide-icon [img]="arrow" [size]="16" /></span>
</a>`})
export class CategoryCardComponent {
  category=input.required<Category>();
  readonly icons:Record<string,typeof GlassWater>={wine:Wine,beer:Beer,martini:Martini,grape:Grape,'cup-soda':CupSoda};
  readonly defaultIcon=GlassWater; readonly arrow=ArrowUpRight;
}
