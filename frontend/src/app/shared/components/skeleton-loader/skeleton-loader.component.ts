import { Component,input } from '@angular/core';
@Component({selector:'ws-skeleton',template:'<div aria-label="Loading content" role="status" class="skeletons">@for (slot of slots(); track slot) {<div class="skeleton"></div>}</div>',styles:[`:host{min-width:0}`]})
export class SkeletonLoaderComponent { slots=input([0,1,2,3]); }
