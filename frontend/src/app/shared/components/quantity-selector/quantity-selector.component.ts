import { Component,input,output } from '@angular/core';
@Component({selector:'ws-quantity',template:`<label class="quantity"><span>{{label()}}</span><input type="number" [attr.aria-label]="label()" min="1" step="1" [max]="max()" [value]="quantity()" [disabled]="disabled()" (change)="update($event)"></label>`})
export class QuantitySelectorComponent {
  label=input('Quantity'); max=input(1); quantity=input(1); disabled=input(false); quantityChange=output<number>();
  update(event:Event) {
    const field = event.target as HTMLInputElement;
    if (field.checkValidity() && Number.isSafeInteger(field.valueAsNumber) && field.valueAsNumber >= 1) this.quantityChange.emit(field.valueAsNumber);
    else field.value = String(this.quantity());
  }
}
