/* Phase 6: origin-bound Android WebMessage bridge. OCR results and backups remain local. */
(function(root){
'use strict';
const modes=new Set(['receipt','vending','note','support','resona','jp']);
const raster=new Set(['image/jpeg','image/png','image/webp','image/gif','image/bmp','image/avif']);
function createNekoOCRBridge(native,opts={}){
  let pending=null;
  const timeout=opts.timeoutMs??300000;
  const fetchImage=opts.fetchImage??(async(id)=>{
    const r=await fetch('/ocr-image/'+encodeURIComponent(id),{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw Error('原画像を受信できませんでした。');
    return r.blob();
  });
  const idFactory=opts.idFactory??(()=>crypto.randomUUID());
  const post=msg=>native.postMessage(JSON.stringify(msg));
  const available=()=>typeof native?.postMessage==='function';
  function finish(p,error,result){
    if(pending!==p)return;
    pending=null;clearTimeout(p.timer);error?p.reject(error):p.resolve(result);
  }
  function cancel(p,error){
    if(p.kind==='ocr'){try{post({type:'cancel',id:p.id});post({type:'releaseImage',id:p.id})}catch{}}
    finish(p,error);
  }
  function begin(kind,extra={}){
    return new Promise((resolve,reject)=>{
      if(!available())return reject(Error('端末内OCR連携を利用できません。'));
      if(pending)return reject(Error('別の処理が実行中です。'));
      const id=idFactory();
      if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))return reject(Error('要求IDが不正です。'));
      const p={id,kind,mode:extra.mode,resolve,reject,receiving:false,timer:null};
      pending=p;
      p.timer=setTimeout(()=>cancel(p,Error('操作がタイムアウトしました。再試行してください。')),kind==='statement'?Math.max(timeout,900000):timeout);
      try{post({type:kind,id,...extra})}catch(e){finish(p,e)}
    });
  }
  async function receive(raw){
    let v;try{v=JSON.parse(raw)}catch{return false}
    const p=pending;if(!p||p.receiving||v?.id!==p.id)return false;
    p.receiving=true;
    if(v.error){finish(p,Error(String(v.error)));return true}
    try{
      if(p.kind==='backup'){
        if(v.saved!==true)throw Error('バックアップ保存を確認できませんでした。');
        finish(p,null,true);
      }else if(p.kind==='openResona'){
        if(v.opened!==true)throw Error('連携先を開けませんでした。');
        finish(p,null,true);
      }else if(p.kind==='statement'){
        if(!['text','pdf'].includes(v.format)||typeof v.text!=='string'||v.text.length>240000||!Number.isSafeInteger(v.pages)||v.pages<0||v.pages>10)throw Error('明細の形式が不正です。');
        finish(p,null,{format:v.format,text:v.text,pages:v.pages});
      }else if(p.kind==='restore'){
        if(typeof v.data!=='string'||v.data.length>5*1024*1024)throw Error('バックアップ形式が不正です。');
        finish(p,null,v.data);
      }else{
        if(typeof v.text!=='string'||(!v.text.trim()&&p.mode!=='vending')||v.text.length>240000||
          !Number.isSafeInteger(v.width)||!Number.isSafeInteger(v.height)||v.width<=0||v.height<=0||
          v.width>10000||v.height>10000||!v.imageReady||!raster.has(v.mime))throw Error('認識結果の形式が不正です。');
        const lines=(Array.isArray(v.lines)?v.lines:[]).filter(l=>l&&typeof l.text==='string'&&l.text.trim()&&
          [l.left,l.right,l.top,l.bottom].every(Number.isFinite)&&l.left>=0&&l.top>=0&&
          l.right<=v.width&&l.bottom<=v.height&&l.right>l.left&&l.bottom>l.top);
        const blob=await fetchImage(p.id);
        if(!blob||blob.size<=0||blob.size>32*1024*1024||!raster.has(blob.type)||blob.type!==v.mime)
          throw Error('原画像の形式が不正です。');
        finish(p,null,{text:v.text,width:v.width,height:v.height,lines,blob,seconds:Number.isFinite(v.seconds)&&v.seconds>=0?v.seconds:null,captured:v.captured===true,fileModified:Number.isSafeInteger(v.fileModified)&&v.fileModified>0?v.fileModified:null,requiresConfirmation:true});
      }
    }catch(e){finish(p,e)}
    finally{if(p.kind==='ocr')try{post({type:'releaseImage',id:p.id})}catch{}}
    return true;
  }
  if(available())native.onmessage=e=>{void receive(e.data)};
  return {available,receive,
    recognize(mode,action='choose'){
      if(!modes.has(mode)||!['choose','camera','gallery'].includes(action))return Promise.reject(Error('読取対象が不正です。'));
      return begin('ocr',{mode,action});
    },
    backup(data){if(typeof data!=='string'||!data||data.length>5*1024*1024)return Promise.reject(Error('バックアップが大きすぎます。'));return begin('backup',{data})},
    restore(){return begin('restore')},
    statement(){return begin('statement')},
    openResona(target){
      if(!['app','mygate'].includes(target))return Promise.reject(Error('連携先が不正です。'));
      return begin('openResona',{target});
    },
    cancel(){if(pending)cancel(pending,Error('操作を中止しました。'))}
  };
}
if(typeof module!=='undefined'&&module.exports)module.exports=createNekoOCRBridge;
if(root&&typeof root.document!=='undefined')root.nekoOCR=createNekoOCRBridge(root.NekoNativeOCR);
})(typeof window!=='undefined'?window:null);
