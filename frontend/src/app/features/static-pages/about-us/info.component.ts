import { Component,computed,inject } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { PublicSettings,SettingsService } from '../../../core/services/settings.service';
import { Resource } from '../../../shared/workflow';
const pages:Record<string,{title:string;sections:{heading:string;text:string}[]}>={
  about:{title:'About Winestore',sections:[{heading:'An academic demonstration',text:'Winestore is a portfolio project that demonstrates catalog discovery, account management and store administration using fictional beverage records.'},{heading:'The catalog',text:'Use categories, origins and brands to explore the catalog. Prices, ratings and availability come from the current demonstration database.'}]},
  contact:{title:'Contact',sections:[{heading:'Demonstration support',text:'Sign in to open a support ticket. Use fictional details when describing a transaction or an address.'}]},
  faq:{title:'Frequently asked questions',sections:[{heading:'Can I browse without an account?',text:'Yes. An account is required to use the wishlist, cart and customer dashboard.'},{heading:'Will an order be shipped?',text:'No. Ordering, payments, tracking and invoices are simulations.'},{heading:'Why is demo checkout unavailable?',text:'Checkout requires an enabled local sandbox and verified account and destination fixture eligibility.'}]},
  privacy:{title:'Privacy policy',sections:[{heading:'Account and activity data',text:'This prototype stores contact and account data, saved addresses and customer activity so the demonstration can run. Use fictional details in the local environment.'},{heading:'Session data',text:'The server uses an HttpOnly cookie for refresh and the browser holds the access token in memory. You can clear your browsing history or deactivate your account from the account dashboard.'}]},
  terms:{title:'Terms and conditions',sections:[{heading:'Academic use',text:'The website is for academic demonstration. Catalog entries are fictional. Prices and order totals are demonstration values in INR.'},{heading:'Checkout',text:'Use permitted local fixtures. All checkout, payments, refunds, delivery labels and invoices describe a simulation.'}]},
  cancellation:{title:'Cancellation policy',sections:[{heading:'Simulated orders',text:'Eligible demonstration orders can be cancelled from your order details. The server checks the current order status and records any simulated refund.'}]},
  'responsible-consumption':{title:'Responsible consumption',sections:[{heading:'Catalog and eligibility',text:'Alcoholic and non-alcoholic entries are marked in the catalog. Public browsing is available to guests. Restricted demo operations require verified account and regional eligibility.'},{heading:'Regional rules',text:'The prototype uses draft rules for administration and does not publish them as legal guidance.'}]},
  forbidden:{title:'Access unavailable',sections:[{heading:'Account access',text:'The current account cannot open this page.'}]},
  'not-found':{title:'Page not found',sections:[{heading:'Continue exploring',text:'Check the address or go back to the catalog.'}]},
};
@Component({imports:[RouterLink],template:`
<article class="wrap page"><div class="prose"><p class="eyebrow">Winestore</p><h1>{{page().title}}</h1>
@for(item of page().sections;track item.heading){<h2>{{item.heading}}</h2><p>{{item.text}}</p>}
@if(key()==='contact') {
@if(settings.data()?.contactInformation;as info){<p>{{info}}</p>}@if(settings.data()?.supportEmail;as email){<p><a [href]="'mailto:'+email">{{email}}</a></p>}
@if(settings.data()?.featureFlags?.supportEnabled!==false){<a class="button" routerLink="/account/support">Open support tickets</a>}
} @else {<a routerLink="/catalog">Browse catalog</a>}
</div></article>`})
export class InfoComponent {
  private readonly route=inject(ActivatedRoute);
  private readonly data=toSignal(this.route.data,{initialValue:this.route.snapshot.data});
  readonly key=computed(()=>String(this.data()['page'] ?? 'not-found'));readonly page=computed(()=>pages[this.key()] ?? pages['not-found']);
  readonly settings=new Resource<PublicSettings>();
  constructor(){this.settings.load(inject(SettingsService).publicSettings);}
}
