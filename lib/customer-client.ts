'use client';
import {createAuthClient} from 'better-auth/client';
import {api} from './client';
import type {CustomerAccount} from './customer-domain';
export const customerAuthClient=createAuthClient({basePath:'/api/customer-auth'});
export const loadAccount=()=>api<CustomerAccount>('account');
const messages:Record<string,string>={
  INVALID_EMAIL_OR_PASSWORD:'E-mail ou senha incorretos.',INVALID_PASSWORD:'Senha incorreta.',
  USER_NOT_FOUND:'E-mail ou senha incorretos.',PASSWORD_TOO_SHORT:'Use uma senha com pelo menos 12 caracteres.',
  PASSWORD_TOO_LONG:'Use uma senha com até 128 caracteres.',
  USER_ALREADY_EXISTS:'Este e-mail já tem um cadastro. Entre na sua conta.',USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:'Este e-mail já tem um cadastro. Entre na sua conta.',
  INVALID_EMAIL:'Confira seu e-mail.',INVALID_TOKEN:'Esse link não é válido ou já expirou. Peça um novo link.',
  SESSION_EXPIRED:'Sua sessão expirou. Entre novamente.',
};
export async function authRequest(path:string,payload:unknown){
  const response=await fetch('/api/customer-auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'same-origin'});
  const result:any=await response.json();
  if(!response.ok)throw new Error(result.error??messages[result.code]??'Não foi possível concluir. Confira os dados e tente novamente.');
  return result;
}
export async function logoutCustomer(){await authRequest('sign-out',{});localStorage.removeItem('castelinho-order');}
export function safeReturn(value:string|null){
  if(!value?.startsWith('/'))return '/';
  try{const parsed=new URL(value,'https://local.invalid');return parsed.origin==='https://local.invalid'&&!parsed.pathname.startsWith('/api/')?parsed.pathname+parsed.search+parsed.hash:'/';}catch{return '/';}
}
