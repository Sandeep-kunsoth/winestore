import { Component,DestroyRef,computed,inject,signal } from '@angular/core';
import { ActivatedRoute,Router,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@angular/cdk/dialog';
import { FormControl,FormRecord,Validators } from '@angular/forms';
import { tap } from 'rxjs';
import { ProductService } from '../../../../core/services/product.service';
import { CategoryService } from '../../../../core/services/category.service';
import { BrandService } from '../../../../core/services/brand.service';
import { imageUrl } from '../../../../core/services/api.service';
import { Product } from '../../../../models/product.model';
import { Category,Subcategory } from '../../../../models/category.model';
import { Brand } from '../../../../models/brand.model';
import { Named } from '../../../../models/api-response.model';
import { Action,Resource } from '../../../../shared/workflow';
import { Field,FormValues,RecordFormComponent,Value } from '../../../../shared/components/record-form/record-form.component';
import { ImageUploadComponent,withImages } from '../../../../shared/components/image-upload/image-upload.component';
import { ErrorMessageComponent } from '../../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../../shared/components/skeleton-loader/skeleton-loader.component';
import { confirmWith } from '../../../../shared/components/confirmation-dialog/confirmation-dialog.component';
import { PricePipe } from '../../../../shared/pipes/price.pipe';
const options=(items:Named[])=>items.map(item=>({value:item._id,label:item.name+(item.isActive===false?' (inactive)':'')}));
@Component({imports:[RouterLink,RecordFormComponent,ImageUploadComponent,ErrorMessageComponent,SkeletonLoaderComponent,PricePipe],templateUrl:'./admin-product.component.html'})
export class AdminProductComponent {
  private readonly service=inject(ProductService);private readonly router=inject(Router);
  private readonly dialog=inject(Dialog);private readonly destroy=inject(DestroyRef);
  readonly current=new Resource<Product>();readonly action=new Action();
  readonly categories=new Resource<Category[]>();readonly subcategories=new Resource<Subcategory[]>();readonly brands=new Resource<Brand[]>();
  readonly id=signal('');readonly mode=signal('view');readonly category=signal('');
  readonly images=signal<string[]>([]);readonly uploads=signal<File[]>([]);readonly imageUrl=imageUrl;
  readonly values=computed<FormValues>(():FormValues=>{
    const p=this.current.data();
    if(!this.id() || !p)return {};
    return {name:p.name,brand:p.brand?._id ?? '',category:p.category?._id ?? '',subcategory:p.subcategory?._id ?? '',
    countryOfOrigin:p.countryOfOrigin ?? '',originCollection:p.originCollection ?? '',stateOfOrigin:p.stateOfOrigin ?? '',volumeMl:p.volumeMl,alcoholPercentage:p.alcoholPercentage ?? null,
    classification:p.classification,description:p.description,isPublished:!!p.isPublished && ['verified','omitted'].includes(p.imageStatus ?? ''),isFeatured:p.isFeatured ?? false};
  });
  readonly fields=computed<Field[]>(()=>{
    const editing=!!this.id();
    return [
      {key:'name',label:'Product name',required:true,maxLength:160},
      {key:'category',label:'Category',type:'select',required:true,options:options(this.categories.data() ?? [])},
      {key:'subcategory',label:'Subcategory',type:'select',required:true,options:options((this.subcategories.data() ?? []).filter(sub=>sub.category===this.category()))},
      {key:'brand',label:'Brand',type:'select',required:true,options:options(this.brands.data() ?? [])},
      {key:'classification',label:'Classification',type:'select',required:true,options:[{value:'alcoholic',label:'Alcoholic'},{value:'non-alcoholic',label:'Non-alcoholic'}]},
      {key:'countryOfOrigin',label:'Country of origin (two-letter code)',hint:'Use verified manufacturing origin. Leave unknown origins in draft.',maxLength:2,validators:[Validators.pattern(/^[A-Za-z]{2}$/)]},
      {key:'originCollection',label:'Origin collection',type:'select',options:[{value:'indian',label:'Indian Collection'},{value:'international',label:'International Collection'}]},
      {key:'stateOfOrigin',label:'State or region of origin',maxLength:100},
      {key:'volumeMl',label:'Volume (mL)',type:'number',required:true,min:1,step:1},
      {key:'alcoholPercentage',label:'Verified alcohol by volume (%)',type:'number',min:0,max:100,step:.01},
      {key:'description',label:'Description',type:'textarea',maxLength:3000,required:true},
      ...(!editing?[{key:'pricePaise',label:'Initial price (paise)',type:'number',required:true,min:0,step:1} as Field]:[]),
      {key:'imageVerified',label:'I verified the packaging, volume and permission to use each photograph.',type:'checkbox'},
      {key:'isPublished',label:'Published',type:'checkbox'},{key:'isFeatured',label:'Featured',type:'checkbox'},
    ];
  });
  private watched?:FormRecord<FormControl<Value>>;
  constructor(){
    const taxonomy=inject(CategoryService);this.categories.load(taxonomy.list(true));this.subcategories.load(taxonomy.subcategories(true));this.brands.load(inject(BrandService).list(true));
    const route=inject(ActivatedRoute);
    route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{
      this.id.set(params.get('id') ?? '');this.mode.set(String(route.snapshot.data['mode'] ?? 'view'));
      this.uploads.set([]);this.images.set([]);this.category.set('');this.current.data.set(null);
      if(this.id())this.load();else this.current.busy.set(false);
    });
  }
  watch(form:FormRecord<FormControl<Value>>){
    if(this.watched===form)return;
    this.watched=form;
    form.controls['countryOfOrigin'].valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(value=>{
      const code=String(value ?? '').toUpperCase();
      form.controls['originCollection'].setValue(code.length!==2?'':code==='IN'?'indian':'international');
    });
    form.controls['category'].valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(value=>{
      const category=String(value ?? '');if(category===this.category())return;
      this.category.set(category);form.controls['subcategory'].setValue('');
    });
  }
  load(){
    this.current.load(this.service.adminGet(this.id()).pipe(tap(product=>{
      this.category.set(product.category?._id ?? '');
      this.images.set(product.images ?? []);
    })));
  }
  drop(path:string){this.images.update(paths=>paths.filter(value=>value!==path));}
  async save(values:FormValues){
    const files=this.uploads();const images=this.images().filter(path=>!path.endsWith('/placeholder.svg'));
    if(images.length+files.length>5){this.action.error.set('Keep no more than five product images. Remove an existing image before adding another.');return;}
    if(values['originCollection'] && values['originCollection']!==(String(values['countryOfOrigin']).toUpperCase()==='IN'?'indian':'international')){
      this.action.error.set('Choose the collection that matches the verified manufacturing country.');
      return;
    }
    const photoFree=this.current.data()?.imageStatus==='omitted' && !files.length && !images.length && !values['imageVerified'];
    const photoReady=values['imageVerified'] && (images.length || files.length);
    if(values['isPublished'] && (!values['countryOfOrigin'] || !values['originCollection'] || (!photoFree && !photoReady))){
      this.action.error.set('Choose a verified origin and collection, upload a primary image and confirm permission, or uncheck Published to save a draft.');
      return;
    }
    for(const key of ['countryOfOrigin','originCollection','alcoholPercentage','stateOfOrigin']){
      if(values[key]==='' || values[key]==null)delete values[key];
    }
    const removed=this.current.data()?.images.some(path=>!path.endsWith('/placeholder.svg') && !images.includes(path));
    if(removed && !await confirmWith(this.dialog,'Save changes and remove the selected product images?'))return;
    const body={...values,images};
    this.action.send(this.service.save(withImages(body,files),this.id()||undefined),product=>void this.router.navigate(['/admin/products',product._id]),'Product saved.');
  }
  async availability(product:Product){
    if(product.isActive && !await confirmWith(this.dialog,'Deactivate this product in the public catalog?'))return;
    this.action.send(product.isActive?this.service.deactivate(product._id):this.service.activate(product._id),()=>this.load(),'Product status updated.');
  }
  feature(product:Product){this.action.send(this.service.feature(product._id,!product.isFeatured),()=>this.load(),'Featured status updated.');}
}
