import { Field,FormValues } from '../../../shared/components/record-form/record-form.component';
import { ReviewDraft } from '../../../core/services/review.service';
export const reviewFields:Field[]=[
  {key:'rating',label:'Rating (1–5)',type:'number',required:true,min:1,max:5,step:1},
  {key:'title',label:'Title',maxLength:120},
  {key:'comment',label:'Review',type:'textarea',maxLength:2000},
];
export function reviewDraft(values:FormValues):ReviewDraft {return {rating:Number(values['rating']),title:String(values['title'] ?? ''),comment:String(values['comment'] ?? '')};}
