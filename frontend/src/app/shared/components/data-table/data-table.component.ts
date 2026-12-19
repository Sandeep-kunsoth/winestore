import { Component,TemplateRef,contentChild,input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { readable,words } from '../record-view/record-view.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
export type DataRow=Record<string,unknown>;
export type Column=string | {key:string;label:string};
export function readPath(row:DataRow,path:string):unknown {
  return path.split('.').reduce<unknown>((value,key)=>value && typeof value==='object' ? (value as DataRow)[key] : undefined,row);
}
@Component({selector:'ws-data-table',imports:[NgTemplateOutlet,EmptyStateComponent],template:`
@if(rows().length){
<div class="table-scroll" role="region" [attr.aria-label]="label()+' table'" tabindex="0"><table [attr.aria-label]="label()">
<thead><tr>@for(column of columns();track key(column)){<th scope="col">{{heading(column)}}</th>}@if(actions()){<th scope="col">Actions</th>}</tr></thead>
<tbody>@for(row of rows();track row['_id'] || $index){<tr>@for(column of columns();track key(column)){<td>{{text(row,column)}}</td>}
@if(actions();as actions){<td><ng-container *ngTemplateOutlet="actions;context:{$implicit:row}" /></td>}</tr>}</tbody>
</table></div>
}@else{<ws-empty [title]="empty()" />}`,styles:[`:host{display:block;width:100%;min-width:0;max-width:100%}`]})
export class DataTableComponent {
  rows=input.required<readonly DataRow[]>();columns=input.required<readonly Column[]>();label=input('Records');empty=input('No matching records');
  actions=contentChild<TemplateRef<{ $implicit:DataRow }>>('rowActions');
  key(column:Column){return typeof column==='string'?column:column.key;}
  heading(column:Column){return typeof column==='string'?words(column):column.label;}
  text(row:DataRow,column:Column){const path=this.key(column);return readable(readPath(row,path),path.split('.').at(-1));}
}
