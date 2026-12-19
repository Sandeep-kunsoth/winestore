import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { Address, AddressInput } from '../../models/address.model';
import { endpoints as e, endpointId } from '../constants/api-endpoints';
@Injectable({providedIn:'root'})
export class AddressService {
  private readonly api = inject(ApiService);
  list() { return this.api.get<Address[]>(e.addresses,{},true); }
  get(id:string) { return this.api.get<Address>(endpointId(e.addresses,id),{},true); }
  save(body:Partial<AddressInput>,id?:string) { return this.api.data<Address>(id?'PATCH':'POST',id?endpointId(e.addresses,id):e.addresses,body); }
  setDefault(id:string) { return this.api.data<Address>('PATCH',endpointId(e.addresses,id)+'/default'); }
  remove(id:string) { return this.api.data<null>('DELETE',endpointId(e.addresses,id)); }
}
