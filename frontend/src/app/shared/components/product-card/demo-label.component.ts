import { Component, computed, input } from '@angular/core';
import { Product } from '../../../models/product.model';

const countries = new Intl.DisplayNames(['en'], {type:'region'});

@Component({
  selector:'ws-demo-label',
  host:{'aria-hidden':'true', '[attr.data-category]':'product().category.slug'},
  template:`
    <span class="label">
      <span class="country">{{country()}}</span>
      <strong>{{product().brand.name}}</strong>
      <span class="variety">{{variety()}}</span>
    </span>`,
  styles:`
    :host {
      --paper:#f5e4e6; --print:#602038;
      display:grid; position:absolute; inset:0; container-type:inline-size;
      background:var(--paper); color:var(--print); text-align:center;
    }
    :host([data-category=beers]) {--paper:#fbebca; --print:#6a4216}
    :host([data-category=spirits]) {--paper:#dfece6; --print:#194b42}
    :host([data-category=liqueurs]) {--paper:#eae4f3; --print:#533e68}
    :host([data-category=cool-drinks]) {--paper:#e0edf4; --print:#24485e}
    .label {
      display:grid; align-content:center; justify-items:center; gap:2cqi;
      margin:5cqi; padding:3cqi 6cqi; border:1px solid color-mix(in srgb, currentColor 26%, transparent);
      text-wrap:balance; overflow-wrap:anywhere;
    }
    .country {font-size:3.4cqi; font-weight:700; text-transform:uppercase; letter-spacing:.2em}
    strong {font:600 9cqi/1 var(--serif); letter-spacing:-.03em}
    .variety {font:italic 5cqi/1.15 var(--serif)}
    .variety::before {content:''; display:block; width:13cqi; margin:1.5cqi auto 3cqi; border-top:1px solid currentColor}
    @container (width < 235px) {
      .label {padding:18cqi 4cqi 3cqi}
      .country {display:none}
      .variety {font-size:6.3cqi}
    }
  `,
})
export class DemoLabelComponent {
  readonly product=input.required<Product>();
  readonly country=computed(()=>countries.of(this.product().countryOfOrigin));
  readonly variety=computed(()=>{
    const {name,brand,subcategory}=this.product();
    return name.startsWith(brand.name+' ') ? name.slice(brand.name.length+1) : subcategory.name;
  });
}
