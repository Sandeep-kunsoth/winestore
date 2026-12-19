export interface Review { _id:string; rating:number; title:string; comment:string; moderationStatus?:string; product:string; createdAt:string; verifiedDemoOrder?:boolean; withdrawnAt?:string|null; }
