'use client';
import {useState} from 'react';
import {z} from 'zod';
import {customerProfileSchema,guestAddressSchema} from '@/lib/customer-domain';

const key='castelinho-guest-details';
const detailsSchema=z.object({
  ...customerProfileSchema.shape,
  email:z.string().trim().max(180).optional(),
  address:guestAddressSchema.optional(),
});
type Details=z.infer<typeof detailsSchema>;

export function readGuestDetails():Details|false|null {
  try {
    const raw=localStorage.getItem(key);
    if(raw==='false')return false;
    return raw?detailsSchema.parse(JSON.parse(raw)):null;
  } catch {return null;}
}

export function saveGuestDetails(details:Details|false){
  try {
    if(details===false){
      localStorage.setItem(key,'false');
    }else{
      const previous=readGuestDetails();
      const same=previous&&previous.phone===details.phone?previous:null;
      const next=detailsSchema.parse({
        name:details.name,phone:details.phone,
        email:details.email||same?.email,
        address:details.address??same?.address,
      });
      localStorage.setItem(key,JSON.stringify(next));
    }
    return true;
  } catch {return false;}
}

export function ForgetGuestDetails({onForget,disabled}:{onForget?:()=>void;disabled?:boolean}){
  const [visible,setVisible]=useState(()=>Boolean(readGuestDetails()));
  const [message,setMessage]=useState('');
  function forget(){
    if(!window.confirm('Apagar os dados de preenchimento automático deste navegador? Você ainda poderá acompanhar o último pedido.'))return;
    if(!saveGuestDetails(false)){
      setMessage('Não foi possível apagar os dados. Verifique as permissões do navegador.');
      return;
    }
    setVisible(false);
    setMessage('Dados de preenchimento apagados.');
    onForget?.();
  }
  return <>{visible&&<button type="button" disabled={disabled} className="text-button" onClick={forget}>Apagar dados salvos</button>}
    {message&&<small role="status">{message}</small>}</>;
}
