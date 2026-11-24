import {database,getSettings,HttpError} from './server';
import {addressSchema,customerProfileSchema,type AddressInput,type CustomerAddress,type CustomerProfile} from './customer-domain';

export type CustomerRow={id:string;auth_subject:string|null;email:string;name:string;phone:string;created_at:string;updated_at:string};
export function customerView(row:CustomerRow):CustomerProfile{return {id:row.id,email:row.email,name:row.name,phone:row.phone,createdAt:row.created_at};}
export const findCustomer=(id:string)=>database().prepare('SELECT * FROM customers WHERE id=?').bind(id).first<CustomerRow>();
export function addressView(row:Record<string,any>):CustomerAddress{
  return {id:row.id,label:row.label,street:row.street,number:row.number,complement:row.complement,reference:row.reference,neighborhood:row.neighborhood,city:row.city,state:row.state,postalCode:row.postal_code,zoneId:row.zone_id,isDefault:row.is_default===1};
}
export async function listAddresses(customerId:string){
  const result=await database().prepare('SELECT * FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC,created_at,id').bind(customerId).all();
  return result.results.map(addressView);
}
export async function findAddress(customerId:string,id:string){
  const row=await database().prepare('SELECT * FROM customer_addresses WHERE id=? AND customer_id=?').bind(id,customerId).first<Record<string,any>>();
  if(!row)throw new HttpError(404,'Endereço não encontrado na sua conta.');
  return addressView(row);
}
export async function updateProfile(customerId:string,payload:unknown){
  const input=customerProfileSchema.parse(payload);
  await database().prepare('UPDATE customers SET name=?,phone=?,updated_at=? WHERE id=?').bind(input.name,input.phone,new Date().toISOString(),customerId).run();
  const row=await findCustomer(customerId);if(!row)throw new HttpError(404,'Cadastro não encontrado.');
  return customerView(row);
}
export async function saveAddress(customerId:string,payload:unknown,id?:string){
  const input=addressSchema.parse(payload);
  const settings=await getSettings();
  if(input.zoneId){
    const zone=settings.zones.find(z=>z.id===input.zoneId&&z.active);
    if(!zone)throw new HttpError(400,'Esse bairro não está disponível para entrega.');
    input.neighborhood=zone.name;
  }
  const now=new Date().toISOString();const db=database();
  const values=(a:AddressInput)=>[a.label,a.street,a.number,a.complement,a.reference,a.neighborhood,a.city,a.state,a.postalCode,a.zoneId];
  if(id){
    const existing=await findAddress(customerId,id);
    const primary=input.isDefault||existing.isDefault;
    const statements=[];
    if(primary)statements.push(db.prepare('UPDATE customer_addresses SET is_default=0 WHERE customer_id=? AND EXISTS(SELECT 1 FROM customer_addresses WHERE id=? AND customer_id=?)').bind(customerId,id,customerId));
    statements.push(db.prepare('UPDATE customer_addresses SET label=?,street=?,number=?,complement=?,reference=?,neighborhood=?,city=?,state=?,postal_code=?,zone_id=?,is_default=?,updated_at=? WHERE id=? AND customer_id=?').bind(...values(input),primary?1:0,now,id,customerId));
    const result=await db.batch(statements);
    if(!result.at(-1)?.meta.changes)throw new HttpError(404,'Endereço não encontrado na sua conta.');
    return findAddress(customerId,id);
  }
  const newId=crypto.randomUUID();
  const result=await db.batch([
    db.prepare('UPDATE customer_addresses SET is_default=0 WHERE customer_id=? AND ?=1 AND (SELECT COUNT(*) FROM customer_addresses WHERE customer_id=?)<8').bind(customerId,input.isDefault?1:0,customerId),
    db.prepare('INSERT INTO customer_addresses(id,customer_id,label,street,number,complement,reference,neighborhood,city,state,postal_code,zone_id,is_default,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ?=1 OR NOT EXISTS(SELECT 1 FROM customer_addresses WHERE customer_id=? AND is_default=1) THEN 1 ELSE 0 END,?,? WHERE (SELECT COUNT(*) FROM customer_addresses WHERE customer_id=?)<8')
      .bind(newId,customerId,...values(input),input.isDefault?1:0,customerId,now,now,customerId),
  ]);
  if(!result[1].meta.changes)throw new HttpError(400,'Você pode salvar até 8 endereços. Remova um endereço para adicionar outro.');
  return findAddress(customerId,newId);
}
export async function deleteAddress(customerId:string,id:string){
  await findAddress(customerId,id);
  await database().batch([
    database().prepare('DELETE FROM customer_addresses WHERE id=? AND customer_id=?').bind(id,customerId),
    database().prepare('UPDATE customer_addresses SET is_default=1 WHERE id=(SELECT id FROM customer_addresses WHERE customer_id=? ORDER BY created_at,id LIMIT 1) AND customer_id=? AND NOT EXISTS(SELECT 1 FROM customer_addresses WHERE customer_id=? AND is_default=1)').bind(customerId,customerId,customerId),
  ]);
}
