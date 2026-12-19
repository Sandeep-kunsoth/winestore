import { Component,input } from '@angular/core';
@Component({selector:'ws-error',template:'@if (message()) {<div class="error-message" role="alert">{{message()}}<ng-content /></div>}'})
export class ErrorMessageComponent { message=input(''); }
