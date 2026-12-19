import { Component,input } from '@angular/core';
@Component({selector:'ws-rating',template:`@if (count() > 0) {<span class="rating"><span aria-hidden="true">★</span> {{rating()}} / 5 ({{count()}})</span>} @else {<span class="muted">No reviews yet</span>}`})
export class RatingStarsComponent { rating=input(0); count=input(0); }
