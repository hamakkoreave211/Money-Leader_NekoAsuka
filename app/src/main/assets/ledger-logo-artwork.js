(function(root){
'use strict';
// The original WebP files are never rewritten. Only the display projection is cropped/keyed.
const profiles=Object.freeze({"abcmart":[12,12,500,148,"yellow"],"amazon":[70,9,454,113,"yellow"],"au":[16,14,496,130,"red"],"bookoff":[14,13,500,145,"yellow"],"dpay":[17,12,496,132,"red"],"edy":[12,10,500,113,"light"],"evangelion":[13,11,500,147,"purple"],"famipay":[16,10,496,113,"light"],"googleplay":[12,8,500,87,"light"],"icoca":[13,10,499,112,"light"],"id":[30,10,482,112,"dark"],"joshin":[13,12,499,146,"red"],"kato":[25,10,489,151,"kato"],"katoonline":[25,8,489,151,"kato"],"kfc":[98,8,427,152,"light"],"mcdonalds":[12,11,500,149,"red"],"mercari":[17,8,496,80,"red"],"merpay":[16,11,496,122,"light"],"monotaro":[15,13,497,147,"light"],"nanaco":[52,9,460,101,"dark"],"other":[15,12,499,146,"yellow"],"paidy":[16,13,496,120,"light"],"pasmo":[70,11,470,74,"light"],"paypay":[16,10,496,102,"red"],"quicpay":[14,10,498,112,"light"],"rakuten":[14,12,498,132,"light"],"resona":[12,9,500,113,"light"],"seveneleven":[15,13,497,147,"light"],"suica":[35,9,477,108,"suica"],"surugaya":[14,12,498,146,"light"],"tagarts":[17,14,495,144,"tag"],"tohoseiko":[17,14,495,144,"blue"],"ubereats":[15,8,497,79,"dark"],"waon":[45,10,467,65,"light"],"yahoo":[14,12,498,148,"yahoo"],"yahooflea":[14,12,498,148,"yahoo"],"yucho":[15,9,497,106,"green"]});
function inkAlpha(mode,r,g,b){
 const min=Math.min(r,g,b),max=Math.max(r,g,b);
 let v=0;
 switch(mode){
 case 'light':case 'yahoo':v=(188-min)*255/45;break;
 case 'yellow':v=(174-Math.min(r,g))*255/45;break;
 case 'red':v=(Math.max(g,b)-100)*255/48;break;
 case 'purple':v=(g-105)*255/48;break;
 case 'kato':case 'green':v=(r-104)*255/45;break;
 case 'dark':v=(150-max)*255/45;break;
 case 'blue':v=(114-r)*255/48;break;
 case 'tag':v=Math.max((155-g)*255/45,(r-g-6)*255/30);break;
 case 'suica':v=Math.max((105-max)*255/35,(min-206)*255/32);break;
 }
 return Math.round(Math.min(255,Math.max(0,v)));
}
function inkRgb(mode,r,g,b){
 if(mode==='yahoo'){return [Math.min(255,Math.max(r,232)+9),Math.round(g*.64),Math.round(b*.68)]}
 return [r,g,b];
}

// Raise only low-contrast ink, preserving the original hue and fully transparent background.
const linear=Array.from({length:256},(_,i)=>{const x=i/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});
function luminance(r,g,b){return .2126*linear[r]+.7152*linear[g]+.0722*linear[b]}
function contrast(r,g,b,bg){const a=luminance(r,g,b),z=luminance(...bg);return (Math.max(a,z)+.05)/(Math.min(a,z)+.05)}
function readableInk(rgb,bg){
 if(contrast(...rgb,bg)>=3.6)return rgb;
 const target=luminance(...bg)>.28?0:255;
 let low=0,high=1;for(let i=0;i<9;i++){const t=(low+high)/2,trial=rgb.map(v=>Math.round(v+(target-v)*t));if(contrast(...trial,bg)>=3.6)high=t;else low=t}
 return rgb.map(v=>Math.round(v+(target-v)*high));
}
// Light textured backgrounds need stricter keying; solid heavy wordmarks need less thickening.
const lightCuts=Object.freeze({icoca:132,quicpay:132,resona:143,merpay:159,rakuten:160,paidy:170,surugaya:166,googleplay:162});
const thinInk=new Set(['nanaco','googleplay','pasmo','yahoo','yahooflea','mercari','ubereats']),heavyInk=new Set(['kato','katoonline','waon','surugaya','id']);
function keyedAlpha(slug,mode,r,g,b){const cut=lightCuts[slug];return cut?Math.round(Math.max(0,Math.min(255,(cut-Math.min(r,g,b))*255/45))):inkAlpha(mode,r,g,b)}
function alphaBalance(a,slug){return Math.round(255*(a/255)**(thinInk.has(slug)?.74:heavyInk.has(slug)?1.15:.92))}
// At screen scale the WebView's downsampling makes partial coverage look
// lighter than the PDF's filtered bitmap. Slightly reinforce existing ink
// only: no new pixels, morphology, palette change, or source-image edits.
// Heavier artwork is intentionally almost unchanged.
function pdfScreenAlpha(a,slug){return Math.round(255*(a/255)**(heavyInk.has(slug)?.97:.87))}
function heightFactor(slug){return ['waon','pasmo','yahoo','yahooflea','mercari','ubereats','googleplay','nanaco'].includes(slug)?1.22:1}
const cache=new Map();
function apply(img){
 const key=(img.src||'').match(/\/([a-z]+)\.webp$/)?.[1];
 const p=profiles[key];if(!p)return;
 const source=img.src,bgHex=img.getAttribute('data-logo-background')||'#ffffff',bg=[1,3,5].map(i=>parseInt(bgHex.slice(i,i+2),16)),cacheKey=key+':'+bgHex;
 const show=url=>{if(img.src!==source)return;img.src=url;img.setAttribute('data-flat-artwork',key)};
 if(cache.has(cacheKey)){cache.get(cacheKey).then(show).catch(()=>{});return}
 const task=new Promise((resolve,reject)=>{
  const src=new Image();src.src=source;
  const project=()=>{
   try{
    const [x,y,right,bottom,mode]=p,w=Math.min(right,src.naturalWidth)-x,h=Math.min(bottom,src.naturalHeight)-y;
    if(w<1||h<1)throw Error('artwork');
    const canvas=document.createElement('canvas');canvas.width=src.naturalWidth;canvas.height=src.naturalHeight;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(src,x,y,w,h,0,0,w,h);
    const im=ctx.getImageData(0,0,w,h),d=im.data;let count=0;
    for(let i=0;i<d.length;i+=4){
     const a=keyedAlpha(key,mode,d[i],d[i+1],d[i+2]),[r,g,b]=a?readableInk(inkRgb(mode,d[i],d[i+1],d[i+2]),bg):[0,0,0];
     d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=Math.round(d[i+3]*pdfScreenAlpha(alphaBalance(a,key),key)/255);if(a>150)count++;
    }
    if(count<w*h*.025||count>w*h*.9)throw Error('artwork coverage');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const newH=Math.min(canvas.height-12,Math.round(h*heightFactor(key)));
    if(newH===h)ctx.putImageData(im,Math.round((canvas.width-w)/2),Math.round((canvas.height-h)/2));
    else {const ink=document.createElement('canvas');ink.width=w;ink.height=h;ink.getContext('2d').putImageData(im,0,0);ctx.drawImage(ink,Math.round((canvas.width-w)/2),Math.round((canvas.height-newH)/2),w,newH)}
    resolve(canvas.toDataURL('image/png'));
   }catch(e){reject(e)}
  };
  if(src.complete&&src.naturalWidth)project();else{src.onload=project;src.onerror=reject}
 });
 cache.set(cacheKey,task);task.then(show).catch(()=>{cache.delete(cacheKey)});
}
root.ledgerLogoArtwork={apply,profiles,inkAlpha,inkRgb,readableInk,contrast,alphaBalance,pdfScreenAlpha,keyedAlpha,heightFactor};
})(typeof window==='object'?window:globalThis);
