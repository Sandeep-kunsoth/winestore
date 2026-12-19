import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute,Router,RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError,combineLatest,distinctUntilChanged,map } from 'rxjs';
import { Query } from '../../../models/api-response.model';
import { Brand } from '../../../models/brand.model';
import { Category,Subcategory } from '../../../models/category.model';
import { CategoryService } from '../../../core/services/category.service';
import { BrandService } from '../../../core/services/brand.service';
import { SearchService } from '../../../core/services/search.service';
import { ProductService } from '../../../core/services/product.service';
import { AiService,SearchResult } from '../../../core/services/ai.service';
import { Resource } from '../../../shared/workflow';
import { ProductGridComponent } from '../../../shared/components/product-grid/product-grid.component';
import { FilterPanelComponent,filters } from '../../../shared/components/filter-panel/filter-panel.component';
import { SortDropdownComponent } from '../../../shared/components/sort-dropdown/sort-dropdown.component';
import { PaginationComponent } from '../../../shared/components/pagination/pagination.component';
import { ErrorMessageComponent } from '../../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { words } from '../../../shared/components/record-view/record-view.component';
@Component({imports:[RouterLink,ProductGridComponent,FilterPanelComponent,SortDropdownComponent,PaginationComponent,ErrorMessageComponent,SkeletonLoaderComponent,EmptyStateComponent,BreadcrumbComponent],templateUrl:'./catalog.component.html'})
export class CatalogComponent {
  private readonly route=inject(ActivatedRoute);
  private readonly router=inject(Router);
  private readonly search=inject(SearchService);
  private readonly products=inject(ProductService);
  private readonly ai=inject(AiService);
  readonly categories=new Resource<Category[]>(); readonly subcategories=new Resource<Subcategory[]>(); readonly brands=new Resource<Brand[]>();
  readonly page=new Resource<SearchResult>();
  readonly semanticEnabled=signal(false);
  readonly filterQuery=signal<Query>({});
  readonly fixed=signal('');
  readonly filterOpen=signal(false);
  readonly parent=computed(()=>{
    if(!['category','subcategory'].includes(this.fixed()))return undefined;
    const q=this.filterQuery();
    const sub=this.subcategories.data()?.find(s=>s.slug===q['subcategory']);
    return this.categories.data()?.find(c=>q['category'] ? c.slug===q['category'] : c._id===sub?.category);
  });
  readonly children=computed(()=>this.subcategories.data()?.filter(s=>s.category===this.parent()?._id) ?? []);
  readonly heading=computed(()=>{
    const query=this.filterQuery();
    if(this.fixed()==='collection') return words(String(query['collection']))+' collection';
    const list=this.fixed()==='category'?this.categories.data():this.fixed()==='subcategory'?this.children():this.fixed()==='brand'?this.brands.data():null;
    if(this.fixed()) return list?.find(row=>[row.slug,row._id].includes(String(query[this.fixed()])))?.name ?? words(String(query[this.fixed()]));
    return query['q'] ? 'Search results' : 'All beverages';
  });
  constructor() {
    this.ai.status.pipe(takeUntilDestroyed()).subscribe(status=>this.semanticEnabled.set(status.enabled));
    const categoryService=inject(CategoryService);
    this.categories.load(categoryService.list()); this.subcategories.load(categoryService.subcategories()); this.brands.load(inject(BrandService).list());
    combineLatest([this.route.data,this.route.paramMap,this.route.queryParamMap]).pipe(
      map(([data,path,query])=>{
        const fixed=String(data['filter'] ?? '');
        const next:Query={};
        for(const key of [...filters,'sort','q','page','mode']) if(query.has(key)) next[key]=query.get(key);
        if(path.has('parent')) next['category']=path.get('parent');
        if(fixed) next[fixed]=path.get('slug') ?? String(data['value'] ?? '');
        return {fixed,next};
      }),
      distinctUntilChanged((a,b)=>a.fixed===b.fixed && JSON.stringify(a.next)===JSON.stringify(b.next)),
      takeUntilDestroyed(),
    ).subscribe(({fixed,next})=>{this.fixed.set(fixed);this.filterQuery.set(next);this.load();});
  }
  load(){
    const {mode,...query}=this.filterQuery();
    if(query['q'] && mode==='semantic'){
      const input={...query,limit:16};
      this.page.load(this.ai.search(input).pipe(catchError(()=>this.search.search(input).pipe(
        map(result=>({...result,mode:'keyword' as const})),
      ))),true);
      return;
    }
    const request=this.fixed()==='collection' && !query['q']
      ? this.products.list({...query,limit:16},'/collections/'+query['collection'])
      : this.search.search({...query,limit:16});
    this.page.load(request,true);
  }
  scopedSearch(event:Event, text:string){
    event.preventDefault();
    this.update({q:text.trim()});
  }
  update(query:Query) {
    if(this.route.snapshot.paramMap.has('parent')) delete query['category'];
    if(this.fixed()) delete query[this.fixed()];
    const populated=Object.fromEntries(Object.entries(query).map(([key,value])=>[key,value===''?null:value]));
    void this.router.navigate([], {relativeTo:this.route,queryParams:{page:null,...populated},queryParamsHandling:'merge'});
  }
}
