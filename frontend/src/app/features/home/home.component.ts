import { Component,DestroyRef,computed,effect,inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { UserService } from '../../core/services/user.service';
import { BannerService } from '../../core/services/banner.service';
import { CategoryService } from '../../core/services/category.service';
import { ProductService } from '../../core/services/product.service';
import { SettingsService,PublicSettings } from '../../core/services/settings.service';
import { Banner } from '../../models/banner.model';
import { Category, Subcategory } from '../../models/category.model';
import { Product } from '../../models/product.model';
import { Page,Query } from '../../models/api-response.model';
import { Resource } from '../../shared/workflow';
import { BannerSliderComponent } from '../../shared/components/banner-slider/banner-slider.component';
import { CategoryCardComponent } from '../../shared/components/category-card/category-card.component';
import { ProductSliderComponent } from '../../shared/components/product-slider/product-slider.component';
import { ErrorMessageComponent } from '../../shared/components/error-message/error-message.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
@Component({imports:[RouterLink,BannerSliderComponent,CategoryCardComponent,ProductSliderComponent,ErrorMessageComponent,SkeletonLoaderComponent],templateUrl:'./home.component.html',styleUrl:'./home.component.scss'})
export class HomeComponent {
  private readonly auth=inject(AuthService);
  private readonly users=inject(UserService);
  private readonly destroy=inject(DestroyRef);
  private readonly bannerService=inject(BannerService);
  private readonly products=inject(ProductService);
  readonly settings=new Resource<PublicSettings>();
  readonly banners=new Resource<Banner[]>();
  readonly heroes=computed(()=>this.banners.data()?.filter(banner=>banner.displayPosition==='hero') ?? []);
  readonly additional=computed(()=>this.banners.data()?.filter(banner=>banner.displayPosition!=='hero') ?? []);
  readonly categories=new Resource<Category[]>();
  private readonly taxonomy=inject(CategoryService);
  readonly shelves=new Resource<{category:Category; children:Subcategory[]; products:Product[]}[]>();
  readonly recent=new Resource<Product[]>();
  readonly recentItems=computed(()=>this.auth.user()?.role==='customer'?this.recent.data() ?? []:this.users.guestRecent());
  readonly sections=[
    {title:'Featured beverages',link:'/catalog',suffix:'/featured',data:new Resource<Page<Product>>(),query:{}},
    {title:'Indian Collection',link:'/indian',suffix:'/collections/indian',data:new Resource<Page<Product>>(),query:{}},
    {title:'International Collection',link:'/international',suffix:'/collections/international',data:new Resource<Page<Product>>(),query:{}},
    {title:'New arrivals',link:'/catalog',suffix:'/new-arrivals',data:new Resource<Page<Product>>(),query:{sort:'latest'}},
    {title:'Non-alcoholic collection',link:'/catalog',suffix:'',data:new Resource<Page<Product>>(),query:{classification:'non-alcoholic'}},
  ];
  constructor() {
    const settings=inject(SettingsService).publicSettings;
    this.settings.load(settings);

    settings.pipe(catchError(()=>of(null)),takeUntilDestroyed(this.destroy)).subscribe(config=>this.load(config));
    effect(()=>{ if(this.auth.user()?.role==='customer') this.recent.load(this.users.viewed(), true); });
  }
  load(config = this.settings.data()) {
    if(config?.featureFlags.catalogEnabled!==false){
      const main=this.taxonomy.list().pipe(shareReplay({bufferSize:1,refCount:true}));
      this.categories.load(main);
      this.shelves.load(forkJoin([main,this.taxonomy.subcategories()]).pipe(
        switchMap(([entries,children])=>entries.length ? forkJoin(entries.map(category=>
          this.products.list({category:category.slug,limit:4}).pipe(map(page=>({
            category,children:children.filter(child=>child.category===category._id),products:page.items,
          })))
        )) : of([])),
      ));
    }
    if (config?.homepage.showBanners!==false) this.banners.load(this.bannerService.list());
    for(const section of this.sections) if(this.visible(section.suffix,config)) section.data.load(this.products.list({limit:8,...section.query} as Query,section.suffix));
  }
  visible(suffix:string,config = this.settings.data()) {
    return config?.featureFlags.catalogEnabled!==false && (suffix!=='/featured' || config?.homepage.showFeatured!==false) &&
      (suffix!=='/new-arrivals' || config?.homepage.showNewArrivals!==false);
  }
  query(section:{query:unknown}) { return section.query as Record<string,string>; }
}
