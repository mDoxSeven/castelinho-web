import {customerAuth,recoveryAvailable,googleAvailable} from '@/lib/customer-auth';
import {HttpError,limit,siteOrigin} from '@/lib/server';
import {customerProfileSchema} from '@/lib/customer-domain';
import {z} from 'zod';

export const dynamic='force-dynamic';
const allowed=new Set(['sign-up/email','sign-in/email','sign-in/social','callback/google','sign-out','get-session','change-password','request-password-reset','reset-password']);
async function handle(request:Request,context:{params:Promise<{all:string[]}>}){
  try{
    const path=(await context.params).all.join('/');
    if(!allowed.has(path))return Response.json({error:'Operação não disponível.'},{status:404});
    if((path==='sign-in/social'||path==='callback/google')&&!googleAvailable())throw new HttpError(503,'O login com Google ainda está sendo configurado. Use e-mail e senha.');
    if(request.method==='POST'&&path!=='callback/google'){
      if(request.headers.get('origin')!==siteOrigin(request))throw new HttpError(403,'Origem não autorizada.');
      if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'Envie dados em JSON.');
      if(Number(request.headers.get('content-length')??0)>12000)throw new HttpError(413,'Dados muito grandes.');
      const raw=await request.clone().text();if(raw.length>12000)throw new HttpError(413,'Dados muito grandes.');
      if(path==='sign-up/email'){
        const input=JSON.parse(raw);customerProfileSchema.parse({name:input.name,phone:input.phone});z.string().email().max(180).parse(input.email);
      }
      if(path==='request-password-reset'&&!recoveryAvailable())throw new HttpError(503,'A recuperação por e-mail ainda não está disponível. Fale com a pizzaria.');
      await limit(request,'customer-auth:'+path,path==='sign-up/email'?6:path==='sign-in/email'?25:40);
    }else if(path!=='get-session'&&path!=='callback/google')return Response.json({error:'Método não permitido.'},{status:405});
    const response=await customerAuth(request).handler(request);
    response.headers.set('Cache-Control','no-store');response.headers.set('Referrer-Policy','no-referrer');
    return response;
  }catch(error){
    if(error instanceof z.ZodError)return Response.json({error:error.issues[0]?.message??'Confira os campos.'},{status:400});
    if(error instanceof SyntaxError)return Response.json({error:'Dados inválidos.'},{status:400});
    return Response.json({error:error instanceof HttpError?error.message:'Não foi possível acessar sua conta agora. Tente novamente.'},{status:error instanceof HttpError?error.status:500,headers:{'Cache-Control':'no-store'}});
  }
}
export const GET=handle;export const POST=handle;
