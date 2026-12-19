import { Component,DestroyRef,inject,input,output,signal } from '@angular/core';
@Component({selector:'ws-image-upload',template:`
<div class="stack"><label>{{label()}}<input type="file" accept="image/jpeg,image/png,image/webp" [multiple]="limit()>1" (change)="choose($event)"></label>
<small>JPEG, PNG or WebP · {{limit()===1?'One image':'Up to '+limit()+' images'}}</small>
@if(error()){<small class="field-error" role="alert">{{error()}}</small>}
@if(previews().length){<div class="actions">@for(item of previews();track item.url){<img class="upload-thumb" [src]="item.url" [alt]="item.name">}</div>
<div><button type="button" class="button text" (click)="clear()">Clear selected images</button></div>}
</div>`,styles:'.upload-thumb{width:75px;height:75px;object-fit:contain;border:1px solid var(--line);border-radius:5px}'})
export class ImageUploadComponent {
  readonly label=input('Upload images');readonly limit=input(5);readonly files=output<File[]>();
  readonly previews=signal<{name:string;url:string}[]>([]);readonly error=signal('');
  constructor(){inject(DestroyRef).onDestroy(()=>this.release());}
  private release(){for(const item of this.previews())URL.revokeObjectURL(item.url);}
  clear(){this.release();this.previews.set([]);this.error.set('');this.files.emit([]);}
  choose(event:Event){
    const field=event.target as HTMLInputElement;const files=Array.from(field.files ?? []);field.value='';
    this.clear();
    if(files.length>this.limit() || files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>5*1024*1024)){
      this.error.set('Choose accepted image types within the file count and 5 MiB per image limits.');return;
    }
    this.previews.set(files.map(file=>({name:file.name,url:URL.createObjectURL(file)})));this.files.emit(files);
  }
}
export function withImages(body:Record<string,unknown>,files:File[],part='images') {
  if(!files.length)return body;
  const form=new FormData();
  for(const [key,value] of Object.entries(body)) {
    if(value!=null)form.append(key,typeof value==='object'?JSON.stringify(value):String(value));
  }
  for(const file of files)form.append(part,file);
  return form;
}
