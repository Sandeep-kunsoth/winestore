export interface Address {
  _id: string; recipientName: string; phoneNumber: string; line1: string; line2?: string; landmark?: string;
  state: string; city: string; postalCode: string; addressType: 'home' | 'work' | 'other'; isDefault: boolean;
}
export type AddressInput = Omit<Address, '_id'>;
