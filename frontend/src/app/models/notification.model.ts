export interface Notification { _id:string; title:string; message:string; type:string; readAt:string|null; createdAt:string; }
export interface Unread { unreadCount:number; }
