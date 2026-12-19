export interface Reply { _id?:string; message:string; role?:string; createdAt:string; }
export interface Ticket { _id:string; ticketNumber?:string; subject:string; category:string; message:string; status:string; replies:Reply[]; createdAt:string; }
