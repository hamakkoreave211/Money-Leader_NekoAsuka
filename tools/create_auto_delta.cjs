/* Local-only producer. The operator must verify each evidence source first. */
const fs=require('node:fs');
const {webcrypto}=require('node:crypto');
const A=require('../app/src/main/assets/ledger-auto-delta.js');
const [backup,delta,evidence,stream,out]=process.argv.slice(2);
(async()=>{
 if(!backup||!delta||!evidence||!stream||!out||process.argv.length!==7)throw Error('Usage: node tools/create_auto_delta.cjs BACKUP DELTA EVIDENCE STREAM_ID NEW_OUTPUT');
 const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
 const state=read(backup),packet=read(delta),proof=read(evidence);
 const p={schema:A.SCHEMA,kind:'delta',streamId:stream,revision:(state.autoDeltaHistory?.revision??0)+1,baseRevision:state.dataRevision??194,baseHash:await A.digest(state,webcrypto),packet,evidence:proof};
 const raw=JSON.stringify(p);
 const result=await A.prepare(state,A.parse(raw),stream,webcrypto);
 if(result.status!=='ready')throw Error(result.reason);
 fs.writeFileSync(out,raw,{flag:'wx',mode:0o600});
 console.log('Prepared validated candidate; Android independently rechecks before saving.');
})().catch(e=>{console.error(e.message);process.exit(1)});
