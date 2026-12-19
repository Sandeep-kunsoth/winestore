import { Component,input } from '@angular/core';
@Component({selector:'ws-empty',template:'<div class="empty-state"><strong>{{title()}}</strong>@if (detail()) {<p>{{detail()}}</p>}<ng-content /></div>'})
export class EmptyStateComponent { title=input('Nothing to show yet'); detail=input(''); }
