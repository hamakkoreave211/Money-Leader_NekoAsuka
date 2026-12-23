/* Operator-confirmed recovery candidate only; no remote publication. */
'use strict';
const fs=require('node:fs');
const A=require('../app/src/main/assets/ledger-auto-delta.js');
const P=require('./produce_auto_delta.cjs');
async function main(){
 const [flag,backup,pending,hash,out,...extra]=process.argv.slice(2);
 if(flag!=='--confirmed-fresh-backup'||!backup||!pending||!out||!hash||extra.length)
  throw Error('Usage: node tools/rebase_auto_delta.cjs --confirmed-fresh-backup BACKUP PENDING EXPECTED_CANONICAL_SHA256 NEW_OUTPUT');
 const result=await P.rebasePending(JSON.parse(fs.readFileSync(backup,'utf8')),A.parse(fs.readFileSync(pending,'utf8')),hash);
 const {raw,...status}=result;
 if(result.status==='ready')fs.writeFileSync(out,raw,{flag:'wx',mode:0o600});
 console.log(JSON.stringify(status));
}
main().catch(()=>{console.error('Recovery validation failed; no file published.');process.exitCode=1});
