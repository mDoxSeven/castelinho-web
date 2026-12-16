import {hashPassword} from 'better-auth/crypto';
import {rawDatabase} from './database';
import {database,HttpError} from './server';
import {staffAuth} from './staff-auth';
import {staffCreateSchema,staffUpdateSchema,defaultPermissions,type StaffMember,type StaffRole} from './staff-domain';

export async function listStaff(){
  const rows=await database().prepare('SELECT u.id,u.name,u.email,m.role,m.active,m.permissions,m.created_at FROM staff_auth_user u JOIN staff_members m ON m.user_id=u.id ORDER BY m.created_at,u.name').all<any>();
  return rows.results.map(row=>({id:row.id,name:row.name,email:row.email,role:row.role,active:Boolean(row.active),permissions:row.permissions?JSON.parse(row.permissions):defaultPermissions(row.role),createdAt:row.created_at})) as StaffMember[];
}
export async function createStaff(request:Request,value:unknown,actor?:StaffMember){
  const input=staffCreateSchema.parse(value);
  if(await database().prepare('SELECT id FROM staff_auth_user WHERE email=?').bind(input.email).first())throw new HttpError(409,'Esse e-mail já está cadastrado na equipe.');
  // The caller must authorize the operation. Public sign-up routes never invoke this function.
  const response=await staffAuth(request,true).api.signUpEmail({body:{name:input.name,email:input.email,password:input.password},headers:request.headers,asResponse:true});
  if(!response.ok)throw new HttpError(400,'Não foi possível cadastrar o funcionário. Confira os dados.');
  const result=await response.json();const id=result.user?.id;
  if(!id)throw new HttpError(500,'Não foi possível preparar o acesso.');
  const now=new Date().toISOString();
  try{
    if(actor){
      const added=await database().prepare("INSERT INTO staff_members(user_id,role,active,created_at,updated_at) SELECT ?,?,1,?,? WHERE EXISTS(SELECT 1 FROM staff_members WHERE user_id=? AND role='admin' AND active=1) RETURNING user_id").bind(id,input.role,now,now,actor.id).first();
      if(!added)throw new HttpError(403,'Sua permissão administrativa foi alterada. Entre novamente.');
    }else await database().prepare('INSERT INTO staff_members(user_id,role,active,created_at,updated_at) VALUES(?,?,1,?,?)').bind(id,input.role,now,now).run();
  }
  catch(error){await database().prepare('DELETE FROM staff_auth_user WHERE id=?').bind(id).run();throw error;}
  await database().prepare('UPDATE staff_members SET permissions=? WHERE user_id=?').bind(JSON.stringify(input.permissions??defaultPermissions(input.role)),id).run();
  return (await listStaff()).find(member=>member.id===id)!;
}
export function updateStaff(actor:StaffMember,id:string,value:unknown){
  const input=staffUpdateSchema.parse(value);const db=rawDatabase();
  db.exec('BEGIN IMMEDIATE');
  try{
    const authorized=db.prepare("SELECT user_id FROM staff_members WHERE user_id=? AND role='admin' AND active=1").get(actor.id);
    if(!authorized)throw new HttpError(403,'Sua permissão administrativa foi alterada. Entre novamente.');
    const target=db.prepare('SELECT * FROM staff_members WHERE user_id=?').get(id) as {role:StaffRole;active:number;permissions:string|null}|undefined;
    if(!target)throw new HttpError(404,'Funcionário não encontrado.');
    if(actor.id===id&&(!input.active||input.role!=='admin'))throw new HttpError(409,'Você não pode remover seu próprio acesso administrativo.');
    const count=db.prepare("SELECT COUNT(*) n FROM staff_members WHERE role='admin' AND active=1").get() as {n:number};
    if(target.role==='admin'&&target.active&&(!input.active||input.role!=='admin')&&count.n<=1)throw new HttpError(409,'Mantenha pelo menos um administrador ativo.');
    const now=new Date().toISOString();
    db.prepare('UPDATE staff_auth_user SET name=?,updated_at=? WHERE id=?').run(input.name,Date.now(),id);
    const permissions=JSON.stringify(input.permissions??(target.role===input.role&&target.permissions?JSON.parse(target.permissions):defaultPermissions(input.role)));
    db.prepare('UPDATE staff_members SET role=?,active=?,permissions=?,updated_at=? WHERE user_id=?').run(input.role,Number(input.active),permissions,now,id);
    if(target.role!==input.role||!input.active||permissions!==target.permissions)db.prepare('DELETE FROM staff_auth_session WHERE user_id=?').run(id);
    db.exec('COMMIT');return {saved:true};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
export async function resetStaffPassword(actor:StaffMember,id:string,value:unknown){
  const password=staffCreateSchema.shape.password.parse(value);
  const hash=await hashPassword(password);const db=rawDatabase();db.exec('BEGIN IMMEDIATE');
  try{
    if(!db.prepare("SELECT user_id FROM staff_members WHERE user_id=? AND role='admin' AND active=1").get(actor.id))throw new HttpError(403,'Acesso não autorizado.');
    if(!db.prepare("SELECT id FROM staff_auth_account WHERE user_id=? AND provider_id='credential'").get(id))throw new HttpError(404,'Funcionário não encontrado.');
    db.prepare("UPDATE staff_auth_account SET password=?,updated_at=? WHERE user_id=? AND provider_id='credential'").run(hash,Date.now(),id);
    db.prepare('DELETE FROM staff_auth_session WHERE user_id=?').run(id);db.exec('COMMIT');return {saved:true};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
