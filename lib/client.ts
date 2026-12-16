'use client';
import { useCallback,useEffect,useState } from 'react';
import type { Catalog,Promotion,Settings } from './domain';
import type {StaffMember} from './staff-domain';
export type Store={settings:Settings;catalog:Catalog;promotion?:Promotion|null;open:boolean;pixAvailable:boolean;admin:boolean;staff?:StaffMember|null;customer?:{name:string}|null};
export async function api<T=any>(path:string,options:RequestInit={}):Promise<T>{
  const response=await fetch('/api/'+path,{...options,headers:{'Content-Type':'application/json',...options.headers},cache:'no-store'});
  const result:any=await response.json();if(!response.ok)throw Object.assign(new Error(result.error??'Não foi possível concluir.'),{status:response.status});return result as T;
}
export function useStore(){
  const [store,setStore]=useState<Store|null>(null),[error,setError]=useState('');
  const reload=useCallback(async()=>{try{setStore(await api<Store>('store'));setError('');}catch(e){setError((e as Error).message);}},[]);
  useEffect(()=>{void reload();},[reload]);return {store,setStore,error,reload};
}
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function csvDownload(name:string,rows:unknown[][]){
  const csv='\uFEFF'+rows.map(row=>row.map(value=>{let s=String(value??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
