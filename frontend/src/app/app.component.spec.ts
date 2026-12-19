import { provideHttpClient,withInterceptors } from '@angular/common/http';
import { HttpTestingController,provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { webcrypto } from 'node:crypto';
import { AuthService } from './core/services/auth.service';
import { ApiService, imageUrl, productPlaceholder } from './core/services/api.service';
import { AiService } from './core/services/ai.service';
import { IdempotencyService } from './core/services/idempotency.service';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { ApiError,errorInterceptor } from './core/interceptors/error.interceptor';
import { RecordFormComponent } from './shared/components/record-form/record-form.component';
import { ChartCardComponent } from './shared/components/chart-card/chart-card.component';
import { formatPaise } from './shared/pipes/price.pipe';

const user={_id:'fixture-user',role:'customer' as const,email:'fixture@example.test',emailVerified:true,fullName:'Fictional User',status:'active'};
const session=(accessToken:string)=>({user,role:user.role,redirectPath:'/',accessToken,expiresIn:900});
const envelope=<T>(data:T)=>({success:true,message:'OK',data});

describe('API integration',()=>{
  let http:HttpTestingController;
  beforeEach(()=>{
    localStorage.clear();sessionStorage.clear();
    TestBed.configureTestingModule({providers:[provideRouter([]),provideHttpClient(withInterceptors([errorInterceptor,authInterceptor])),provideHttpClientTesting()]});
    http=TestBed.inject(HttpTestingController);
  });
  afterEach(()=>{http.verify();vi.unstubAllGlobals();});

  it('rotates a refresh cookie once for concurrent expired access requests and replays each once',async()=>{
    const auth=TestBed.inject(AuthService);
    const api=TestBed.inject(ApiService);
    const login=firstValueFrom(auth.login({email:user.email,password:'TestPassword1!'}));
    const request=http.expectOne('/api/auth/login');
    expect(request.request.withCredentials).toBe(true);
    expect(request.request.headers.get('X-CSRF-Protection')).toBe('1');
    request.flush(envelope(session('first-token')));
    await login;
    const one=firstValueFrom(api.get<string>('/users/profile',{},true));
    const two=firstValueFrom(api.get<string>('/cart',{},true));
    for(const path of ['/api/users/profile','/api/cart']){
      const failed=http.expectOne(path);
      expect(failed.request.headers.get('Authorization')).toBe('Bearer first-token');
      failed.flush({message:'Sign in to continue.'},{status:401,statusText:'Unauthorized'});
    }
    const refresh=http.expectOne('/api/auth/refresh');
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.headers.get('X-CSRF-Protection')).toBe('1');
    refresh.flush(envelope(session('rotated-token')));
    await vi.waitFor(()=>{
      for(const path of ['/api/users/profile','/api/cart']){
        const replay=http.expectOne(path);
        expect(replay.request.headers.get('Authorization')).toBe('Bearer rotated-token');
        replay.flush(envelope('updated'));
      }
    });
    await expect(Promise.all([one,two])).resolves.toEqual(['updated','updated']);
    expect(JSON.stringify(localStorage)).not.toContain('rotated-token');
    expect(auth.user()?.email).toBe(user.email);
  });

  it('shows the backend ownership error without attempting refresh',async()=>{
    const result=firstValueFrom(TestBed.inject(ApiService).get('/addresses/fixture',{},true));
    http.expectOne('/api/addresses/fixture').flush({message:'Address not found.',data:null},{status:404,statusText:'Not Found'});
    await expect(result).rejects.toMatchObject({status:404,message:'Address not found.'});
    http.expectNone('/api/auth/refresh');
  });

  it('preserves a recoverable operation key across retries and clears it after success',async()=>{
    vi.stubGlobal('crypto',webcrypto);
    const idempotency=TestBed.inject(IdempotencyService);
    const api=TestBed.inject(ApiService);
    const body={quantity:3,reason:'Fixture correction'};
    const send=(key:string)=>api.data('PATCH','/admin/inventory/example/adjust',body,key);
    let key:string|null=null;
    const failed=idempotency.run('adjust:example',body,send);
    const expected=expect(failed).rejects.toMatchObject({status:503});
    await vi.waitFor(()=>{
      const request=http.expectOne('/api/admin/inventory/example/adjust');
      key=request.request.headers.get('Idempotency-Key');
      expect(key).toMatch(/^[0-9a-f-]+$/);
      request.flush({message:'Operation is recoverable.'},{status:503,statusText:'Service Unavailable'});
    });
    await expected;
    const recovered=idempotency.run('adjust:example',body,send);
    await vi.waitFor(()=>{
      const request=http.expectOne('/api/admin/inventory/example/adjust');
      expect(request.request.headers.get('Idempotency-Key')).toBe(key);
      request.flush(envelope({updatedValue:3}));
    });
    await expect(recovered).resolves.toEqual({updatedValue:3});
    expect(sessionStorage.length).toBe(0);
  });

  it('sends no automatic replay for a 429 mutation response',async()=>{
    const pending=firstValueFrom(TestBed.inject(ApiService).data('POST','/wishlist/items',{productId:'fixture'}));
    http.expectOne('/api/wishlist/items').flush(null,{status:429,statusText:'Rate limited'});
    await expect(pending).rejects.toBeInstanceOf(ApiError);
    http.expectNone('/api/wishlist/items');
  });

  it('shares the Express AI status request and tolerates an outage',async()=>{
    const service=TestBed.inject(AiService);
    const one=firstValueFrom(service.status);
    const two=firstValueFrom(service.status);
    http.expectOne('/api/ai/status').flush(null,{status:503,statusText:'Service unavailable'});
    await expect(Promise.all([one,two])).resolves.toEqual([
      {enabled:false,available:false},{enabled:false,available:false},
    ]);
  });

  it('sends a bearer token only when chat requests an account-specific order',async()=>{
    const auth=TestBed.inject(AuthService);
    const service=TestBed.inject(AiService);
    const login=firstValueFrom(auth.login({email:user.email,password:'TestPassword1!'}));
    http.expectOne('/api/auth/login').flush(envelope(session('fixture-access')));
    await login;
    const publicReply=firstValueFrom(service.chat('Help with my password'));
    const publicRequest=http.expectOne('/api/ai/chat');
    expect(publicRequest.request.headers.has('Authorization')).toBe(false);
    publicRequest.flush(envelope({answer:'Help',matched:true}));
    await publicReply;
    const privateReply=firstValueFrom(service.chat('Order status','000000000000000000000001'));
    const privateRequest=http.expectOne('/api/ai/chat');
    expect(privateRequest.request.headers.get('Authorization')).toBe('Bearer fixture-access');
    expect(privateRequest.request.body.orderId).toBe('000000000000000000000001');
    privateRequest.flush(envelope({answer:'Simulated order',matched:true}));
    await privateReply;
  });
});

describe('Design system',()=>{
  it('uses HTTPS cloud media and the same-origin local catalog paths',()=>{
    const cloud='https://res.cloudinary.com/demo/image/upload/v123/winestore/products/example.webp';
    expect(imageUrl(cloud)).toBe(cloud);
    expect(imageUrl('/uploads/products/wines/red-wine/sample-750ml.webp')).toBe('/uploads/products/wines/red-wine/sample-750ml.webp');
    expect(imageUrl('/uploads/products/../red-wine/sample-750ml.webp')).toBe(productPlaceholder);
    expect(imageUrl('/uploads/products/wines/red-wine/other.svg')).toBe(productPlaceholder);
    expect(imageUrl('/uploads/products/fixture.webp')).toBe('/uploads/products/fixture.webp');
    expect(imageUrl('http://insecure.example.com/test.webp')).toBe(productPlaceholder);
    expect(imageUrl('https://user:secret@example.com/test.webp')).toBe(productPlaceholder);
    expect(imageUrl('//untrusted.example.com/test.webp')).toBe(productPlaceholder);
  });
  it('renders an explicit empty chart and opts out of canvas creation',()=>{
    const test=TestBed.createComponent(ChartCardComponent);
    test.componentRef.setInput('title','Simulated orders');
    test.componentRef.setInput('labels',['Pending']);
    test.componentRef.setInput('series',[{label:'Orders',values:[0]}]);
    test.detectChanges();
    expect(test.nativeElement.textContent).toContain('No observations');
    expect(test.nativeElement.querySelector('canvas')).toBeNull();
  });
  it('keeps paise exact beyond Number.MAX_SAFE_INTEGER',()=>{
    expect(formatPaise('900719925474099312')).toBe('₹9,00,71,99,25,47,40,993.12');
  });
  it('validates the form number and preserves the zero used for stock correction',()=>{
    const test=TestBed.createComponent(RecordFormComponent);
    test.componentRef.setInput('fields',[{key:'quantity',label:'Quantity',type:'number',required:true,min:0}]);
    test.detectChanges();
    const component=test.componentInstance;
    const submit=vi.fn();
    component.submitted.subscribe(submit);
    component.form.controls['quantity'].setValue(-1);
    component.submit();
    expect(submit).not.toHaveBeenCalled();
    component.form.controls['quantity'].setValue(0);
    component.submit();
    expect(submit).toHaveBeenCalledWith({quantity:0});
  });
});
