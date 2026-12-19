import { Component,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
import { InventoryService } from '../../../../core/services/inventory.service';
import { IdempotencyService } from '../../../../core/services/idempotency.service';
import { endpoints as e } from '../../../../core/constants/api-endpoints';
import { ApiError } from '../../../../core/interceptors/error.interceptor';
import { BatchResult } from '../../../../models/inventory.model';
import { Action } from '../../../../shared/workflow';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { RecordViewComponent } from '../../../../shared/components/record-view/record-view.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
@Component({imports:[RouterLink,DataTableComponent,ErrorMessageComponent,RecordViewComponent],template:`
<header class="page-head"><h1>{{pricing?'Bulk price updates':'Bulk inventory adjustments'}}</h1><a [routerLink]="pricing?'/admin/pricing':'/admin/inventory'">Back to {{pricing?'pricing':'inventory'}}</a></header>
<div class="stack">
  <section class="panel stack"><h2>Choose an input</h2><p>Upload a UTF-8 CSV with up to 100 rows, or paste a JSON array. Include a reason on every row.</p>
    <div class="actions"><button class="button secondary" [attr.aria-pressed]="mode()==='csv'" (click)="select('csv')">CSV upload</button>
    <button class="button secondary" [attr.aria-pressed]="mode()==='json'" (click)="select('json')">JSON input</button></div>
    @if(mode()==='csv'){
      <label>CSV file<input type="file" accept=".csv,text/csv" (change)="browse($event)" [disabled]="action.busy()"></label>
      <p>Required columns <code>{{pricing?'sku,pricePaise,reason':'sku,adjustmentType,quantity,reason'}}</code></p>
    }@else{<label>JSON rows<textarea [value]="json()" (input)="setJson($event)" [disabled]="action.busy()"></textarea></label>}
    <ws-error [message]="action.error()" />
    <div class="actions">
      @if(!pricing && mode()==='csv'){<button class="button secondary" [disabled]="!file() || action.busy()" (click)="preview()">Validate CSV preview</button>}
      <button class="button" [disabled]="action.busy() || (mode()==='csv' && (!file() || (!pricing && !validated())))" (click)="apply()">Apply {{pricing?'price changes':'stock adjustments'}}</button>
    </div>
  </section>
  @if(result();as info){<section class="panel stack" aria-live="polite"><h2>{{heading()}}</h2><p>{{resultMessage()}}</p>
    @if(info.rows?.length){<ws-data-table label="Batch results" [rows]="info.rows ?? []" [columns]="['row','sku','status','previousValue','updatedValue','message']" />}
    <ws-record [record]="summary(info)" />
  </section>}
</div>`})
export class BulkOperationsComponent {
  private readonly service=inject(InventoryService);private readonly keys=inject(IdempotencyService);private readonly dialog=inject(Dialog);
  readonly pricing=inject(ActivatedRoute).snapshot.data['mode']==='pricing';
  readonly action=new Action();readonly mode=signal<'csv'|'json'>('csv');readonly file=signal<File|null>(null);
  readonly json=signal(this.pricing?'[\n  {"sku":"","pricePaise":0,"reason":""}\n]':'[\n  {"sku":"","adjustmentType":"restock","quantity":1,"reason":""}\n]');
  readonly validated=signal(false);readonly result=signal<BatchResult|null>(null);readonly heading=signal('');readonly resultMessage=signal('');
  select(mode:'csv'|'json'){if(this.action.busy())return;this.mode.set(mode);this.clear();}
  browse(event:Event){const field=event.target as HTMLInputElement;this.clear();const file=field.files?.[0] ?? null;if(file && file.size>256*1024){this.file.set(null);field.value='';this.action.error.set('Choose a CSV file no larger than 256 KiB.');return;}this.file.set(file);}
  setJson(event:Event){this.json.set((event.target as HTMLTextAreaElement).value);this.clear();}
  private clear(){this.validated.set(false);this.result.set(null);this.action.error.set('');}
  private multipart(file:File){const body=new FormData();body.append('file',file);return body;}
  preview(){
    const file=this.file();if(!file)return;this.validated.set(false);this.result.set(null);
    this.action.run(async()=>{
      try{const response=await firstValueFrom(this.service.bulk(e.inventory+'/import/preview','POST',this.multipart(file)));
      this.show('CSV preview',response.message,response.data);this.validated.set(response.data['valid']===true);}
      catch(error){this.showFailure('CSV validation',error);throw error;}
    });
  }
  async apply(){
    const file=this.mode()==='csv'?this.file():null;let data:unknown;
    if(file)data=file;
    else{
      try {const rows:unknown=JSON.parse(this.json());if(!Array.isArray(rows)||rows.length<1||rows.length>100)throw new Error();data={rows};}
      catch{this.action.error.set('Enter a valid JSON array of 1–100 rows.');return;}
    }
    if(!await confirmWith(this.dialog,this.pricing?'Apply these price changes?':'Apply these inventory adjustments?'))return;
    const path=this.pricing?e.admin+e.products+'/bulk-price':e.inventory+(file?'/import':'/bulk-adjust');
    this.action.run(async()=>{
      try{const response=await this.keys.run(path,data,key=>this.service.bulk(path,this.pricing?'PATCH':'POST',file?this.multipart(file):data,key));
      this.show(response.success?'Batch completed':'Batch partially completed',response.message,response.data);}
      catch(error){this.showFailure('Batch result',error);throw error;}
    });
  }
  summary(result:BatchResult){const {rows,...info}=result;return info;}
  private show(heading:string,message:string,data:BatchResult){this.heading.set(heading);this.resultMessage.set(message);this.result.set(data);}
  private showFailure(heading:string,error:unknown){if(error instanceof ApiError && error.data && typeof error.data==='object')this.show(heading,error.message,error.data as BatchResult);}
}
