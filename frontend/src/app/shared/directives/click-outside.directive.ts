import { Directive,ElementRef,inject,output } from '@angular/core';
@Directive({selector:'[wsClickOutside]',host:{'(document:click)':'check($event)'}})
export class ClickOutsideDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly wsClickOutside = output<void>();
  check(event:Event) { if (event.target instanceof Node && !this.element.nativeElement.contains(event.target)) this.wsClickOutside.emit(); }
}
