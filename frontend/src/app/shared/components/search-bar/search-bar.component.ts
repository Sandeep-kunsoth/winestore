import { Component,DestroyRef,inject,signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl,ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute,NavigationEnd,Router,RouterLink } from '@angular/router';
import { catchError,distinctUntilChanged,filter, map,of,switchMap,timer } from 'rxjs';
import { LucideAngularModule, Search } from 'lucide-angular';
import { Product } from '../../../models/product.model';
import { SearchService } from '../../../core/services/search.service';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
@Component({selector:'ws-search',imports:[ReactiveFormsModule,RouterLink,LucideAngularModule,ClickOutsideDirective],template:`
<form class="site-search" (submit)="submit($event)" (keydown.escape)="open.set(false)" (wsClickOutside)="open.set(false)" role="search">
  <input aria-label="Search beverages" placeholder="Search beverages, brands and categories" [formControl]="query" (focus)="open.set(true)" maxlength="100">
  <button type="submit" aria-label="Search"><lucide-icon [img]="icon" [size]="19" /></button>
  @if (open() && suggestions().length) {
    <ul aria-label="Search suggestions" class="search-suggestions">@for(item of suggestions(); track item._id) {
      <li><a [routerLink]="['/products',item._id]" (click)="open.set(false)">{{item.name}} <small>{{item.brand.name}}</small></a></li>
    }</ul>
  }
</form>`})
export class SearchBarComponent {
  private readonly search=inject(SearchService);
  private readonly router=inject(Router);
  private readonly route=inject(ActivatedRoute);
  private readonly destroy=inject(DestroyRef);
  readonly icon=Search;
  readonly query=new FormControl('',{nonNullable:true});
  readonly suggestions=signal<Product[]>([]);
  readonly open=signal(false);
  constructor() {
    this.query.valueChanges.pipe(map(value=>value.trim()),distinctUntilChanged(),switchMap(q=>{
      this.suggestions.set([]);
      return q.length<2 ? of([]) : timer(300).pipe(switchMap(()=>this.search.suggestions(q)),map(data=>data.items),catchError(()=>of([])));
    }),takeUntilDestroyed(this.destroy)).subscribe(items=>this.suggestions.set(items));
    this.router.events.pipe(filter(event=>event instanceof NavigationEnd),takeUntilDestroyed(this.destroy)).subscribe(()=>{
      this.open.set(false); this.suggestions.set([]);
      this.query.setValue(this.route.snapshot.queryParamMap.get('q') ?? '',{emitEvent:false});
    });
  }
  submit(event:Event) {
    event.preventDefault(); this.open.set(false);
    const q=this.query.value.trim();
    void this.router.navigate([q?'/search':'/catalog'],{queryParams:q?{q}:{}});
  }
}
