/* Read-only limits of the existing ledger format. No storage/network writes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LedgerCapacity=api})(globalThis,()=>{
'use strict';
// These mirror existing validators. The regression test checks each source
// limit so the diagnostic cannot drift independently from the validators.
const BACKUP_BYTES=12*1024*1024, RECEIPT_LIMIT=20000, EXPORT_REFERENCE_LIMIT=2000, BANK_RECEIPT_LIMIT=12000;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function rows(v){if(v===undefined)return 0;if(!Array.isArray(v))throw Error('invalid collection');return v.length}
function keys(v){if(v===undefined)return 0;if(!object(v))throw Error('invalid index');return Object.keys(v).length}
function history(v,count){if(v===undefined)return 0;if(!object(v)||v.receipts===undefined)throw Error('invalid history');return count(v.receipts)}
function bankReceipts(v){if(v===undefined)return 0;if(!object(v)||!Array.isArray(v.accounts))throw Error('invalid bank history');return v.accounts.reduce((n,a)=>{if(!object(a)||!Array.isArray(a.receipts))throw Error('invalid bank history');return n+a.receipts.length},0)}
function bankBalances(v){if(v===undefined)return 0;if(!Array.isArray(v))throw Error('invalid accounts');return v.reduce((n,a)=>{if(!object(a))throw Error('invalid account');return Math.max(n,rows(a.officialBalances))},0)}
function metric(key,label,used,limit,unit='件'){
 const level=used>=limit?'limit':used*100>=limit*95?'critical':used*100>=limit*80?'warning':'normal';
 return {key,label,used,limit,unit,level};
}
function inspect(raw){
 if(raw===null||raw===undefined)return {status:'unsaved',metrics:[]};
 if(typeof raw!=='string'||!raw.length)throw Error('invalid snapshot');
 const s=JSON.parse(raw);if(!object(s)||s.version!==1||!Array.isArray(s.entries))throw Error('invalid snapshot');
 const metrics=[
  metric('backup','全データJSON',new TextEncoder().encode(raw).byteLength,BACKUP_BYTES,'bytes'),
  metric('autoDelta','自動差分の照合履歴',history(s.autoDeltaHistory,keys),RECEIPT_LIMIT),
  metric('itemEvidence','商品別金額の補完履歴',history(s.itemEvidenceHistory,rows),RECEIPT_LIMIT),
  metric('notifications','通知・メール履歴',rows(s.notificationRecords),RECEIPT_LIMIT),
  metric('purchases','購入履歴',rows(s.purchaseRecords),RECEIPT_LIMIT),
  metric('paypay','PayPay取引履歴',rows(s.paypayTransactions),RECEIPT_LIMIT),
  metric('exports','公式明細の参照履歴',rows(s.officialExportReferences),EXPORT_REFERENCE_LIMIT),
  metric('bankReceipts','銀行の照合履歴',bankReceipts(s.officialBankSync),BANK_RECEIPT_LIMIT),
  metric('bankBalances','銀行残高履歴（最多の口座）',bankBalances(s.bankAccounts),RECEIPT_LIMIT)
 ];
 const levels=['normal','warning','critical','limit'];
 return {status:levels[Math.max(...metrics.map(m=>levels.indexOf(m.level)))],metrics};
}
return Object.freeze({inspect});
});
