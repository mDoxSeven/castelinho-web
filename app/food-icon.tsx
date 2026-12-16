import type { CSSProperties } from 'react';
import {
  PiPizzaDuotone, PiCakeDuotone, PiPintGlassDuotone, PiMartiniDuotone,
  PiOrangeSliceDuotone, PiShoppingBagDuotone, PiTruckDuotone, PiFireDuotone,
  PiMapPinDuotone, PiClockDuotone, PiCheckCircleDuotone,
  PiWineDuotone,
} from 'react-icons/pi';

const icons={
  pizza:PiPizzaDuotone,cake:PiCakeDuotone,drink:PiPintGlassDuotone,
  juice:PiMartiniDuotone,orange:PiOrangeSliceDuotone,bag:PiShoppingBagDuotone,
  delivery:PiTruckDuotone,fire:PiFireDuotone,pin:PiMapPinDuotone,
  clock:PiClockDuotone,check:PiCheckCircleDuotone,
  wine:PiWineDuotone,
};
export type FoodIconName=keyof typeof icons;

export function FoodIcon({name,size=26,className=''}:{name:FoodIconName;size?:number;className?:string}){
  const Icon=icons[name];
  return <Icon className={'food-icon '+className} size={size} style={{'--icon-size':size+'px'} as CSSProperties} aria-hidden="true" focusable="false"/>;
}
export function DrinkIcon({name,category,size=42}:{name:string;category:string;size?:number}){
  const icon:FoodIconName=/vinho/i.test(name)?'wine':category==='Sucos da fruta'?'orange':category==='Sucos de polpa'?'juice':'drink';
  return <FoodIcon name={icon} size={size}/>;
}
