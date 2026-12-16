import {betterAuth} from 'better-auth';
import {drizzleAdapter} from 'better-auth/adapters/drizzle';
import {createHmac} from 'node:crypto';
import {staffAuthUser,staffAuthSession,staffAuthAccount,staffAuthVerification} from '@/db/schema';
import {authDatabase} from './database';
import {database,runtime,siteOrigin,HttpError} from './server';
import {defaultPermissions,type StaffMember,type StaffRole} from './staff-domain';

export function staffAuth(request:Request,allowCreate=false){
  const env=runtime();
  if(!env.BETTER_AUTH_SECRET||env.BETTER_AUTH_SECRET.length<32)throw new HttpError(503,'O acesso da equipe ainda não está configurado.');
  const origin=siteOrigin(request);
  return betterAuth({
    appName:'Castelinho · Equipe',baseURL:origin,basePath:'/api/staff-auth',trustedOrigins:[origin],
    secret:createHmac('sha256',env.BETTER_AUTH_SECRET).update('castelinho-staff-v1').digest('hex'),
    database:drizzleAdapter(authDatabase(),{provider:'sqlite',transaction:false,schema:{user:staffAuthUser,session:staffAuthSession,account:staffAuthAccount,verification:staffAuthVerification}}),
    emailAndPassword:{enabled:true,disableSignUp:!allowCreate,minPasswordLength:12,maxPasswordLength:128,autoSignIn:false,requireEmailVerification:false},
    session:{expiresIn:60*60*8,disableSessionRefresh:true,cookieCache:{enabled:false}},
    advanced:{cookiePrefix:'castelinho_staff',useSecureCookies:origin.startsWith('https://'),defaultCookieAttributes:{httpOnly:true,sameSite:'lax'}},
    account:{accountLinking:{enabled:false}},logger:{disabled:true},
  });
}
export async function currentStaff(request:Request):Promise<StaffMember|null>{
  if(!request.headers.get('cookie')?.includes('castelinho_staff'))return null;
  const session=await staffAuth(request).api.getSession({headers:request.headers});
  if(!session)return null;
  const row=await database().prepare('SELECT u.id,u.name,u.email,m.role,m.active,m.permissions,m.created_at FROM staff_auth_user u JOIN staff_members m ON m.user_id=u.id WHERE u.id=? AND m.active=1').bind(session.user.id).first<{id:string;name:string;email:string;role:StaffRole;active:number;permissions:string|null;created_at:string}>();
  if(!row||!['admin','atendimento','cozinha'].includes(row.role))return null;
  return {id:row.id,name:row.name,email:row.email,role:row.role,active:Boolean(row.active),permissions:row.permissions?JSON.parse(row.permissions):defaultPermissions(row.role),createdAt:row.created_at};
}
export async function requireStaff(request:Request,roles?:StaffRole[]){
  const staff=await currentStaff(request);
  if(!staff)throw new HttpError(403,'Entre pela Área da equipe para continuar.');
  if(roles&&!roles.includes(staff.role))throw new HttpError(403,'Sua função não tem permissão para essa operação.');
  return staff;
}
