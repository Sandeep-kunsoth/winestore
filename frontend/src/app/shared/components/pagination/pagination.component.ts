import { Component,input,output } from '@angular/core';
import { Pagination } from '../../../models/api-response.model';
@Component({selector:'ws-pagination',template:`@if (page(); as model) {@if(model.totalPages > 1) {
  <nav class="pagination" aria-label="Pagination"><button class="button secondary" type="button" [disabled]="model.page <= 1" (click)="change.emit(model.page - 1)">Previous</button>
  <span>Page {{model.page}} of {{model.totalPages}}</span><button class="button secondary" type="button" [disabled]="model.page >= model.totalPages" (click)="change.emit(model.page + 1)">Next</button></nav>
}}`,styles:[`:host{min-width:0}`]})
export class PaginationComponent { page=input<Pagination|null>(null); change=output<number>(); }
