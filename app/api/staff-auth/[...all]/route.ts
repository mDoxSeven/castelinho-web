import {z} from 'zod';
import {staffAuth,currentStaff} from '@/lib/staff-auth';
import {HttpError,siteOrigin,limit} from '@/lib/server';
export const dynamic='force-dynamic';
const allowed=new Set(['sign-in/email','sign-out','change-password']);
export async function POST(request:Request,context:{params:Promise<{all:string[]}>}){
  try{
    const path=(await context.params).all.join('/');
    if(!allowed.has(path))throw new HttpError(404,'Operação não disponível para a equipe.');
    if(request.headers.get('origin')!==siteOrigin(request))throw new HttpError(403,'Origem não autorizada.');
    if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'Envie dados em JSON.');
    const raw=await request.clone().text();if(raw.length>12000)throw new HttpError(413,'Dados muito grandes.');
    if(path==='sign-in/email')z.object({email:z.string().email().max(180),password:z.string().min(1).max(128)}).strict().parse(JSON.parse(raw));
    if(path==='change-password'&&!await currentStaff(request))throw new HttpError(403,'Entre na Área da equipe.');
    await limit(request,'staff-auth:'+path,path==='sign-in/email'?20:40);
    const auth=staffAuth(request);const response=await auth.handler(request);
    if(path==='sign-in/email'&&response.ok){
      const cookie=response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
      const headers=new Headers(request.headers);headers.set('Cookie',cookie);
      if(!await currentStaff(new Request(request.url,{headers}))){
        await auth.api.signOut({headers});throw new HttpError(403,'Acesso não autorizado. Fale com o responsável pela pizzaria.');
      }
    }
    response.headers.set('Cache-Control','no-store');return response;
  }catch(error){return Response.json({error:error instanceof HttpError?error.message:error instanceof z.ZodError?'Confira seu e-mail e senha.':'Não foi possível entrar agora.'},{status:error instanceof HttpError?error.status:error instanceof z.ZodError||error instanceof SyntaxError?400:500,headers:{'Cache-Control':'no-store'}});}
}
