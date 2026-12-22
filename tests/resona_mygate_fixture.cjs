// Synthetic fixture: actual column layout, invented account and transactions.
const fields=['レコード区分','年','月','日','時','分','連絡先名','金融機関名','支店名','口座番号区分','口座種別','口座番号','再送表示','取引名','取扱日付　年','取扱日付　月','取扱日付　日','金額','取引後残高','摘要','コメント'];
const prefix=['明細','2026','12','30','10','30','テスト口座','りそな銀行','テスト支店','口座','普通','0000001',''];
const line=(dir,day,amount,balance,memo)=>[...prefix,dir,'2026','12',day,amount,balance,memo,''];
const footer=['合計',...prefix.slice(1),'残高','','','','','10500','',''];
const rows=[fields,line('入金','01','1000','11000','テスト入金'),line('支払','02','500','10500','テスト出金'),footer];
const encode=r=>r.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
module.exports={rows,encode,text:encode(rows)};
