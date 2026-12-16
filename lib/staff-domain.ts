import {z} from 'zod';
export const staffRoles={admin:'Administrador',atendimento:'Atendimento',cozinha:'Cozinha'} as const;
export type StaffRole=keyof typeof staffRoles;
export const permissionLabels={store:'Abrir, pausar e ajustar o prazo da loja',catalog:'Gerenciar cardápio e preços',delivery:'Gerenciar bairros e taxas',reports:'Consultar e exportar relatórios',customers:'Consultar cadastros de clientes',payments:'Confirmar forma de pagamento e recebimento',cancel:'Cancelar pedidos',print:'Imprimir pedidos e comprovantes'} as const;
export type StaffPermission=keyof typeof permissionLabels;
export type StaffMember={id:string;name:string;email:string;role:StaffRole;active:boolean;createdAt:string;permissions?:StaffPermission[]};
export const defaultPermissions=(role:StaffRole):StaffPermission[]=>role==='admin'?Object.keys(permissionLabels) as StaffPermission[]:role==='atendimento'?['payments','cancel','print']:['print'];
export const can=(staff:StaffMember|null|undefined,permission:StaffPermission)=>Boolean(staff&&(staff.role==='admin'||(staff.permissions??defaultPermissions(staff.role)).includes(permission)));
export const staffCreateSchema=z.object({name:z.string().trim().min(2,'Informe o nome.').max(100),email:z.string().trim().email().max(180).transform(v=>v.toLowerCase()),password:z.string().min(12,'Use pelo menos 12 caracteres.').max(128),role:z.enum(['admin','atendimento','cozinha']),permissions:z.array(z.enum(['store','catalog','delivery','reports','customers','payments','cancel','print'])).max(8).optional()}).strict();
export const staffUpdateSchema=staffCreateSchema.omit({email:true,password:true}).extend({active:z.boolean()}).strict();
export const staffSections:Record<StaffRole,readonly string[]>={admin:['overview','orders','kitchen','chat','reports','catalog','delivery','customers','team','settings','integrations'],atendimento:['orders','kitchen','chat'],cozinha:['kitchen','chat']};
export function sectionsFor(staff:StaffMember){return [...new Set([...staffSections[staff.role],...(['reports','catalog','delivery','customers'] as const).filter(p=>can(staff,p)),...(can(staff,'print')||can(staff,'store')?['operation']:[])])];}
