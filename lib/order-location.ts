import {z} from 'zod';

export const guestLocationSchema=z.object({
  latitude:z.number().finite().min(-90).max(90),
  longitude:z.number().finite().min(-180).max(180),
  accuracy:z.number().finite().min(0).max(100000),
}).strict();

// Pedidos anteriores à migração 0008 guardavam o GPS no fim da observação.
const legacyLocation=/(?:^| \| )Localização informada pelo navegador: https:\/\/www\.google\.com\/maps\?q=(-?\d{1,3}\.\d{6}),(-?\d{1,3}\.\d{6}) \(precisão aproximada: (\d+) m\)$/;

export function customerNote(note:string){
  return note.replace(legacyLocation,'');
}

export function staffOrderDetails(note:string,stored:string|null){
  if(stored){
    try{
      const location=guestLocationSchema.safeParse(JSON.parse(stored));
      return {note,guest_location:location.success?location.data:null};
    }catch{return {note,guest_location:null};}
  }
  const match=legacyLocation.exec(note);
  if(!match)return {note,guest_location:null};
  const location=guestLocationSchema.safeParse({latitude:Number(match[1]),longitude:Number(match[2]),accuracy:Number(match[3])});
  return {note:note.slice(0,match.index),guest_location:location.success?location.data:null};
}
