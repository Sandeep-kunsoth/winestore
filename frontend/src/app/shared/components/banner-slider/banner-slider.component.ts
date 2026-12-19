import { Component,computed,input,signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-angular';
import { Banner } from '../../../models/banner.model';
import { imageUrl } from '../../../core/services/api.service';
const editorial='/images/catalog-editorial.webp';
@Component({selector:'ws-banner-slider',imports:[RouterLink,LucideAngularModule],template:`
<section class="hero" aria-label="Featured catalog" aria-roledescription="carousel">
  <div class="hero-copy" aria-live="polite">
    <p class="eyebrow">The beverage catalogue</p>
    <h1>{{banner()?.title || 'Explore the beverage catalogue'}}</h1>
    <p>{{banner()?.subtitle || 'Explore beverages by origin, category and style. All prices are for demonstration.'}}</p>
    <div class="actions">
      <a class="button" [routerLink]="link()">Browse catalog <lucide-icon [img]="arrow" [size]="17" /></a>
      <a class="hero-alt" routerLink="/international">Explore collections</a>
    </div>
    @if(banners().length>1) {
      <div class="hero-paging"><button class="icon-button" aria-label="Previous banner" (click)="move(-1)"><lucide-icon [img]="previous" [size]="17" /></button>
      <span>{{position()+1}} / {{banners().length}}</span><button class="icon-button" aria-label="Next banner" (click)="move(1)"><lucide-icon [img]="next" [size]="17" /></button></div>
    }
  </div>
  <div class="hero-image"><img [src]="src()" [alt]="alt()" fetchpriority="high" (error)="fallback($event)"></div>
</section>`})
export class BannerSliderComponent {
  readonly banners=input<Banner[]>([]); readonly index=signal(0);
  readonly position=computed(()=>this.index() % Math.max(1,this.banners().length));
  readonly banner=computed(()=>this.banners().at(this.position()));
  readonly src=computed(()=>this.banner()?.imagePath?.endsWith('/placeholder.svg')?editorial:imageUrl(this.banner()?.imagePath,editorial));
  readonly alt=computed(()=>this.src()===editorial?'Editorial still life with three unlabelled beverage bottles':this.banner()?.imageAlt ?? '');
  readonly link=computed(()=>{const value=this.banner()?.linkPath;return value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/catalog';});
  readonly arrow=ArrowRight; readonly previous=ChevronLeft; readonly next=ChevronRight;
  move(delta:number) { this.index.update(index=>(index+delta+this.banners().length)%this.banners().length); }
  fallback(event:Event) { const image=event.target as HTMLImageElement; if(!image.src.endsWith(editorial)) image.src=editorial; }
}
