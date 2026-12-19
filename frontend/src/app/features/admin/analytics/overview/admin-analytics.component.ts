import { Component,computed,inject,signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AnalyticsService } from '../../../../core/services/analytics.service';
import { AdminRecord } from '../../../../core/services/admin.service';
import { Query } from '../../../../models/api-response.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent } from '../../../../shared/components/record-form/record-form.component';
import { ChartCardComponent,ChartSeries } from '../../../../shared/components/chart-card/chart-card.component';
import { AdminAiComponent } from '../../ai/admin-ai.component';
import { DataTableComponent } from '../../../../shared/components/data-table/data-table.component';
import { RecordViewComponent,words } from '../../../../shared/components/record-view/record-view.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { readPath } from '../../../../shared/components/data-table/data-table.component';
import { select } from '../../admin-records';
import { downloadCsv } from '../../admin-records.component';
interface ChartData {title:string;labels:string[];series:ChartSeries[];money?:boolean;}
const types=['overview','products','inventory','customers','orders','revenue'];
function rows(value:unknown):AdminRecord[]{return Array.isArray(value)?value as AdminRecord[]:[];}
function chart(title:string,records:AdminRecord[],label:string,seriesKeys:string[],money=false):ChartData{
  return {title,labels:records.map(row=>String(readPath(row,label) ?? 'Uncategorized')),
  series:seriesKeys.map(key=>({label:words(key),values:records.map(row=>readPath(row,key) as number|string)})),money};
}
@Component({imports:[RouterLink,RecordFormComponent,ChartCardComponent,DataTableComponent,RecordViewComponent,ErrorMessageComponent,SkeletonLoaderComponent,AdminAiComponent],template:`
<header class="page-head"><h1>{{mode()==='reports'?'Reports':'Analytics · '+words(mode())}}</h1><p>Reported activity uses UTC. Financial values describe simulated payments and refunds.</p>
<div class="actions">@for(type of types;track type){<a [routerLink]="['/admin/analytics',type]">{{words(type)}}</a>}<a routerLink="/admin/reports">Reports and CSV</a></div></header>
<div class="stack">
  <div class="panel"><ws-record-form [fields]="fields()" [values]="initial()" submitLabel="Load report" (submitted)="filter($event)" /></div>
  @if(mode()==='reports'){<div><button class="button secondary" [disabled]="report.busy() || !report.data() || action.busy()" (click)="export()">Export current CSV</button></div>}
  <ws-error [message]="report.error() || action.error()" />
  @if(report.busy()){<ws-skeleton />}
  @if(mode()==='overview'){<ws-admin-ai view="sentiment" />}
  @if(report.data();as data){
    <section class="panel stack"><h2>Report totals</h2><p>{{range(data)}}</p><ws-record [record]="metrics(data)" /></section>
    <div class="content-grid">@for(chart of charts(data);track chart.title){<ws-chart [title]="chart.title" [labels]="chart.labels" [series]="chart.series" [money]="chart.money || false" />}</div>
    @if(data['type']==='products'){
      <div class="content-grid"><section class="stack"><h2>Most reviewed</h2><ws-data-table [rows]="rows(data['mostReviewed'])" [columns]="['name','sku','count']" /></section>
      <section class="stack"><h2>Recently viewed ranking</h2><ws-data-table [rows]="rows(data['recentlyViewed'])" [columns]="['name','sku','count']" /></section></div>
    }
  }
</div>`})
export class AdminAnalyticsComponent {
  private readonly service=inject(AnalyticsService);
  readonly report=new Resource<AdminRecord>();readonly action=new Action();readonly mode=signal('overview');readonly types=types;
  readonly words=words;readonly rows=rows;
  readonly initial=signal<FormValues>({period:'daily',type:'overview'});
  readonly fields=computed<Field[]>(()=>[
    ...(this.mode()==='reports'?[select('type','Report subject',types,true)]:[]),
    select('period','Group by',['daily','weekly','monthly','custom'],true),
    {key:'from',label:'From date (UTC)',type:'date'},{key:'to',label:'Through date (UTC)',type:'date'},
  ]);
  private query:Query={};
  constructor(){
    const route=inject(ActivatedRoute);
    route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{
      const type=params.get('type') ?? String(route.snapshot.data['mode'] ?? 'overview');
      this.mode.set(types.includes(type) || type==='reports'?type:'overview');this.query=this.mode()==='reports'?{type:'overview',period:'daily'}:{period:'daily'};
      this.initial.set({period:'daily',type:'overview',from:'',to:''});this.load();
    });
  }
  filter(values:FormValues){this.query=values;this.load();}
  load(){this.report.load(this.service.report(this.mode(),this.query),true);}
  range(data:AdminRecord){return String(readPath(data,'range.from') ?? '')+' – '+String(readPath(data,'range.to') ?? '')+' · UTC';}
  metrics(data:AdminRecord):AdminRecord {
    const blocked=['type','range','series','byCategory','mostReviewed','recentlyViewed','categoryDistribution','stockTransitions'];
    const direct=Object.fromEntries(Object.entries(data).filter(([key])=>!blocked.includes(key)));
    if(data['type']!=='overview')return direct;
    return Object.fromEntries(['customers','orders','revenue'].map(key=>[key,Object.fromEntries(Object.entries(direct[key] as AdminRecord).filter(([field])=>field!=='series'))]));
  }
  charts(data:AdminRecord):ChartData[]{
    switch(data['type']){
      case 'products':return [chart('Products by category',rows(data['byCategory']),'name',['count']),chart('Products by origin',Object.entries(data['byCollection'] as AdminRecord).map(([name,count])=>({name:words(name),count})),'name',['count'])];
      case 'inventory':return [chart('Available and reserved inventory',rows(data['categoryDistribution']),'category.name',['availableUnits','reservedUnits']),
        chart('Recorded stock transitions',rows(data['stockTransitions']),'date',['lowStock','outOfStock'])];
      case 'customers':return [chart('Customer registrations',rows(data['series']),'date',['count'])];
      case 'orders':return [chart('Simulated orders',rows(data['series']),'date',['count'])];
      case 'revenue':return [chart('Simulated revenue and refunds',rows(data['series']),'date',['simulatedRevenuePaise','simulatedRefundsPaise'],true)];
      default:return [chart('Customer registrations',rows(readPath(data,'customers.series')),'date',['count']),
        chart('Simulated orders',rows(readPath(data,'orders.series')),'date',['count']),
        chart('Simulated revenue and refunds',rows(readPath(data,'revenue.series')),'date',['simulatedRevenuePaise','simulatedRefundsPaise'],true)];
    }
  }
  export(){this.action.send(this.service.export(this.query),blob=>downloadCsv(blob,'winestore-'+String(this.query['type'] ?? 'overview')+'-report.csv'));}
}
