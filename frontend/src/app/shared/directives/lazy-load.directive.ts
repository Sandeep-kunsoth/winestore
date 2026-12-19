import { Directive } from '@angular/core';
@Directive({selector:'img[wsLazy]',host:{loading:'lazy',decoding:'async'}})
export class LazyLoadDirective {}
