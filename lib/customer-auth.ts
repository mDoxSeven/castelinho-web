import {publicHttps} from './integrations';
import {betterAuth} from 'better-auth';
import {drizzleAdapter} from 'better-auth/adapters/drizzle';
import {authDatabase} from './database';
import {authUser,authSession,authAccount,authVerification} from '@/db/schema';
import {database,runtime,HttpError,siteOrigin} from './server';
import {customerView,type CustomerRow} from './customer-repository';

export const recoveryAvailable=()=>Boolean(runtime().RESEND_API_KEY&&runtime().CUSTOMER_EMAIL_FROM);
export function googleAvailable(){
  const env=runtime();
  return Boolean(env.BETTER_AUTH_SECRET&&env.BETTER_AUTH_SECRET.length>=32&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&(publicHttps(env.PUBLIC_SITE_URL)||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.PUBLIC_SITE_URL||'')));
}
export function authOrigin(request:Request){
  return siteOrigin(request);
}
async function sendRecovery(to:string,url:string){
  const env=runtime();
  if(!recoveryAvailable())throw new HttpError(503,'A recuperação por e-mail ainda não está configurada. Fale com a pizzaria.');
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.CUSTOMER_EMAIL_FROM,to:[to],subject:'Redefina sua senha · Pizzaria Castelinho',text:'Você pediu para redefinir sua senha na Pizzaria Castelinho. Acesse este endereço:\n\n'+url+'\n\nSe não foi você, ignore este e-mail.'})});
  if(!response.ok)throw new HttpError(502,'Não foi possível enviar o e-mail agora. Tente novamente em instantes.');
}
export function customerAuth(request:Request){
  const env=runtime();
  if(!env.BETTER_AUTH_SECRET||env.BETTER_AUTH_SECRET.length<32)throw new HttpError(503,'O acesso de clientes está sendo preparado. Tente novamente em instantes.');
  const origin=authOrigin(request);
  return betterAuth({
    appName:'Pizzaria Castelinho',secret:env.BETTER_AUTH_SECRET,baseURL:origin,basePath:'/api/customer-auth',trustedOrigins:[origin],
    database:drizzleAdapter(authDatabase(),{provider:'sqlite',transaction:false,schema:{user:authUser,session:authSession,account:authAccount,verification:authVerification}}),
    emailAndPassword:{enabled:true,minPasswordLength:12,maxPasswordLength:128,autoSignIn:true,requireEmailVerification:false,revokeSessionsOnPasswordReset:true,
      ...(recoveryAvailable()?{sendResetPassword:async({user,url}:{user:{email:string};url:string})=>sendRecovery(user.email,url)}:{}),
    },
    session:{expiresIn:60*60*24*14,disableSessionRefresh:true,cookieCache:{enabled:false}},
    advanced:{cookiePrefix:'castelinho_customer',useSecureCookies:origin.startsWith('https://'),defaultCookieAttributes:{httpOnly:true,sameSite:'lax'}},
    account:{encryptOAuthTokens:true,accountLinking:{enabled:false}},
    socialProviders:googleAvailable()?{google:{clientId:env.GOOGLE_CLIENT_ID!,clientSecret:env.GOOGLE_CLIENT_SECRET!}}:{},
    logger:{disabled:true},
  });
}
export async function customerSession(request:Request){
  // Read the library-validated session, never a customer ID from the browser.
  if(!request.headers.get('cookie')?.includes('castelinho_customer'))return null;
  return customerAuth(request).api.getSession({headers:request.headers});
}
export async function currentCustomer(request:Request){
  const session=await customerSession(request);if(!session)return null;
  const db=database();
  const found=await db.prepare('SELECT * FROM customers WHERE auth_subject=?').bind(session.user.id).first<CustomerRow>();
  if(found)return found;
  const email=session.user.email.trim().toLowerCase();
  const occupied=await db.prepare('SELECT * FROM customers WHERE email=?').bind(email).first<CustomerRow>();
  if(occupied?.auth_subject===session.user.id)return occupied;
  if(occupied)throw new HttpError(409,'Já existe um cadastro associado a este e-mail. Fale com a pizzaria para recuperar o acesso.');
  const now=new Date().toISOString();
  await db.prepare('INSERT INTO customers(id,auth_subject,email,name,phone,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(auth_subject) DO NOTHING').bind(crypto.randomUUID(),session.user.id,email,session.user.name,'',now,now).run();
  return db.prepare('SELECT * FROM customers WHERE auth_subject=?').bind(session.user.id).first<CustomerRow>();
}
export async function requireCustomer(request:Request){
  const customer=await currentCustomer(request);if(!customer)throw new HttpError(401,'Entre na sua conta para continuar.');return customer;
}
export async function customerAccount(request:Request){
  const customer=await currentCustomer(request);
  if(!customer)return {authenticated:false,authMethod:'password',customer:null,addresses:[],recoveryAvailable:recoveryAvailable(),googleAvailable:googleAvailable()};
  const {listAddresses}=await import('./customer-repository');
  return {authenticated:true,authMethod:'password',customer:customerView(customer),addresses:await listAddresses(customer.id),recoveryAvailable:recoveryAvailable(),googleAvailable:googleAvailable(),passwordAvailable:Boolean(await database().prepare("SELECT id FROM customer_auth_account WHERE user_id=? AND provider_id='credential'").bind(customer.auth_subject).first()),isAdmin:false};
}
