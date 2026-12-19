import { Component,input,output } from '@angular/core';
@Component({selector:'ws-sort',template:`
<label>Sort by <select aria-label="Sort by" [value]="sort()" (change)="sortChanged($event)">
  @for(item of sorts;track item[0]){<option [value]="item[0]">{{item[1]}}</option>}
</select></label>`})
export class SortDropdownComponent {
  readonly sort=input('latest'); readonly sortChange=output<string>();
  sortChanged(event:Event){this.sortChange.emit((event.target as HTMLSelectElement).value);}
  readonly sorts=[['latest','Newest'],['name-asc','Name (A–Z)'],['name-desc','Name (Z–A)'],['price-asc','Price (low to high)'],['price-desc','Price (high to low)'],['rating','Highest rated']];
}
