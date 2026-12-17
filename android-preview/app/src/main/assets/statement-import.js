/* Official statement import: structured columns, explicit direction, review before commit. */
(function(root){
'use strict';
function csv(text){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 const s=String(text).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 for(let i=0;i<s.length;i++){
  const c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
  if(c===','||c==='\n'){row.push(cell);cell='';closed=false;if(c==='\n'){if(row.some(v=>v.trim()))rows.push(row);row=[]}continue}
  if(closed){if(c===' '||c==='\t')continue;throw Error('CSVの引用符を確認してください。')}
  if(c==='"'){if(cell!=='')throw Error('CSVの引用符を確認してください。');quoted=true}else cell+=c;
 }
 if(quoted)throw Error('CSVの引用符が閉じていません。');
 if(cell||row.length){row.push(cell);if(row.some(v=>v.trim()))rows.push(row)}
 if(rows.length>3001||rows.some(r=>r.length>100))throw Error('CSVを3000件以下に分割してください。');
 return rows;
}
const norm=v=>String(v||'').normalize('NFKC').replace(/[\s・:：()（）]/g,'').toLowerCase().replace(/(?:単位)?円$/,'');
const aliases={
 date:['日付','取引日','取引日時','お取引日','取引年月日','利用日','利用日時','決済日時','決済日','年月日','日付時刻','取扱日','記帳日'],
 memo:['摘要','お取引内容','取引内容','取引先','利用店舗','利用先','店舗名','加盟店名','内容','備考','摘要内容','お取引摘要','取引摘要','お取引先','相手先'],
 income:['入金','入金額','お預入金額','お預り金額','お預入額','お預り額','お預かり金額','お預け入れ金額','預入額','入金金額','受取金額','預入金額','入金金額円','入金額円'],
 expense:['出金','出金額','お支払金額','お支払額','お引出し金額','お引出金額','引出金額','払戻額','支払額','出金金額','払戻金額','支払金額','支出金額','出金金額円','出金額円','支払金額円'],
 amount:['金額','金額円','取引金額','取引金額円','利用金額','利用金額円','決済金額','決済金額円'],
 direction:['区分','入出金区分','取引区分','取引種別','種別','取引種類','決済種別','処理内容'],
 balance:['残高','残高円','取引後残高','差引残高','お取引後残高','預金残高','残高金額','残高金額円','差引残高金額','お取引後の残高']
};
function guess(header){let result={};for(const [key,v] of Object.entries(aliases)){const found=header.map((x,i)=>v.some(alias=>norm(alias)===norm(x))?i:-1).filter(i=>i>=0);result[key]=found.length===1?found[0]:-1}return result}
// Some official exports include report metadata before the transaction header.
// Accept only a unique, explicitly identifiable header; never infer column meaning.
function resonaHeader(rows){
 const matches=[];
 for(let i=0;i<Math.min(rows.length,25);i++){
  const c=guess(rows[i]);
  if(c.date>=0&&c.memo>=0&&(c.income>=0||c.expense>=0||c.amount>=0))matches.push(i);
 }
 if(matches.length!==1)throw Error('入出金明細の見出しを一意に確認できません。原本の見出し行から貼り付けてください。');
 return matches[0];
}
function dateOf(value){
 const v=String(value||'').normalize('NFKC').trim();
 const m=v.match(/^(\d{4})[\-/年.](\d{1,2})[\-/月.](\d{1,2})(?:日)?(?:$|[ T])/);if(!m)return '';
 const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');const t=new Date(d+'T00:00:00Z');return !isNaN(t)&&t.toISOString().slice(0,10)===d?d:'';
}
function money(v,blank=false){
 const s=String(v||'').normalize('NFKC').trim().replace(/[¥￥円,\s]/g,'').replace(/^△/,'-').replace(/^▲/,'-').replace(/^−/,'-');
 if(!s||s==='-')return blank?0:null;if(!/^[+-]?\d+$/.test(s))return null;
 const n=Number(s);return Number.isSafeInteger(n)&&Math.abs(n)<=999999999?n:null;
}
function direction(v){
 const t=norm(v);if(/チャージ|振替|送金|出金|入金|返金|取消|キャンセル|ポイント|受取|受け取り/.test(t)){
  if(/^(入金|預入|お預入|受取|受け取り|返金)$/.test(t))return 'income';
  if(/^(出金|払戻|支払|支払い)$/.test(t))return 'expense';
  return '';
 }
 if(/^(入|収入|預入|お預入|income|credit)$/.test(t))return 'income';
 if(/^(出|支出|支払|支払い|お支払|決済|購入|利用|expense|debit)$/.test(t))return 'expense';
 return '';
}
function parse(rows,columns,{signed=false,payment=false,firstRow=2}={}){
 const out=[],errors=[];
 const index=k=>Number.isInteger(columns[k])?columns[k]:-1;
 for(let j=0;j<rows.length;j++){
  const r=rows[j],get=k=>index(k)>=0?r[index(k)]??'':'';
  const date=dateOf(get('date')),memo=(get('memo')||get('direction')).trim().slice(0,180);
  let kind='',amount=null,bal=index('balance')>=0&&get('balance').trim()?money(get('balance')):null;
  if(index('income')>=0||index('expense')>=0){
   const inc=index('income')>=0?money(get('income'),true):0,exp=index('expense')>=0?money(get('expense'),true):0;
   if(inc!==null&&exp!==null&&inc>=0&&exp>=0&&((inc>0)!==(exp>0))){kind=inc>0?'income':'expense';amount=inc||exp}
  }else if(index('amount')>=0){
   const raw=money(get('amount')),explicit=direction(get('direction'));
   if(raw!==null&&raw!==0){
    if(explicit&&raw<0&&explicit==='income')kind='';
    else kind=explicit||(signed?(raw<0?'expense':'income'):'');
    if(kind)amount=Math.abs(raw);
   }
  }
  const directionLabel=get('direction'),nonPurchase=/チャージ|振替|送金|返金|取消|キャンセル|残高追加|ポイント|受取|受け取り|引出|出金/.test(memo+' '+directionLabel);
  const purchaseExplicit=kind==='expense'&&!nonPurchase&&/支払|決済|購入|利用|乗車|運賃|物販/.test(directionLabel+' '+memo);
  if(!date||!kind||!amount||!memo||(index('balance')>=0&&get('balance').trim()&&bal===null)||/繰越|開始残高|初期残高/.test(memo)){
    errors.push(j+firstRow);continue;
  }
  out.push({date,kind,amount,memo,balance:bal,raw:[date,memo,kind,amount].join(' ／ '),segment:0,sourceLine:j+firstRow,eligible:!payment||purchaseExplicit});
 }
 return {rows:out,errors};
}
if(typeof module!=='undefined'&&module.exports)module.exports={csv,guess,resonaHeader,dateOf,money,parse};
if(!root||!root.document)return;
root.statementImportPanel=function(container,{resona=false}={}){
 const source=el('select');source.append(option('','サービスを選択'));
 for(const name of ['りそな銀行','ゆうちょ銀行','その他銀行','ICOCA','PayPay','Paidy','楽天ペイ','d払い','au PAY','Suica','PASMO','WAON','nanaco','その他電子決済'])source.append(option(name,name));
 const account=el('select'),accountBox=el('div'),text=el('textarea'),notice=el('p','','muted'),mapping=el('div'),preview=el('div');
 if(resona){source.value='りそな銀行';source.disabled=true;}
 let format='text';text.rows=8;text.placeholder='CSVまたは公式明細の認識文字・利用履歴を貼り付け';
 const bank=()=>/銀行$/.test(source.value);
 function updateAccount(){
  account.replaceChildren(option('','登録先口座を選択'));
  for(const a of state.bankAccounts||[])if(resona?(/りそな銀行/.test(a.name)&&!/埼玉りそな/.test(a.name)):(source.value==='その他銀行'||a.name.includes(source.value.replace('銀行',''))))account.append(option(a.id,a.name+(a.manager?'（'+a.manager+'）':'')));
  accountBox.hidden=!bank();mapping.replaceChildren();preview.replaceChildren();
 }
 accountBox.append(el('label','登録先口座'),account);
 const clearReview=()=>{mapping.replaceChildren();preview.replaceChildren()};
 text.oninput=clearReview;account.onchange=clearReview;
 function selectedAccount(){return (state.bankAccounts||[]).find(a=>a.id===account.value&&(!resona||(/りそな銀行/.test(a.name)&&!/埼玉りそな/.test(a.name))))}
 if(resona){
  const info=el('p','りそなグループアプリの普通預金明細を確認し、取引明細の画像を保存できる場合だけ取り込めます。ログインは公式アプリ・ブラウザで行います。','muted');
  const status=el('p','','muted');status.setAttribute('role','status');
  const launch=async target=>{
   try{if(!root.nekoOCR?.openResona)throw Error('Androidアプリ版で利用できます。');await root.nekoOCR.openResona(target);status.textContent='公式の連携先を開きました。明細を確認して台帳に戻ってください。';}catch(e){status.textContent=String(e.message||e)}
  };
  const screenshot=button('取引明細画像を選んで照合',async()=>{
   const a=selectedAccount();
   if(!a){status.textContent='りそな銀行の登録先口座を選択してください。';return}
   screenshot.disabled=true;status.textContent='画像を選択してください。';
   try{
    const x=await runNativeLedgerOCR('gallery','resona');
    if(!x){status.textContent=$('ocrStatus').textContent||'画像を選択できませんでした。';return}
    const current=(state.bankAccounts||[]).find(y=>y.id===a.id&&y.name===a.name);
    renderDataMatch($('matches'),'resonaLink');
    if(!current){alert('登録先口座が変更されました。画像を確認して口座を選び直してください。');return}
    bankOCRPanel(current,null,[current],x,'bankApp');
   }catch(e){status.textContent=String(e.message||e)}finally{screenshot.disabled=false}
  });
  container.append(el('h3','りそな銀行連携'),info,
   button('りそなグループアプリを開く',()=>launch('app')),
   button('マイゲート公式案内を開く',()=>launch('mygate')),
   accountBox,screenshot,status,
   el('p','マイゲートで入出金明細をCSVまたはPDFとして保存できる場合は、下のファイル選択から読み込んでください。明細画像の保存が制限されている場合はCSV・PDFをご利用ください。','muted'));
 }
 if(!resona)container.append(el('label','公式明細のサービス'),source,accountBox);
 container.append(el('p','公式アプリ・公式サイトから取得したCSV、PDF、または履歴を選択。ログインID・パスワード・暗証番号は入力しないでください。','muted'),
  button('CSV・PDF・テキストを選ぶ',async()=>{
   if(!root.nekoOCR?.statement){notice.textContent='端末版のファイル選択機能を利用できません。履歴を貼り付けてください。';return}
   notice.textContent='公式明細を端末内で読み取り中…';
   try{const r=await root.nekoOCR.statement();format=r.format;text.value=r.text;mapping.replaceChildren();preview.replaceChildren();notice.textContent=r.format==='pdf'?'PDF '+r.pages+'ページのOCR候補。原本で日付・金額・列を確認してください。':'明細を読み込みました。認識・列を確認してください。'}catch(e){notice.textContent=String(e.message||e)}
  }),text,notice,
  button('CSVの列を確認',()=>{
   try{
    if(!source.value)throw Error('サービスを選択してください。');
    const rows=csv(text.value);if(rows.length<2||rows[0].length<2)throw Error('CSVの表が見つかりません。公式明細の項目を確認してください。');
    const header=resona?resonaHeader(rows):0;if(rows.length<=header+1)throw Error('取引明細がありません。');
    const list=guess(rows[header]),selects={};mapping.replaceChildren(el('h3','CSVの列対応'),el('p','ヘッダーを原本で確認し、正しい列を指定してください。','muted'));
    for(const [k,label] of Object.entries({date:'日付',memo:'摘要／店舗',income:'入金列',expense:'出金列',amount:'単一金額列',direction:'取引種別',balance:'取引後残高'})){
     const sel=el('select');sel.append(option('-1','使用しない'));rows[header].forEach((h,i)=>sel.append(option(String(i),h||'列 '+(i+1))));sel.value=String(list[k]);selects[k]=sel;mapping.append(el('label',label),sel);
    }
    const signed=el('input');signed.type='checkbox';mapping.append(el('label','単一金額列が＋入金、−出金を意味すると原本で確認した'),signed,
     button('候補を確認・照合',()=>{const cols=Object.fromEntries(Object.entries(selects).map(([k,v])=>[k,Number(v.value)]));if(cols.date<0||cols.memo<0){notice.textContent='日付と摘要の列を指定してください。';return}const parsed=parse(rows.slice(header+1),cols,{signed:signed.checked,payment:!bank(),firstRow:header+2});draw(parsed);}));
    notice.textContent='CSVの'+(header+1)+'行目を見出しとして使用します。読み込み前の口座情報行は登録しません。';
   }catch(e){notice.textContent=String(e.message||e)}
  }),
  button('PDF・履歴の銀行明細を確認',()=>{
   if(!bank()||!account.value){notice.textContent='銀行サービスと登録先口座を選択してください。電子決済のPDF・履歴は、原本から日付・摘要・入出金をCSV形式に整理してください。';return}
   if(!text.value.trim()){notice.textContent='明細を読み込んでください。';return}
   const a=selectedAccount();if(a)bankOCRPanel(a,null,[a],{text:text.value,nativeRawText:text.value},'bankApp');
  }),mapping,preview);
 source.onchange=updateAccount;updateAccount();
 function draw(parsed){
  preview.replaceChildren(el('h3','明細候補 '+parsed.rows.length+'件'),el('p',parsed.errors.length?'未解析行：'+parsed.errors.join('、')+'（登録しません）':'解析済み。登録前に原本を確認してください。','muted'));
  if(bank()){
   const a=selectedAccount();
   if(!a){preview.append(el('p','登録先口座を選択してください。','expense'));return}
   const rows=parsed.rows.map(r=>({...r,...bankMemoDetails(r.memo,r.kind)}));
   for(const r of rows.slice(0,50))preview.append(el('p',r.raw,'muted'));
   if(rows.length)preview.append(button('銀行帳簿で確認・登録／照合',()=>bankOCRPanel(a,null,[a],{text:''},'bankApp',rows)));
   return;
  }
  for(const r of parsed.rows){
   const c=el('div',undefined,'card');
   c.append(el('strong',r.date+' ／ '+r.memo+' ／ '+yen(r.amount),flowClass(r.kind)));
   const entries=state.entries.filter(e=>e.date===r.date&&e.amount===r.amount&&e.kind===r.kind);
   const bankEntries=(state.bankEntries||[]).filter(e=>e.date===r.date&&e.amount===r.amount&&e.kind===r.kind);
   for(const e of [...entries,...bankEntries])c.append(el('p','同日同額候補：'+e.memo+' ／ '+(e.payment||e.category),'muted'));
   const exact=entries.filter(e=>e.payment===source.value);
   if(exact.length===1&&entries.length===1&&bankEntries.length===0&&parsed.rows.filter(x=>x.date===r.date&&x.kind===r.kind&&x.amount===r.amount).length===1){
    c.append(button('同一取引として照合（収支を増やさない）',()=>{
     const e=exact[0],service=source.value,history={type:'公式明細:'+service,line:r.raw};
     if(!confirm('同一の決済取引であることを原本で確認しましたか？'))return;
     if(commit({...state,entries:state.entries.map(x=>x.id===e.id?{...x,importHistory:[...(x.importHistory||[]).filter(h=>h.type!==history.type||h.line!==history.line),history]}:x)}))draw(parsed);
    }));
   }else if(entries.length||bankEntries.length){
    c.append(el('p','二重計上を防ぐため新規登録を停止。帳簿の購入明細照合で確認してください。','expense'));
   }else if(r.eligible&&r.kind==='expense'&&electronicNames.has(source.value)){
    const cat=el('select');for(const k of activeCats().expense)cat.append(option(k,k));cat.value='その他';
    c.append(el('label','勘定科目'),cat,button('残高払いの購入であると確認して登録',()=>{
     if(!confirm('この明細はチャージ・送金・返金ではなく、未登録の電子マネー残高払いですか？'))return;
     if(state.entries.some(e=>e.date===r.date&&e.amount===r.amount)||state.bankEntries?.some(e=>e.date===r.date&&e.amount===r.amount)){notice.textContent='同日同額の候補があります。先に照合してください。';return}
     const e={id:crypto.randomUUID(),date:r.date,kind:'expense',category:cat.value,memo:r.memo,amount:r.amount,payment:source.value,importHistory:[{type:'公式明細:'+source.value,line:r.raw}]};
     e.walletConfirmed=purchaseSignature(e);
     if(commit({...state,entries:[...state.entries,e]}))draw(parsed);
    }));
   }else c.append(el('p','入金・チャージ・返金・後払い・取引種別不明は自動登録しません。既存の銀行／電子決済照合で確認してください。','muted'));
   preview.append(c);
  }
 }
};
})(typeof window!=='undefined'?window:null);
