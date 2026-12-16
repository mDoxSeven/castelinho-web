import {z} from 'zod';

const name=z.string().trim().min(2,'Informe seu nome completo.').max(100,'Use até 100 caracteres no nome.');
const phone=z.string().max(25).transform(value=>value.replace(/\D/g,''))
  .refine(value=>/^\d{10,11}$/.test(value),'Informe um telefone com DDD.');
export const customerProfileSchema=z.object({name,phone}).strict();
export type CustomerProfileInput=z.infer<typeof customerProfileSchema>;

export const addressSchema=z.object({
  label:z.string().trim().min(1,'Dê um nome ao endereço, como Casa ou Trabalho.').max(40),
  street:z.string().trim().min(2,'Informe a rua.').max(160),
  number:z.string().trim().min(1,'Informe o número ou S/N.').max(20),
  complement:z.string().trim().max(120).default(''),
  reference:z.string().trim().max(200).default(''),
  neighborhood:z.string().trim().min(2,'Informe o bairro.').max(120),
  city:z.string().trim().min(2,'Informe a cidade.').max(120),
  state:z.enum(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'],{error:()=>({message:'Escolha o estado.'})}),
  postalCode:z.string().max(12).transform(value=>value.replace(/\D/g,''))
    .refine(value=>value===''||/^\d{8}$/.test(value),'O CEP deve ter 8 números.').default(''),
  zoneId:z.string().max(80).nullable().default(null),isDefault:z.boolean().default(false),
}).strict();
export const guestAddressSchema=addressSchema.pick({
  street:true,number:true,neighborhood:true,complement:true,reference:true,zoneId:true,
});
export function formatGuestAddress(address:z.infer<typeof guestAddressSchema>){
  return [address.street+', '+address.number,address.complement,address.neighborhood,address.reference?'Referência: '+address.reference:''].filter(Boolean).join(' · ');
}
export type AddressInput=z.infer<typeof addressSchema>;
export type CustomerAddress=AddressInput&{id:string};
export type CustomerProfile={id:string;name:string;phone:string;email:string;createdAt:string};
export type CustomerAccount={customer:CustomerProfile|null;addresses:CustomerAddress[];authenticated:boolean;authMethod:'password';recoveryAvailable:boolean;googleAvailable:boolean;passwordAvailable?:boolean;isAdmin?:boolean};
export function normalizeNeighborhood(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
export function formatAddress(address:AddressInput){
  return [address.street+', '+address.number,address.complement,address.neighborhood,address.city+' - '+address.state,address.postalCode?'CEP '+address.postalCode:'',address.reference?'Referência: '+address.reference:''].filter(Boolean).join(' · ');
}
