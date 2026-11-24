import {z} from 'zod';
export const staffRoles={admin:'Administrador',atendimento:'Atendimento',cozinha:'Cozinha'} as const;
export type StaffRole=keyof typeof staffRoles;
export type StaffMember={id:string;name:string;email:string;role:StaffRole;active:boolean;createdAt:string};
export const staffCreateSchema=z.object({name:z.string().trim().min(2,'Informe o nome.').max(100),email:z.string().trim().email().max(180).transform(v=>v.toLowerCase()),password:z.string().min(12,'Use pelo menos 12 caracteres.').max(128),role:z.enum(['admin','atendimento','cozinha'])}).strict();
export const staffUpdateSchema=staffCreateSchema.omit({email:true,password:true}).extend({active:z.boolean()}).strict();
export const staffSections:Record<StaffRole,readonly string[]>={admin:['overview','orders','kitchen','chat','reports','catalog','delivery','customers','team','settings','integrations'],atendimento:['orders','kitchen','chat'],cozinha:['kitchen','chat']};
