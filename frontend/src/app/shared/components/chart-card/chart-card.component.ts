import { Component,ElementRef,effect,input,viewChild } from '@angular/core';
import { BarController,BarElement,CategoryScale,Chart,Legend,LinearScale,Tooltip } from 'chart.js';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { formatPaise } from '../../pipes/price.pipe';
Chart.register(BarController,BarElement,CategoryScale,LinearScale,Tooltip,Legend);
export interface ChartSeries {label:string;values:(number|string)[];}
@Component({selector:'ws-chart',imports:[EmptyStateComponent],template:`
<section class="panel chart-card"><h2>{{title()}}</h2>
@if(labels().length && hasValues()){
  <div class="plot"><canvas #canvas role="img" [attr.aria-label]="title()+' bar chart'"></canvas></div>
  <details><summary>View chart data</summary><div class="table-scroll"><table [attr.aria-label]="title()+' data'">
  <thead><tr><th scope="col">Period or category</th>@for(series of series();track series.label){<th scope="col">{{series.label}}</th>}</tr></thead>
  <tbody>@for(label of labels();track $index;let i=$index){<tr><th scope="row">{{label}}</th>@for(series of series();track series.label){<td>{{display(series.values[i])}}</td>}</tr>}</tbody>
  </table></div></details>
}@else{<ws-empty title="No observations for this chart" />}
</section>`,styles:'.plot{height:260px;position:relative;min-width:0;overflow:hidden}.plot canvas{display:block;max-width:100%}summary{margin-top:.7rem;color:var(--wine);cursor:pointer}.chart-card{height:100%;min-width:0}'})
export class ChartCardComponent {
  title=input.required<string>();labels=input<string[]>([]);series=input<ChartSeries[]>([]);money=input(false);
  private readonly canvas=viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  constructor(){
    effect(cleanup=>{
      const node=this.canvas()?.nativeElement;
      const labels=this.labels();const series=this.series();const money=this.money();
      if(!node)return;
      const chart=new Chart(node,{type:'bar',data:{labels,datasets:series.map((entry,index)=>({
        label:entry.label,data:entry.values.map(value=>Number(value)/(money?100:1)),
        backgroundColor:['#641c34','#a07940','#50665b','#a56478'][index%4],borderRadius:3,
      }))},options:{responsive:true,maintainAspectRatio:false,animation:false,plugins:{legend:{display:series.length>1},
      tooltip:{callbacks:{label:context=>series[context.datasetIndex].label+' · '+this.display(series[context.datasetIndex].values[context.dataIndex])}}},
      scales:{y:{beginAtZero:true,ticks:{precision:money?2:0}}}}});
      cleanup(()=>chart.destroy());
    });
  }
  hasValues(){return this.series().some(entry=>entry.values.some(value=>Number(value)!==0));}
  display(value:number|string){return this.money()?formatPaise(value):String(value);}
}
