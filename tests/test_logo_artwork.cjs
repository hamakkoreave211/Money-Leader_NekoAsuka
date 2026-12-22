const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),cp=require('node:child_process');
const a='app/src/main/assets/',j='app/src/main/java/jp/neko/moneyocr/';
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(a+'ledger-logo-artwork.js','utf8'),c);
const {profiles,inkAlpha}=c.ledgerLogoArtwork,manifest=JSON.parse(fs.readFileSync(a+'logos/manifest.json'));
const native=fs.readFileSync(j+'LogoArtwork.java','utf8');
for(const slug of [...Object.values(manifest),'katoonline']){
 const p=profiles[slug];assert(p,slug);
 const [l,t,r,b,mode]=p;assert(l>=0&&t>=0&&r<=512&&b<=160&&r>l&&b>t,slug);
 assert(native.includes('case "'+slug+'":return new Profile('+[l,t,r,b].join(',')+',"'+mode+'");'),slug+' native profile mismatch');
}
assert(profiles.kato[3]>=148);assert(profiles.katoonline[3]>=148);assert(profiles.kato[0]<=31&&profiles.katoonline[2]>=482);assert(profiles.waon[3]<70);
assert.equal(inkAlpha('light',255,255,255),0);assert.equal(inkAlpha('red',245,30,30),0);assert.equal(inkAlpha('kato',0,55,0),0);
assert.equal(inkAlpha('kato',255,255,255),255);assert.equal(inkAlpha('light',20,50,90),255);assert.equal(inkAlpha('red',250,210,30),255);
assert.equal(inkAlpha('blue',160,190,230),0);assert.equal(inkAlpha('tag',110,230,220),0);
assert(fs.readFileSync(a+'index.html','utf8').includes('window.ledgerLogoArtwork.apply(image)'));
assert(fs.readFileSync(a+'ledger-logo-artwork.js','utf8').includes('canvas.width=src.naturalWidth;canvas.height=src.naturalHeight;'));
assert(fs.readFileSync(j+'ReportPdf.java','utf8').includes('Bitmap.createBitmap(source.getWidth(),source.getHeight(),Bitmap.Config.ARGB_8888)'));
console.log('PASS: all original artwork crop/key profiles mirrored in Java and JS; background and icon preservation');

const html=fs.readFileSync(a+'index.html','utf8');
const colors=vm.runInNewContext('('+html.match(/const storeColors=Object.freeze\((\{[\s\S]*?\})\);/)[1]+')');
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
for(const [name,[fg,bg]] of Object.entries(colors)){
 assert(c.ledgerLogoArtwork.contrast(...rgb(fg),rgb(bg))>=4.5,name+' text contrast');
 for(const color of [[120,120,120],[200,140,120],[240,240,240],[30,50,70]]){
   const result=c.ledgerLogoArtwork.readableInk(color,rgb(bg));
   assert(c.ledgerLogoArtwork.contrast(...result,rgb(bg))>=3.55,name+' foreground contrast');
 }
}
console.log('PASS: all caption palettes reach 4.5:1; low-contrast artwork correction checked across all palettes');

// PDF has the approved geometry and color palette; only the WebView ink projection
// is gently reinforced for screen-scale antialiasing. No background or opaque
// pixels may be introduced and the response must be monotonic.
for(const slug of [...Object.values(manifest),'katoonline']){
 const f=c.ledgerLogoArtwork.pdfScreenAlpha;
 assert.equal(f(0,slug),0,slug);assert.equal(f(255,slug),255,slug);
 let prev=0;for(let a=0;a<=255;a++){const next=f(a,slug);assert(next>=prev&&next>=a&&next<=255,slug);assert(next-a<=14,slug+' limited correction');prev=next}
}
assert(c.ledgerLogoArtwork.pdfScreenAlpha(100,'paidy')>100);
assert(c.ledgerLogoArtwork.pdfScreenAlpha(100,'kato')<c.ledgerLogoArtwork.pdfScreenAlpha(100,'paidy'));
assert.match(html,/\.store-badge \.store-badge-caption\{[^}]*-webkit-text-stroke:\.26px currentColor/);
assert.match(html,/\.detail-store \.store-badge \.store-badge-caption\{[^}]*-webkit-text-stroke:\.12px currentColor/);
console.log('PASS: restrained PDF-style screen ink on every built-in logo and caption; exact dimensions and colors unchanged');
