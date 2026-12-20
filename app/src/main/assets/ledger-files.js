(function(root){
'use strict';
const native=root.NekoLedgerFiles;let pending;
const available=()=>typeof native?.postMessage==='function';
function request(type,data){
 return new Promise((resolve,reject)=>{
  if(!available())return reject(Error('端末のファイル機能を利用できません。'));
  if(pending)return reject(Error('別の処理が実行中です。'));
  const id=crypto.randomUUID(),timer=setTimeout(()=>{if(pending?.id===id){pending=null;reject(Error('操作がタイムアウトしました。'))}},300000);
  pending={id,timer,resolve,reject,type};
  try{native.postMessage(JSON.stringify({id,type,...(data===undefined?{}:{data})}))}catch(e){clearTimeout(timer);pending=null;reject(e)}
 });
}
function validStatement(v){
 return !!v&&(v.kind==='csv'&&typeof v.data==='string'&&v.data.length<=Math.ceil(5*1024*1024/3)*4
 ||v.kind==='bankpdf'&&Array.isArray(v.pages)&&v.pages.length>0&&v.pages.length<=60&&v.pages.every(x=>Array.isArray(x)&&x.length<=18000)
 ||v.kind==='pdf'&&Number.isInteger(v.pages)&&v.pages>0&&v.pages<=2000&&typeof v.data==='string'&&v.data.length<=1400000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.data));
}
if(available())native.onmessage=e=>{
 let v;try{v=JSON.parse(e.data)}catch{return}
 if(!pending||v.id!==pending.id)return;
 const p=pending;pending=null;clearTimeout(p.timer);
 if(v.error)p.reject(Error(v.error));
 else if((p.type==='backup'||p.type==='pdf')&&v.saved===true)p.resolve(true);
 else if((p.type==='officialGuide'||p.type==='receiptInbox')&&v.opened===true)p.resolve(true);
 else if(p.type==='statement'&&v.kind==='batch'&&Array.isArray(v.files)&&v.files.length>0&&v.files.length<=10&&v.files.every(validStatement))p.resolve(v.files);
 else if(p.type==='statement'&&validStatement(v))p.resolve([v]);
 else if(p.type==='logo'&&typeof v.data==='string'&&v.data.length<=180000)p.resolve(v.data);
 else if(p.type==='restore'&&typeof v.data==='string'&&v.data.length<=5*1024*1024)p.resolve(v.data);
 else p.reject(Error('ファイル処理結果が不正です。'));
};
root.ledgerFiles={available,backup:data=>request('backup',data),restore:()=>request('restore'),pdf:data=>request('pdf',data),logo:()=>request('logo'),statement:kind=>request('statement',kind),officialGuide:service=>request('officialGuide',service),receiptInbox:()=>request('receiptInbox')};
})(window);
