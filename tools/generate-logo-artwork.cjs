const fs=require('fs');
const root='app/src/main/';
const profile={
 abcmart:[12,12,500,148,'yellow'],amazon:[70,9,454,113,'yellow'],
 au:[16,14,496,130,'red'],bookoff:[14,13,500,145,'yellow'],
 dpay:[17,12,496,132,'red'],edy:[12,10,500,113,'light'],
 evangelion:[13,11,500,147,'purple'],famipay:[16,10,496,113,'light'],
 googleplay:[12,8,500,87,'light'],icoca:[13,10,499,112,'light'],
 id:[30,10,482,112,'dark'],joshin:[13,12,499,146,'red'],
 kato:[25,10,489,151,'kato'],katoonline:[25,8,489,151,'kato'],
 kfc:[98,8,427,152,'light'],mcdonalds:[12,11,500,149,'red'],
 mercari:[17,8,496,80,'red'],merpay:[16,11,496,122,'light'],
 monotaro:[15,13,497,147,'light'],nanaco:[52,9,460,101,'dark'],
 other:[15,12,499,146,'yellow'],paidy:[16,13,496,120,'light'],
 pasmo:[70,11,470,74,'light'],paypay:[16,10,496,102,'red'],
 quicpay:[14,10,498,112,'light'],rakuten:[14,12,498,132,'light'],
 resona:[12,9,500,113,'light'],seveneleven:[15,13,497,147,'light'],
 suica:[35,9,477,108,'suica'],surugaya:[14,12,498,146,'light'],
 tagarts:[17,14,495,144,'tag'],tohoseiko:[17,14,495,144,'blue'],
 ubereats:[15,8,497,79,'dark'],waon:[45,10,467,65,'light'],
 yahoo:[14,12,498,148,'yahoo'],yahooflea:[14,12,498,148,'yahoo'],
 yucho:[15,9,497,106,'green']
};
const common=`// The original WebP files are never rewritten. Only the display projection is cropped/keyed.
const profiles=Object.freeze(${JSON.stringify(profile)});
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
`;
fs.writeFileSync(root+'assets/ledger-logo-artwork.js',`(function(root){
'use strict';
${common}
const cache=new Map();
function apply(img){
 const key=(img.src||'').match(/\\/([a-z]+)\\.webp$/)?.[1];
 const p=profiles[key];if(!p)return;
 const source=img.src;
 const show=url=>{if(img.src!==source)return;img.src=url;img.setAttribute('data-flat-artwork',key)};
 if(cache.has(key)){cache.get(key).then(show).catch(()=>{});return}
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
     const [r,g,b]=inkRgb(mode,d[i],d[i+1],d[i+2]),a=inkAlpha(mode,d[i],d[i+1],d[i+2]);
     d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=Math.round(d[i+3]*a/255);if(a>150)count++;
    }
    if(count<w*h*.025||count>w*h*.9)throw Error('artwork coverage');
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.putImageData(im,x,y);resolve(canvas.toDataURL('image/png'));
   }catch(e){reject(e)}
  };
  if(src.complete&&src.naturalWidth)project();else{src.onload=project;src.onerror=reject}
 });
 cache.set(key,task);task.then(show).catch(()=>{cache.delete(key)});
}
root.ledgerLogoArtwork={apply,profiles,inkAlpha,inkRgb};
})(typeof window==='object'?window:globalThis);
`);
const jcases=Object.entries(profile).map(([slug,[l,t,r,b,m]])=>`            case "${slug}":return new Profile(${l},${t},${r},${b},"${m}");`).join('\n');
fs.writeFileSync(root+'java/jp/neko/moneyocr/LogoArtwork.java',`package jp.neko.moneyocr;

/** Original artwork remains unchanged; shared crop/key profiles mirror ledger-logo-artwork.js. */
final class LogoArtwork {
    private LogoArtwork(){}
    static final class Profile {
        final int left,top,right,bottom;final String mode;
        Profile(int l,int t,int r,int b,String m){left=l;top=t;right=r;bottom=b;mode=m;}
    }
    static Profile profile(String slug){
        switch(slug){
${jcases}
            default:return null;
        }
    }
    static int alpha(String mode,int r,int g,int b){
        int min=Math.min(r,Math.min(g,b)),max=Math.max(r,Math.max(g,b));double v=0;
        switch(mode){
            case "light":case "yahoo":v=(188-min)*255.0/45;break;
            case "yellow":v=(174-Math.min(r,g))*255.0/45;break;
            case "red":v=(Math.max(g,b)-100)*255.0/48;break;
            case "purple":v=(g-105)*255.0/48;break;
            case "kato":case "green":v=(r-104)*255.0/45;break;
            case "dark":v=(150-max)*255.0/45;break;
            case "blue":v=(114-r)*255.0/48;break;
            case "tag":v=Math.max((155-g)*255.0/45,(r-g-6)*255.0/30);break;
            case "suica":v=Math.max((105-max)*255.0/35,(min-206)*255.0/32);break;
        }
        return (int)Math.round(Math.max(0,Math.min(255,v)));
    }
    static int foreground(String mode,int argb){
        int r=(argb>>>16)&255,g=(argb>>>8)&255,b=argb&255;
        int a=(int)Math.round((argb>>>24)*alpha(mode,r,g,b)/255.0);
        if(mode.equals("yahoo")){r=Math.min(255,Math.max(r,232)+9);g=(int)Math.round(g*.64);b=(int)Math.round(b*.68);}
        return (a<<24)|(r<<16)|(g<<8)|b;
    }
}
`);
