const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../app/src/main');
const html=fs.readFileSync(path.join(root,'assets/index.html'),'utf8');
const native=fs.readFileSync(path.join(root,'java/jp/neko/moneyocr/LedgerActivity.java'),'utf8');
const scripts=[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]);
const allowed=[...native.matchAll(/\(ORIGIN \+ "\/assets\/([^"]+)"\)\.equals\(url\)/g)].map(m=>m[1]);
assert(scripts.includes('ledger-bank-import.js'));
for(const script of scripts){
 assert(fs.existsSync(path.join(root,'assets',script)),'Missing APK asset: '+script);
 assert(allowed.includes(script),'Android WebView blocks bundled script: '+script);
}
assert(native.includes('LOAD_NO_CACHE'));
assert(native.includes('403, "Forbidden"'));
assert(!native.includes('url.startsWith(ORIGIN + "/assets/")'));
const manifest=fs.readFileSync(path.join(root,'AndroidManifest.xml'),'utf8');
assert(manifest.includes('android.permission.INTERNET')&&!manifest.includes('android.permission.INTERNET" tools:node="remove"'));
console.log('PASS: every HTML script resolves to a bundled asset explicitly allowed by Android WebView, including bank import, while unknown resources stay blocked');
