import { AdminRecord } from '../../core/services/admin.service';
import { Column, readPath } from '../../shared/components/data-table/data-table.component';
import { Field } from '../../shared/components/record-form/record-form.component';
import { words } from '../../shared/components/record-view/record-view.component';

export interface AdminAction {label:string;action:string;method:'PATCH'|'POST';fields:Field[];confirm?:boolean;key?:boolean;}
export interface AdminArea {
  title:string;path:string;columns:Column[];filters:Field[];summary?:boolean;description?:string;
  actions?:(row:AdminRecord)=>AdminAction[];
}
export const reason:Field={key:'reason',label:'Reason',type:'textarea',required:true,maxLength:500};
export const select=(key:string,label:string,choices:string[],required=false):Field=>({key,label,type:'select',required,options:choices.map(value=>({value,label:words(value)}))});
const action=(label:string,path:string,method:'PATCH'|'POST',fields:Field[],confirm=false,key=false):AdminAction=>({label,action:path,method,fields,confirm,key});
const dateFilters:Field[]=[{key:'from',label:'From date (UTC)',type:'date'},{key:'to',label:'Through date (UTC)',type:'date'}];
const orderStatuses=['pending','confirmed','processing','shipped','delivered','cancelled'];
const paymentStatuses=['pending','paid','failed','voided','partially_refunded','refunded'];
const reviewStatuses=['pending','published','rejected','hidden'];
const ticketStatuses=['open','in_progress','resolved','closed'];
const ticketCategories=['account','order','product','technical','other'];
const orderTransition:Record<string,string[]>={confirmed:['processing'],processing:['shipped','delivered'],shipped:['delivered']};
const ticketTransition:Record<string,string[]>={open:['in_progress','resolved','closed'],in_progress:['resolved','closed'],resolved:['in_progress','closed']};

export const adminAreas:Record<string,AdminArea>={
  customers:{title:'Customers',path:'/users',columns:['fullName','email','status','emailVerified','createdAt'],filters:[
    {key:'q',label:'Name or email',maxLength:100},select('status','Account status',['active','blocked','deactivated']),select('sort','Sort',['newest','oldest','name-asc','name-desc']),...dateFilters,
  ],actions:row=>row['status']==='active'?[action('Block customer','block','PATCH',[reason],true)]:
    row['status']==='blocked'?[action('Unblock customer','unblock','PATCH',[{...reason,required:false}],true)]:[]},
  orders:{title:'Simulated orders',path:'/orders',columns:['orderId','status','paymentStatus','totalPaise','createdAt'],summary:true,
    description:'Academic simulation. Order states and delivery labels describe simulated activity.',
    filters:[{key:'q',label:'Order reference',maxLength:100},select('status','Order status',orderStatuses),select('paymentStatus','Payment status',paymentStatuses),...dateFilters],
    actions:row=>{
      const status=String(row['status']);const payment=String(row['paymentStatus']);
      const next=orderTransition[status];
      return [
        ...(next && ['paid','partially_refunded'].includes(payment)?[action('Advance simulated order','status','PATCH',[select('status','Next status',next,true),{...reason,required:false}],true,true)]:[]),
        ...(['pending','confirmed','processing','shipped'].includes(status)?[action('Cancel simulated order','cancel','POST',[reason],true,true)]:[]),
      ];
    },
  },
  payments:{title:'Simulated payments',path:'/payments',columns:['paymentId',{key:'demoOrder.orderId',label:'Order reference'},'status','amountPaise','createdAt'],summary:true,
    filters:[{key:'q',label:'Payment reference',maxLength:100},select('status','Payment status',paymentStatuses),...dateFilters],
    description:'Academic simulation. Changes here record simulated refunds and voids.',
    actions:row=>{
      if(row['status']==='pending')return [action('Void simulated payment','void','POST',[reason],true,true)];
      if(!['paid','partially_refunded'].includes(String(row['status'])) || readPath(row,'demoOrder.status')==='cancelled')return [];
      const refunds=Array.isArray(row['refunds'])?row['refunds'] as AdminRecord[]:[];
      const max=Number(BigInt(String(row['amountPaise']))-refunds.reduce((total,refund)=>total+BigInt(String(refund['amountPaise'] ?? 0)),0n));
      if(max<1)return [];
      return [action('Record simulated refund','refund','POST',[{key:'amountPaise',label:'Refund amount (paise)',type:'number',required:true,min:1,max},reason],true,true)];
    },
  },
  reviews:{title:'Review moderation',path:'/reviews',columns:['title','rating','moderationStatus','verifiedDemoOrder','createdAt'],summary:true,
    filters:[select('status','Moderation status',reviewStatuses),{key:'rating',label:'Rating',type:'number',min:1,max:5},...dateFilters],
    actions:row=>{
      if(row['withdrawnAt'])return [];
      const status=row['moderationStatus'];
      return [
        ...(status!=='published'?[action('Approve review','approve','PATCH',[{...reason,required:false}],true)]:[]),
        ...(status!=='rejected'?[action('Reject review','reject','PATCH',[reason],true)]:[]),
        ...(status==='published'?[action('Hide review','hide','PATCH',[reason],true)]:[]),
      ];
    },
  },
  support:{title:'Support tickets',path:'/support/tickets',columns:['ticketNumber','subject','category','status','updatedAt'],summary:true,
    filters:[select('status','Status',ticketStatuses),select('category','Category',ticketCategories),...dateFilters],
    actions:row=>{
      const choices=ticketTransition[String(row['status'])];
      return choices ? [
        action('Reply to customer','reply','POST',[{key:'message',label:'Reply',type:'textarea',required:true,maxLength:4000}]),
        action('Change ticket status','status','PATCH',[select('status','New status',choices,true),{...reason,required:false}]),
      ]:[];
    },
  },
  'audit-logs':{title:'Audit logs',path:'/auditlogs',columns:['action','targetType','targetId','outcome','createdAt'],
    filters:[{key:'action',label:'Action',maxLength:100},{key:'targetType',label:'Target type',maxLength:100},{key:'operationId',label:'Operation ID'},...dateFilters]},
};

