'use client';
export async function staffAuthRequest(path:string,payload:unknown){
  const response=await fetch('/api/staff-auth/'+path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error??(data.code==='INVALID_EMAIL_OR_PASSWORD'?'E-mail ou senha incorretos.':data.code==='INVALID_PASSWORD'?'Senha atual incorreta.':'Não foi possível concluir. Confira os dados e tente novamente.'));
  return data;
}
export const logoutStaff=()=>staffAuthRequest('sign-out',{});
