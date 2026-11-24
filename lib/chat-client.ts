'use client';
import {useCallback,useEffect,useState} from 'react';
import {api} from './client';
import type {ChatInbox} from './chat-domain';
export function useChatInbox(enabled:boolean,page=0){
  const [data,setData]=useState<ChatInbox>({rooms:[],totalUnread:0,unreadConversations:0,page:0,hasMore:false}),[error,setError]=useState('');
  const refresh=useCallback(async()=>{if(!enabled)return;try{setData(await api('admin/chat/inbox?page='+page));setError('');}catch(e){setError((e as Error).message);}},[enabled,page]);
  useEffect(()=>{if(!enabled){setData({rooms:[],totalUnread:0,unreadConversations:0,page:0,hasMore:false});return;}const visible=()=>{if(document.visibilityState==='visible')void refresh();};visible();const timer=setInterval(visible,5000);document.addEventListener('visibilitychange',visible);window.addEventListener('castelinho-chat-update',visible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('castelinho-chat-update',visible);};},[enabled,refresh]);
  return {data,error,refresh};
}
export function useCustomerChatUnread(enabled:boolean){
  const [data,setData]=useState<{unread:number;orders:{id:string;number:number;unread:number}[]}>({unread:0,orders:[]});
  useEffect(()=>{let cancelled=false;const controller=new AbortController();const refresh=async()=>{if(!enabled||document.visibilityState!=='visible')return;try{const result=await api('account/chat-unread',{signal:controller.signal});if(!cancelled)setData(result);}catch{}};if(!enabled)setData({unread:0,orders:[]});void refresh();const timer=setInterval(refresh,8000);document.addEventListener('visibilitychange',refresh);window.addEventListener('castelinho-chat-update',refresh);return()=>{cancelled=true;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('castelinho-chat-update',refresh);};},[enabled]);
  return data;
}
