import { Component,input,output } from '@angular/core';
import { ReactiveFormsModule,FormControl,FormGroup } from '@angular/forms';
import { Category,Subcategory } from '../../../models/category.model';
import { Brand } from '../../../models/brand.model';
import { Query } from '../../../models/api-response.model';
import { effect } from '@angular/core';
export const filters=['category','subcategory','brand','countryOfOrigin','collection','minPricePaise','maxPricePaise','volumeMl','minRating','inStock','classification'] as const;
@Component({selector:'ws-filters',imports:[ReactiveFormsModule],templateUrl:'./filter-panel.component.html'})
export class FilterPanelComponent {
  readonly categories=input<Category[]>([]); readonly subcategories=input<Subcategory[]>([]); readonly brands=input<Brand[]>([]);
  readonly query=input<Query>({}); readonly fixed=input(''); readonly apply=output<Query>();
  readonly form=new FormGroup(Object.fromEntries(filters.map(key=>[key,new FormControl<string | number | null>(null)])) as Record<typeof filters[number],FormControl<string | number | null>>);
  constructor(){ effect(()=>{const q=this.query(); for(const name of filters) this.form.controls[name].setValue(q[name] == null ? '' : String(q[name]),{emitEvent:false});}); }
  subcategoriesFor() {
    const category=this.categories().find(entry=>[entry.slug,entry._id].includes(String(this.form.value.category)));
    return this.subcategories().filter(sub=>!category || sub.category===category._id);
  }
  clear(){ this.apply.emit(Object.fromEntries(filters.map(key=>[key,null]))); }
  submit(){
    const values=this.form.getRawValue();
    const result:Query={...values,countryOfOrigin:typeof values.countryOfOrigin==='string'?values.countryOfOrigin.trim().toUpperCase():null};
    if(this.fixed()) delete result[this.fixed()];
    this.apply.emit(result);
  }
}
