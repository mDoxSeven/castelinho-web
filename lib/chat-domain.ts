import {z} from 'zod';
export const chatInput=z.object({body:z.string().trim().min(1,'Escreva sua mensagem.').max(2000,'Use até 2.000 caracteres.').refine(value=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value),'A mensagem contém caracteres inválidos.'),clientKey:z.string().uuid()}).strict();
export const chatReadInput=z.object({lastReadId:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)}).strict();
export type ChatAudience='customer'|'staff';
export type ChatMessage={id:number;body:string;author:string;authorRole:string;mine:boolean;createdAt:string};
export type ChatSummary={latestId:number;unread:number;otherReadId:number};
export type ChatPage=ChatSummary&{messages:ChatMessage[];hasMore:boolean};
export type ChatRoom={id:string;number:number;customerName:string;status:string;mode:string;lastMessage:string;lastAt:string;unread:number;needsReply:boolean};
export type ChatInbox={rooms:ChatRoom[];totalUnread:number;unreadConversations:number;page:number;hasMore:boolean};
