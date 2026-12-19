import { Component,input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Named } from '../../../models/api-response.model';
@Component({selector:'ws-breadcrumb',imports:[RouterLink],template:`
<nav class="breadcrumb" aria-label="Breadcrumb">
  <a [routerLink]="root()">{{label()}}</a>
  @if(category();as main){
    <span aria-hidden="true">/</span><a [routerLink]="['/',main.slug]">{{main.name}}</a>
    @if(subcategory();as child){
      <span aria-hidden="true">/</span><a [routerLink]="['/',main.slug,child.slug]">{{child.name}}</a>
    }
  }
  <span aria-hidden="true">/</span><span aria-current="page">{{current()}}</span>
</nav>`})
export class BreadcrumbComponent {
  current=input.required<string>(); root=input('/'); label=input('Home');
  category=input<Named>(); subcategory=input<Named>();
}
