/* Bank statement normalization for the two verified official formats. Pure parsing and explicit, non-mutating registration planning. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ledger-import.js'):root.LedgerImport);if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerBankImport=api})(globalThis,I=>{
'use strict';
const fail=m=>{throw Error(m)};
const norm=v=>String(v??'').normalize('NFKC').trim();
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const integer=(v,blank=false,signed=false)=>{
 const s=norm(v).replace(/円$/,'').replace(/−/g,'-');
 if(blank&&!s)return 0;
 if(!(signed?/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/).test(s))fail('明細の金額形式が不正です。');
 const n=Number(s.replaceAll(',',''));if(!Number.isSafeInteger(n)||Math.abs(n)>999999999)fail('明細の金額が上限を超えています。');return n;
};
const description=v=>norm(v).replace(/\s+/g,' ').slice(0,300);
function row(day,change,balance,memo){
 if(!date(day)||!Number.isSafeInteger(change)||!change||!Number.isSafeInteger(balance))fail('取引日・増減額・残高が不正です。');
 return {date:day,kind:change>0?'income':'expense',amount:Math.abs(change),balance,memo:description(memo)||'摘要なし'};
}
const signed=r=>r.kind==='income'?r.amount:-r.amount;
// File identities exist only in this parsing session; they are never part of
// returned rows, saved ledger records, backups, or diagnostic output.
const sourceAccounts=new WeakMap(),sourceIds=new WeakMap();
function rememberAccount(result,key){if(key)sourceAccounts.set(result,key);return result;}
function finish(source,rows,expected){
 if(!rows.length||rows.length>2000)fail('対象明細は1〜2,000件で指定してください。');
 const consistent=a=>a.every((r,i)=>!i||r.date>=a[i-1].date&&a[i-1].balance+signed(r)===r.balance);
 if(!consistent(rows)){const rev=[...rows].reverse();if(!consistent(rev))fail('日付順・取引後残高の連続性が一致しません。原本を確認してください。');rows=rev;}
 if(expected!==undefined&&expected!==rows.length)fail('明細件数が一致しません。');
 const income=rows.reduce((n,r)=>n+(r.kind==='income'?r.amount:0),0),expense=rows.reduce((n,r)=>n+(r.kind==='expense'?r.amount:0),0);
 return {source,rows,opening:rows[0].balance-signed(rows[0]),closing:rows.at(-1).balance,income,expense,first:rows[0].date,last:rows.at(-1).date};
}
function yucho(text){
 const rows=I.csv(text),head=['取引日','入出金明細ID','受入金額(円)','払出金額(円)','詳細1','詳細2','現在(貸付)高'];
 const h=rows.findIndex(r=>head.every((x,i)=>norm(r[i])===x));
 if(h<0||h>20||!rows.slice(0,h).some(r=>norm(r[0])==='お客さま口座情報'))fail('ゆうちょ公式CSVの見出しが見つかりません。');
 const count=rows.slice(0,h).map(r=>norm(r[0]).match(/^明細件数:\s*(\d+)$/)).find(Boolean);
 if(!count)fail('ゆうちょ公式CSVの明細件数が見つかりません。');
 const ids=new Set(),records=rows.slice(h+1).map((r,i)=>{
  try{
   if(r.length<7||r.slice(7).some(x=>norm(x)))fail('列数が一致しません。');
   const stamp=norm(r[0]),id=norm(r[1]),inc=integer(r[2],true),out=integer(r[3],true);
   if(!/^\d{8}$/.test(stamp)||!/^\d{1,40}$/.test(id)||ids.has(id)||((inc>0)===(out>0)))fail('日付・取引識別番号・入出金区分が不正です。');
   ids.add(id);
   const parsed=row(stamp.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),inc-out,integer(r[6],false,true),[r[4],r[5]].map(description).filter(Boolean).join(' ／ '));
   sourceIds.set(parsed,id);return parsed;
  }catch(e){fail('ゆうちょ明細 '+(i+1)+'件目：'+e.message)}
 });
 const result=finish('yucho',records,Number(count[1]));
 const headers=rows.slice(0,h).filter(r=>norm(r[0])==='お客さま口座番号:');
 const number=headers.length===1?norm(headers[0].slice(1).join('')).replace(/[\s-]/g,''):'';
 return rememberAccount(result,/^[0-9]{6,20}$/.test(number)?'yucho:'+number:null);
}
// Both bank CSV formats converge on the same running-balance validator.
// Match explicit columns, never guess the amount or its direction.
const csvHeader=v=>norm(v).replace(/\s/g,'').replace(/\(円\)$/,'');
const csvDate=v=>{
 const s=norm(v),m=s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/)||s.match(/^(\d{4})(\d{2})(\d{2})$/)||s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
 return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';
};
// MyGate's 21-column export uses the first date/time for the export itself,
// and the separate 取扱日付 fields for each transaction. Amounts are unsigned;
// the direction is explicitly encoded in 取引名. The final 合計 row is a balance.
const mygateHead=['レコード区分','年','月','日','時','分','連絡先名','金融機関名','支店名','口座番号区分','口座種別','口座番号','再送表示','取引名','取扱日付年','取扱日付月','取扱日付日','金額','取引後残高','摘要','コメント'];
function resonaMyGate(rows){
 if(rows[0].length!==mygateHead.length||!mygateHead.every((h,i)=>csvHeader(rows[0][i])===h))fail('りそなマイゲートCSVの列構成が一致しません。');
 const data=rows.slice(1),records=[];
 const account=r=>r.slice(7,12).map(norm);
 const firstAccount=account(data[0]||[]);
 if(firstAccount.length!==5||firstAccount[0]!=='りそな銀行'||firstAccount.some(x=>!x))fail('りそな銀行の口座情報を確認できません。');
 let closing=null;
 for(const [i,r] of data.entries()){
  try{
   if(r.length!==mygateHead.length)fail('列数が一致しません。');
   if(account(r).some((x,j)=>x!==firstAccount[j]))fail('複数口座の明細は個別に選択してください。');
   const type=norm(r[0]),direction=norm(r[13]);
   if(type==='合計'){
    if(i!==data.length-1||closing!==null||direction!=='残高'||norm(r[17])||r.slice(14,17).some(x=>norm(x)))fail('最終残高の行が不正です。');
    closing=integer(r[18],false,true);continue;
   }
   if(type!=='明細'||!['入金','支払'].includes(direction))fail('取引名・レコード区分が不正です。');
   const day=csvDate(r.slice(14,17).map(norm).join('/'));
   const amount=integer(r[17]),balance=integer(r[18],false,true);
   records.push(row(day,direction==='入金'?amount:-amount,balance,description(r[19])||description(r[20])));
  }catch(e){fail('りそなCSV '+(i+1)+'行目：'+e.message)}
 }
 if(closing===null)fail('りそなCSVの最終残高（合計行）がありません。');
 const result=finish('resona',records);
 if(result.closing!==closing)fail('取引明細と合計行の最終残高が一致しません。');
 return rememberAccount(result,/^\d+$/.test(firstAccount[4])?'resona:'+JSON.stringify(firstAccount):null);
}
function resonaCsv(text){
 const rows=I.csv(text);
 if(rows[0]&&csvHeader(rows[0][0])==='レコード区分')return resonaMyGate(rows);
 const aliases={
  day:['日付','取引日','お取引日','年月日','取引年月日','取引日付'],
  memo:['摘要','お取引内容','取引内容','取引名','内容','摘要1','摘要2','備考','メモ'],
  inc:['入金','入金額','入金金額','お預り金額','お預かり金額','お預入金額','お預入れ金額','お預入れ','お預り','預入金額','受入金額'],
  out:['出金','出金額','出金金額','お支払金額','お支払い金額','お支払','お支払い','払出金額','引出金額','お引出し金額'],
  amount:['入出金','入出金額','入出金金額','取引金額','お取引金額'],
  balance:['残高','取引後残高','お取引後残高','差引残高','現在残高','お取引残高','お預り残高']
 };
 const match=(r,k)=>r.map(csvHeader).map((x,i)=>aliases[k].includes(x)?i:-1).filter(i=>i>=0);
 const header=rows.slice(0,30).map((r,h)=>({h,...Object.fromEntries(Object.keys(aliases).map(k=>[k,match(r,k)]))})).find(c=>c.day.length===1&&c.balance.length===1&&c.memo.length&&((c.inc.length===1&&c.out.length===1&&!c.amount.length)||(c.amount.length===1&&!c.inc.length&&!c.out.length)));
 if(!header)fail('りそなCSVの取引日・入出金額・残高・摘要の見出しを特定できません。公式明細の列名を確認してください。');
 const c=header,idx=k=>c[k][0],size=rows[c.h].length,records=[];
 const blank=v=>['','-','−','―'].includes(norm(v));
 for(const [i,r] of rows.slice(c.h+1).entries()){
  try{
   if(r.length!==size&&!(r.length<size&&rows[c.h].slice(r.length).every(x=>!norm(x))))fail('列数が一致しません。');
   let change;
   if(c.amount.length){
    const a=norm(r[idx('amount')]);
    if(!/^[+\-−]/.test(a))fail('入出金額の符号が確認できません。');
    change=integer(a,false,true);
   }else{
    const inc=blank(r[idx('inc')])?0:integer(r[idx('inc')]),out=blank(r[idx('out')])?0:integer(r[idx('out')]);
    if((inc>0)===(out>0))fail('入金と出金の区分が不正です。');
    change=inc-out;
   }
   records.push(row(csvDate(r[idx('day')]),change,integer(r[idx('balance')],false,true),c.memo.map(j=>description(r[j])).filter(Boolean).join(' ／ ')));
  }catch(e){fail('りそなCSV '+(i+1)+'件目：'+e.message)}
 }
 return finish('resona',records);
}
function compare(result,state,accountId){
 const bank=originalMovements(state.bankEntries||[]).rows.filter(r=>r.accountId===accountId),cash=state.entries||[],paypay=state.paypayTransactions||[];
 return result.rows.map(r=>{
  const same=bank.filter(x=>x.date===r.date&&x.kind===r.kind&&x.amount===r.amount);
  const exact=same.filter(x=>(x.passbookBalance??x.balance)===r.balance);
  const related=cash.some(x=>x.date===r.date&&x.amount===r.amount)||paypay.some(x=>x.date===r.date&&(x.inc===r.amount||x.out===r.amount))||(state.bankEntries||[]).some(x=>x.accountId!==accountId&&x.date===r.date&&x.amount===r.amount);
  return {...r,status:!accountId?'口座未選択':exact.length===1&&same.length===1?'登録済み候補':same.length?'重複候補':related?'関連取引候補':'未照合',matchCount:same.length};
 });
}
// Merge only exact overlaps. Shared rows anchor the sequence even when selected
// files are out of order or multiple transactions share the same date.
const rowKey=r=>JSON.stringify([r.date,r.kind,r.amount,r.balance,r.memo]);
const balanceKey=r=>JSON.stringify([r.date,r.kind,r.amount,r.balance]);
function combine(results){
 if(!Array.isArray(results)||!results.length||results.length>10||results.some(r=>!r||r.source!==results[0].source))fail('同じ銀行の公式明細を選択してください。');
 const identities=results.map(r=>sourceAccounts.get(r)),known=identities.filter(Boolean);
 if(new Set(known).size>1)fail('異なる口座の公式明細が混在しています。口座ごとに選択してください。');
 const accountCheck=known.length===results.length?'known':known.length?'partial':'unknown';
 const nodes=new Map(),byBalance=new Map(),byId=new Map(),byFact=new Map(),preceding=new Map(),following=new Map();
 let duplicates=0;
 for(const result of results){
  const within=new Set();let prev=null;
  if(!result.rows.length)fail('公式明細がありません。');
  for(const r of result.rows){
   const key=rowKey(r),bk=balanceKey(r),id=sourceIds.get(r);
   if(within.has(bk))fail('同じファイル内に日付・金額・残高が同じ明細があります。個別照合が必要です。');
   within.add(bk);
   if(byBalance.has(bk)&&byBalance.get(bk)!==key)fail('ファイル間の同日・同額・同残高の摘要が異なります。個別照合が必要です。');
   byBalance.set(bk,key);
   if(id){
    if(byId.has(id)&&byId.get(id)!==key||byFact.has(key)&&byFact.get(key)!==id)fail('ファイル間の取引識別番号と明細内容が一致しません。個別照合が必要です。');
    byId.set(id,key);byFact.set(key,id);
   }
   if(nodes.has(key))duplicates++;else nodes.set(key,{...r,key});
   if(prev!==null){
    const last=nodes.get(prev);
    if(last.date>r.date||last.balance+signed(r)!==r.balance||following.has(prev)&&following.get(prev)!==key||preceding.has(key)&&preceding.get(key)!==prev)fail('重複するファイルの取引順・残高が一致しません。個別照合が必要です。');
    following.set(prev,key);preceding.set(key,prev);
   }
   prev=key;
  }
 }
 if(nodes.size>2000)fail('重複を除いた登録候補は一度に2,000件までです。');
 const chains=[],visited=new Set();
 for(const key of nodes.keys()){
  if(preceding.has(key))continue;
  const chain=[];
  for(let k=key;k!==undefined;k=following.get(k)){
   if(visited.has(k))fail('ファイル間の取引順が循環しています。個別照合が必要です。');
   visited.add(k);chain.push(nodes.get(k));
  }
  chains.push(chain);
 }
 if(visited.size!==nodes.size)fail('ファイル間の取引順が循環しています。個別照合が必要です。');
 chains.sort((a,b)=>a[0].date.localeCompare(b[0].date));
 let balanceGaps=0;
 for(let i=1;i<chains.length;i++){
  const last=chains[i-1].at(-1),first=chains[i][0];
  if(last.date>=first.date)fail('日付が重複するファイルを共通明細でつなげられません。ファイルを個別に照合してください。');
  if(last.balance+signed(first)!==first.balance)balanceGaps++;
 }
 return {source:results[0].source,rows:chains.flat(),files:results.length,duplicates,results,accountCheck,segments:chains.length,balanceGaps};
}
// Shared bank identity and original-movement projection. Split ledger entries
// are accounting allocations, not separate bank transactions.
function bankService(name){
 const n=norm(name);
 return /^(?:りそな銀行|埼玉りそな銀行|関西みらい銀行|みなと銀行)(?:$|[ (（・／/【])/.test(n)?'りそなグループ':
 /^(?:ゆうちょ銀行|ゆうちょ)(?:$|[ (（・／/【])/.test(n)?'ゆうちょ銀行':null;
}
function statementAccount(name,source){
 const n=norm(name);
 return source==='resona'?/^りそな銀行(?:$|[ (（・／/【])/.test(n):source==='yucho'&&bankService(n)==='ゆうちょ銀行';
}
function originalMovements(entries){
 const groups=new Map(),rows=[],conflicts=[];
 for(const e of entries||[]){
  const group=e.supportSource||e.noteSource?.group||(e.noteSource?e.id:null);
  if(group==null){if(e.reconcileOriginal)conflicts.push(e);else rows.push(e);continue;}
  if(!groups.has(group))groups.set(group,[]);groups.get(group).push(e);
 }
 for(const [group,parts] of groups){
  const base=parts.find(e=>e.id===group),o=base?.reconcileOriginal;
  if(!o||o.id!==group||o.supportSource||o.noteSource||o.reconcileOriginal||
   !Number.isSafeInteger(o.amount)||o.amount<=0||!date(o.date)||!['income','expense'].includes(o.kind)||
   parts.some(e=>e.accountId!==o.accountId||e.date!==o.date||e.kind!==o.kind||e.transferId||e.purchaseLink||!Number.isSafeInteger(e.amount)||e.amount<=0)||
   parts.reduce((n,e)=>n+e.amount,0)!==o.amount){
    conflicts.push(...parts);continue;
  }
  const balances=[...new Set([o.passbookBalance??o.balance,...parts.map(e=>e.passbookBalance??e.balance)].filter(Number.isSafeInteger))];
  if(balances.length>1){conflicts.push(...parts);continue;}
  // A one-entry allocation can have acquired new, matching official evidence.
  const evidence=[...(o.documentEvidence||[]),...(base.documentEvidence||[])];
  rows.push({...o,...(balances.length?{passbookBalance:balances[0]}:{}),documentEvidence:evidence,splitOriginal:true});
 }
 return {rows,conflicts};
}
function candidates(combined,state,accountId){
 const bank=state.bankEntries||[],cash=state.entries||[],paypay=state.paypayTransactions||[];
 const originals=originalMovements(bank),blockedDays=new Set(originals.conflicts.filter(e=>e.accountId===accountId).map(e=>e.date));
 const recorded=x=>x.passbookBalance??x.balance,identity=x=>JSON.stringify([x.date,x.kind,x.amount]),sameIndex=new Map();
 for(const e of originals.rows)if(e.accountId===accountId){const k=identity(e);if(!sameIndex.has(k))sameIndex.set(k,[]);sameIndex.get(k).push(e)}
 const relatedIndex=new Map(),dayMs=86400000,accountNames=new Map();
 for(const a of state.bankAccounts||[])if(!accountNames.has(a.id))accountNames.set(a.id,a.name);
 let ordinal=0;
 const addRelated=(e,amounts,account)=>{const day=Date.parse(e.date),order=ordinal++;if(!Number.isFinite(day))return;
  for(const amount of new Set(amounts)){
   if(!Number.isSafeInteger(amount)||amount<=0)continue;
   const key=JSON.stringify([amount,day]);if(!relatedIndex.has(key))relatedIndex.set(key,[]);
   relatedIndex.get(key).push({e,account,order});
  }
 };
 for(const e of cash)addRelated(e,[e.amount],'現金・電子決済');
 for(const e of bank)if(e.accountId!==accountId)addRelated(e,[e.amount],accountNames.get(e.accountId)||'別口座');
 for(const e of paypay)addRelated({...e,memo:e.type+' '+(e.merchant||'')},[e.inc,e.out],'PayPay');
 return combined.rows.map(r=>{
  const same=sameIndex.get(identity(r))||[];
  const splitConflict=blockedDays.has(r.date),split=splitConflict||same.some(x=>x.splitOriginal);
  const exact=same.filter(x=>recorded(x)===r.balance);
  const match=same.filter(x=>recorded(x)==null&&!x.reconcileOriginal&&!x.supportSource&&!x.noteSource);
  const day=Date.parse(r.date),hits=[];
  for(let offset=-3;offset<=3;offset++)for(const hit of relatedIndex.get(JSON.stringify([r.amount,day+offset*dayMs]))||[])hits.push(hit);
  const other=hits.sort((a,b)=>a.order-b.order).map(({e,account})=>({...e,account}));
  return {...r,same,exact,match,split,splitConflict,other,canAdd:!!accountId&&!split&&!exact.length&&!match.length&&!same.some(x=>recorded(x)==null),status:!accountId?'口座未選択':splitConflict?'内訳分割の原本要確認':split?'内訳照合済み候補（保留）':exact.length===1?'登録済み候補（追加しない）':exact.length>1?'複数の登録済み候補（保留）':same.length?'同日・同額候補あり':other.length?'関連取引候補あり':'新規候補'};
 });
}

// Only propose high-confidence classifications; bulk import assigns the rest to その他.
// A bank memo without a counterparty is not a repeatable learning signal.
const memoKey=v=>norm(v).toUpperCase().replace(/[\s　／/()（）・:：]/g,'');
const genericMemo=v=>!v||/^(?:入金|出金|収入|支出|摘要なし|銀行|他行|タコウ|振込|フリコミ|振替|フリカエ|口座振替|引落|引き落とし|振込入金|振込出金|入金銀行|出金銀行|入金タコウ|出金タコウ|入金他行|出金他行|テスト|明細)$/.test(v);
const specialMemo=v=>/チャージ|CHARGE|ﾁｬｰｼﾞ|PAYPAY|ペイペイ|PAIDY|ペイディ|メルペイ|MERPAY|クレジット|カード|楽天ペイ|楽天キャッシュ|RAKUTENPAY|D払い|AUPAY|SUICA|スイカ|ICOCA|イコカ|PASMO|パスモ|WAON|NANACO|ナナコ|楽天EDY|FAMIPAY|ファミペイ|QUICPAY|ID決済|振込手数料|繰越|初期残高|開始残高/.test(v);
function priorMemoKeys(e){
 return new Set([memoKey(e.memo),...(e.documentEvidence||[]).filter(x=>x.source==='bankApp'||x.source==='passbook').map(x=>memoKey(x.memo))].filter(k=>!genericMemo(k)));
}
function suggestions(rows,state,accountId,categories){
 const choices=Object.create(null),history=(state.bankEntries||[]).filter(x=>x.accountId===accountId),account=(state.bankAccounts||[]).find(x=>x.id===accountId);
 if(!account)return choices;
 const claims=new Map();
 for(const r of rows)for(const m of r.match)claims.set(m.id,(claims.get(m.id)||0)+1);
 const available=(kind,category)=>(categories[kind]||[]).includes(category);
 const ordinary=c=>!['未分類（要確認）','その他（未確認）','その他（要確認）','現金振替','口座間振替','Paidy','ポイント還元','残高還元','還元（内訳未確認）','ポイント・残高獲得'].includes(c);
 const historyIndex=new Map();
 for(const e of history){
  if(['未分類（要確認）','その他（未確認）','その他（要確認）'].includes(e.category)||e.bankImportUnclassified&&e.category==='その他')continue;
  for(const key of priorMemoKeys(e)){
   const k=JSON.stringify([e.kind,key]);if(!historyIndex.has(k))historyIndex.set(k,new Set());
   historyIndex.get(k).add(e.category);
  }
 }
 for(const r of rows){
  const key=memoKey(r.memo),match=r.match[0];
  if(r.split||r.exact.length||r.other.length)continue;
  if(r.same.length===1&&r.match.length===1&&claims.get(match.id)===1&&!genericMemo(key)&&priorMemoKeys(match).has(key)){
   choices[r.key]={action:'match',id:match.id,reason:'日付・金額・摘要が一致する既存明細'};continue;
  }
  if(!r.canAdd||r.same.length||genericMemo(key)||specialMemo(key))continue;
  const seen=historyIndex.get(JSON.stringify([r.kind,key]))||new Set();
  // A conflicting past classification deliberately blocks the keyword fallback.
  if(seen.size>1)continue;
  let category='',reason='';
  if(seen.size===1&&ordinary([...seen][0])&&available(r.kind,[...seen][0])){
   category=[...seen][0];reason='同じ銀行・摘要の過去の登録';
  }else if(r.kind==='income'&&/^(?:入金|振込|フリコミ)?(?:給与|キュウヨ|給料|キュウリョウ)(?:入金|振込|フリコミ)?$/.test(key)){
   category='給与';reason='摘要に給与の明示';
  }else if(r.kind==='income'&&/^(?:入金|振込|フリコミ)?(?:年金|ネンキン|国民年金|厚生年金|障害年金)(?:入金|振込|フリコミ)?$/.test(key)){
   category='年金';reason='摘要に年金の明示';
  }else if(account.manager==='自己管理'&&!/手数料|振込|振替|チャージ|貸付|返済/.test(key)&&/^(?:入金|出金|現金|預入|払戻|引出|引き出し|お預入れ|お引出し)?ATM(?:入金|出金|現金|預入|払戻|引出|引き出し|お預入れ|お引出し)?$/.test(key)&&(!seen.size||seen.has('現金振替'))){
   category='現金振替';reason='自己管理口座のATM現金取引';
  }else if(r.kind==='expense'&&/^(?:家賃|ヤチン)(?:引落|口座振替|支払)?$/.test(key)){
   category='家賃';reason='摘要に家賃の明示';
  }else if(r.kind==='expense'&&/^(?:電気料金|電気代|水道料金|水道代|ガス料金|ガス代)(?:引落|口座振替|支払)?$/.test(key)){
   category='水道光熱費';reason='摘要に公共料金の明示';
  }else if(r.kind==='expense'&&/^(?:電話料金|携帯電話料金|通信料金|インターネット料金)(?:引落|口座振替|支払)?$/.test(key)){
   category='通信費';reason='摘要に通信料金の明示';
  }
  if(category&&available(r.kind,category)&&(!seen.size||seen.has(category)))choices[r.key]={action:'add',category,reviewed:false,reason};
 }
 return choices;
}
// One deliberate category selection can be reused for identical, unambiguous new rows.
function sameMemoGroup(rows,row){
 if(!row.canAdd||row.same.length||row.other.length)return [];
 const key=memoKey(row.memo);
 if(genericMemo(key)||specialMemo(key))return [];
 return rows.filter(r=>r.canAdd&&!r.same.length&&!r.other.length&&r.kind===row.kind&&memoKey(r.memo)===key);
}

function prepareRegistration(combined,state,accountId,choices,categories,makeId,normalizeMemo=x=>x){
 if(!(state.bankAccounts||[]).some(a=>a.id===accountId))fail('登録先の銀行口座を選択してください。');
 const rows=candidates(combined,state,accountId),next=[...(state.bankEntries||[])],used=new Set(),added=[],matched=[];
 for(const r of rows){
  const c=choices[r.key];
  if(!c||c.action==='hold')continue;
  if(c.action==='match'){
   if(r.split||r.exact.length||!r.match.some(x=>x.id===c.id)||used.has(c.id))fail('照合対象が一意ではありません。');
   const i=next.findIndex(x=>x.id===c.id);if(i<0)fail('照合対象がありません。');
   const old=next[i],evidence={source:'bankApp',date:r.date,kind:r.kind,amount:r.amount,memo:r.memo,balance:r.balance};
   next[i]={...old,passbookBalance:r.balance,documentEvidence:[...(old.documentEvidence||[]),evidence]};
   used.add(c.id);matched.push(next[i]);continue;
  }
  if(c.action!=='add'||!r.canAdd||!categories[r.kind]?.includes(c.category))fail('登録方法・勘定科目を確認してください。');
  if(r.other.length&&!c.reviewed&&!c.bulkUnclassified)fail('関連取引候補を確認してください。');
  const id=makeId();
  if(typeof id!=='string'||!id||next.some(x=>x.id===id))fail('明細IDの重複を検出しました。');
  const value={id,accountId,date:r.date,kind:r.kind,amount:r.amount,passbookBalance:r.balance,category:c.category,...(c.bulkUnclassified?{bankImportUnclassified:true}:{}),memo:normalizeMemo(r.memo,r.kind),documentEvidence:[{source:'bankApp',date:r.date,kind:r.kind,amount:r.amount,memo:r.memo,balance:r.balance}]};
  next.push(value);added.push(value);
 }
 return {next:added.length+matched.length?{...state,bankEntries:next}:state,changes:added.length+matched.length,added,matched};
}

const pendingCategory='その他';
// The user confirms the imported official statements as a batch. Unknown accounting
// classification does not prevent recording a verified bank movement.
function prepareBulk(combined,state,accountId,categories,makeId,normalizeMemo=x=>x){
 const rows=candidates(combined,state,accountId),choices=suggestions(rows,state,accountId,categories);
 let held=0,already=0;
 for(const r of rows){
  if(choices[r.key])continue;
  if(r.exact.length===1&&r.same.length===1&&!r.splitConflict&&(!r.split||r.exact[0].splitOriginal)){already++;continue;}
  // Same-bank uncertain duplicates remain held. Unknown classifications go to その他
  // by user request; cross-account candidates remain flagged for later review.
  if(r.canAdd&&!r.same.length){choices[r.key]={action:'add',category:pendingCategory,reviewed:false,bulkUnclassified:true};}
  else held++;
 }
 const cats={income:[...new Set([...(categories.income||[]),pendingCategory])],expense:[...new Set([...(categories.expense||[]),pendingCategory])]};
 const plan=prepareRegistration(combined,state,accountId,choices,cats,makeId,normalizeMemo);
 const next=plan.next,account=(state.bankAccounts||[]).find(a=>a.id===accountId),existing=account.officialBalances||[],observed=new Map(existing.map(x=>[x.date,x.amount])),days=new Map(),physical=originalMovements((next.bankEntries||[]).filter(e=>e.accountId===accountId)),localDays=new Map(),blockedDays=new Set(physical.conflicts.map(e=>e.date));
 for(const e of physical.rows){if(!localDays.has(e.date))localDays.set(e.date,[]);localDays.get(e.date).push(e);}
 for(const r of rows){if(!days.has(r.date))days.set(r.date,[]);days.get(r.date).push(r)}
 let observedCount=0,referenceConflicts=0;
 for(const [day,dayRows] of days){
  // Prefer a single official file covering all imported rows of that day; never
  // guess an order across partial overlapping files with conflicting terminal balances.
  const keys=new Set(dayRows.map(rowKey)),ends=[];
  for(const result of combined.results||[]){
   if(result.format==='pdf'&&result.summaryMatches===false)continue;
   const inDay=result.rows.filter(r=>r.date===day);
   if(inDay.length===keys.size&&inDay.every(r=>keys.has(rowKey(r))))ends.push(inDay.at(-1).balance);
  }
  if(!ends.length||new Set(ends).size!==1){referenceConflicts++;continue}
  const amount=ends[0];
  // A local row absent from the statement may follow the last official record.
  // Do not silently treat a partial-day statement as an end-of-day checkpoint.
  const local=localDays.get(day)||[],officialKeys=new Set(dayRows.map(balanceKey)),localKeys=local.map(e=>balanceKey({...e,balance:e.passbookBalance??e.balance}));
  if(blockedDays.has(day)||localKeys.length!==officialKeys.size||new Set(localKeys).size!==localKeys.length||localKeys.some(k=>!officialKeys.has(k))||
    account.lastVerifiedBalance?.date===day&&account.lastVerifiedBalance.amount!==amount||
    observed.has(day)&&observed.get(day)!==amount){referenceConflicts++;continue}
  if(!observed.has(day)){observed.set(day,amount);observedCount++}
 }
 if(observed.size>20000)fail('公式残高の保存件数が上限を超えています。');
 const officialBalances=[...observed].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,amount])=>({date,amount}));
 const final=observedCount?{...next,bankAccounts:next.bankAccounts.map(a=>a.id===accountId?{...a,officialBalances}:a)}:next;
 return {...plan,next:final,changes:plan.changes+observedCount,held,already,pending:plan.added.filter(e=>e.bankImportUnclassified).length,observedCount,referenceConflicts,latest:officialBalances.at(-1)||null};
}

return {yucho,resonaCsv,compare,combine,bankService,statementAccount,originalMovements,candidates,suggestions,sameMemoGroup,prepareRegistration,prepareBulk,pendingCategory};

});
