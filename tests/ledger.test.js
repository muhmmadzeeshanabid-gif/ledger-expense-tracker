import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh,initializeDefaultBills,applyPreset,mergePaidImport,parsePaidImportLink,validate,summary,timeline,syncRecurring,dueDate,reminders,migrate,localStamp,monthlyReportData,parseProfileLink,parseRecurringUpdateLink,applyRecurringUpdate,rechargeFee,recordRechargeFee,rechargeStamp,parseRechargeBatchLink,recordRechargeBatch} from '../lib/ledger.js';
import {makePDF} from '../lib/report.js';
const receipt=(id,amount,receivedAt,kind='receipt')=>({id,title:id,amount,receivedAt,createdAt:receivedAt,kind,note:''});
const bill=(id,amount,due,paidAt=null)=>({id,title:id,amount,due,paidAt,category:'Electricity',remind:3,note:''});
const sample=()=>({...fresh(),receipts:[receipt('Opening',10000,'2026-11-30T12:00:00','opening'),receipt('Funds A',30000,'2026-12-02T10:00:00'),receipt('Funds B',5000,'2026-12-10T09:00:00')],bills:[bill('Paid',8500,'2026-12-03','2026-12-04T12:00:00'),bill('Pending',4000,'2026-12-20'),bill('Paid next month',2000,'2026-12-28','2027-01-01T09:00:00')]});
test('carryover, chronological receipt before and after, pending not deducted',()=>{const d=sample(),s=summary(d,'2026-12');assert.equal(s.opening,10000);assert.equal(s.received,35000);assert.equal(s.paid,8500);assert.equal(s.closing,36500);assert.equal(s.pending,6000);assert.equal(s.outstanding,6000);assert.equal(s.availableAfterBills,30500);assert.equal(s.rows.find(r=>r.id==='Funds B').before,31500);assert.equal(s.rows.find(r=>r.id==='Funds B').after,36500);assert.equal(summary(d,'2027-01').opening,36500);assert.equal(summary(d,'2027-01').closing,34500);});
test('initial funds are not counted as received',()=>{let d=fresh();d.receipts=[receipt('Initial',5000,'2026-12-01T12:00:00','opening')];assert.equal(summary(d,'2026-12').received,0);assert.equal(summary(d,'2026-12').closing,5000);});
test('recurring month-end adjustment, reminder and no duplicate resurrection',()=>{let d=fresh();d.rules=[{id:'r1',title:'Rent',amount:3000,start:'2026-01-31',category:'Rent',remind:3,active:true,generated:[]}];d=syncRecurring(d,'2026-02','2026-02-25');assert.equal(dueDate('2026-01-31','2026-02'),'2026-02-28');assert.equal(d.bills.length,2);assert.equal(reminders(d,'2026-02-25').length,2);const one=syncRecurring(d,'2026-02','2026-02-25');assert.equal(one,d);d={...d,bills:d.bills.filter(b=>b.due!=='2026-02-28')};assert.equal(syncRecurring(d,'2026-02','2026-02-25').bills.length,1);});
test('legacy import explicit and unknown times labelled',()=>{const d=migrate({name:'Manager',reportRecipient:'Client',entries:[{id:'a',type:'income',title:'Funds',amount:900,date:'2026-12-01',category:'Other'},{id:'b',type:'bill',title:'Bill',amount:200,date:'2026-12-05',category:'Gas',status:'paid'}]});assert.equal(summary(d,'2026-12').closing,700);assert.ok(d.receipts[0].legacy);assert.ok(d.bills[0].legacy);assert.equal(d.profile.recipient,'Client');});
test('Pakistan time, invalid records and duplicate protection',()=>{assert.equal(localStamp(new Date('2026-12-13T10:20:30Z')),'2026-12-13T15:20:30');let d=sample();d.bills.push(d.bills[0]);assert.throws(()=>validate(d));assert.throws(()=>validate({...fresh(),receipts:[receipt('Bad',-1,'2026-12-01T10:00:00')]}));});
test('PDF vector document and Unicode fallback',async()=>{let d=sample();const b=makePDF(d,'2026-12');assert.equal(b.type,'application/pdf');const text=await b.text();assert.ok(text.startsWith('%PDF-1.4'));assert.ok(text.includes('Closing balance'));assert.ok(text.includes('PKR 36,500'));assert.ok(!text.includes('Before: 31,500'));d.profile.recipient='\u0633\u0644\u0627\u0645';assert.equal(makePDF(d,'2026-12'),null);});



test('seven templates, two fixed and five unknown, no fabricated due dates',()=>{let d=initializeDefaultBills(fresh(),'2026-12');d=syncRecurring(validate(d),'2026-12','2026-12-13');assert.equal(d.bills.length,7);assert.equal(d.rules.length,7);assert.equal(summary(d,'2026-12').pending,5500);assert.equal(summary(d,'2026-12').unknownPending,5);assert.equal(reminders(d,'2026-12-13').length,0);assert.ok(d.bills.every(b=>b.dueDateProvisional&&!b.paidAt));assert.equal(syncRecurring(d,'2027-01','2027-01-01').bills.length,14);});
test('variable bill payment reduces funds on actual date only; future amounts remain blank',()=>{let d=syncRecurring(initializeDefaultBills(fresh(),'2026-12'),'2026-12','2026-12-13');d.receipts=[receipt('Funds',10000,'2026-12-01T12:00:00')];d.bills=d.bills.map(b=>b.ruleId==='farm-1'?{...b,amount:2100,paidAt:'2026-12-10T00:00:00',dateOnly:true}:b);d=validate(d);assert.equal(summary(d,'2026-12').closing,7900);d=syncRecurring(d,'2027-01','2027-01-01');assert.equal(d.bills.find(b=>b.ruleId==='farm-1'&&b.due.startsWith('2027-01')).amount,null);assert.ok(timeline(d).some(r=>r.dateOnly));});
test('private metadata merges without overwriting recorded payments',()=>{let d=syncRecurring(initializeDefaultBills(fresh(),'2026-12'),'2026-12','2026-12-13');d.bills[0]={...d.bills[0],paidAt:'2026-12-12T00:00:00'};let raw={kind:'ledger-private-bill-setup',profile:{recipient:'Example client'},bills:d.rules.map(r=>({id:r.id,title:r.title,receiver:'Example payee',owner:'Example owner',property:'Example plot'}))};let n=applyPreset(d,raw,'2026-12');assert.equal(n.bills[0].receiver,'');assert.equal(n.bills[1].receiver,'Example payee');assert.equal(n.bills.length,7);assert.equal(n.profile.recipient,'Example client');assert.equal(n.bills[0].amount,2500);assert.equal(n.privatePresetApplied,true);});
test('PDF shows unknown amounts and no fictitious due dates',async()=>{let d=syncRecurring(initializeDefaultBills(fresh(),'2026-12'),'2026-12','2026-12-13');const pdf=await makePDF(d,'2026-12').text();assert.ok(pdf.includes('Not set'));assert.ok(pdf.includes('Pending'));assert.ok(pdf.includes('5 unpaid bill'));});

test('paid import preserves existing records and recurring variable amounts',()=>{const raw={kind:'ledger-paid-import-v1',payments:[{id:'sample-utility',title:'Utility bill',owner:'Example owner',receiver:'Example utility',category:'Electricity',amount:120,paidOn:'2026-12-04',recurring:true},{id:'sample-transfer',title:'Transfer',receiver:'Example payee',amount:500,paidOn:'2026-12-13',recurring:false}]};const d=sample();const a=mergePaidImport(d,parsePaidImportLink('#ledger-import='+encodeURIComponent(JSON.stringify(raw))),'2026-12-13');assert.equal(a.added,2);assert.equal(a.newRules,1);assert.equal(a.data.receipts.length,d.receipts.length);assert.equal(summary(a.data,'2026-12').paid,9120);assert.equal(mergePaidImport(a.data,raw,'2026-12-13').added,0);const next=syncRecurring(a.data,'2027-01','2027-01-01');assert.equal(next.bills.find(b=>b.ruleId==='sample-utility'&&b.due.startsWith('2027-01')).amount,null);assert.throws(()=>parsePaidImportLink('#ledger-import=%bad'));});

test('monthly report separates received money, paid bills and outstanding without duplicates',async()=>{const d=sample();d.bills.push(bill('Prior month bill',250,'2026-11-30','2026-12-05T10:00:00'));d.bills.push(bill('Old outstanding',300,'2026-11-30'));d.bills.push(bill('Internet — paid',100,'2026-12-05','2026-12-06T10:00:00'));const m=monthlyReportData(d,'2026-12');assert.equal(m.receipts.length,2);assert.equal(m.paid.length,3);assert.equal(m.pending.length,3);assert.ok(!m.pending.some(b=>m.paid.some(p=>p.id===b.id)));const full=await makePDF(d,'2026-12').text();assert.ok(full.includes('Prior month bill'));assert.ok(full.includes('Internet - paid'));assert.ok(full.includes('Old outstanding'));const cash=await makePDF(d,'2026-12','money').text();assert.ok(cash.includes('Monthly money receipt'));assert.ok(cash.includes('Funds A'));assert.ok(!cash.includes('Prior month bill'));assert.ok(!cash.includes('Outstanding bills'));});

test('private profile link validates without changing financial records',()=>{const raw={kind:'billfolio-profile-v1',recipient:'Example client',location:'Example address',manager:'Example manager'};const profile=parseProfileLink('#billfolio-profile='+encodeURIComponent(JSON.stringify(raw)));const d=sample(),next=validate({...d,profile});assert.equal(next.profile.recipient,'Example client');assert.equal(summary(next,'2026-12').closing,summary(d,'2026-12').closing);assert.throws(()=>parseProfileLink('#billfolio-profile=%bad'));assert.throws(()=>parseProfileLink('#billfolio-profile='+encodeURIComponent(JSON.stringify({...raw,manager:''}))));});
test('formal statement contains category subtotals, client metadata and distinct receipt',async()=>{const d=sample();d.profile={recipient:'Example Client',location:'Example Address',manager:'Example Manager'};const full=await makePDF(d,'2026-12').text();assert.ok(full.includes('Monthly account statement'));assert.ok(full.includes('Example Client'));assert.ok(full.includes('Example Address'));assert.ok(full.includes('Example Manager'));assert.ok(full.includes('Payment totals by category'));assert.ok(full.includes('Closing balance'));const receipt=await makePDF(d,'2026-12','money').text();assert.ok(receipt.includes('Monthly money receipt'));assert.ok(!receipt.includes('Payment totals by category'));});

test('private fixed recurring update reuses placeholders, keeps cash and sets next monthly reminder',()=>{
 const d=syncRecurring(initializeDefaultBills(fresh(),'2026-12'),'2026-12','2026-12-14');
 d.receipts=[receipt('Money',25000,'2026-12-01T10:00:00')];
 const raw={kind:'billfolio-recurring-v1',bills:[
 {id:'farm-1',title:'Maintenance X',owner:'Owner X',property:'C123',location:'Example city',receiver:'Example maintenance',category:'Maintenance',amount:4000,due:'2026-12-20',remind:5,note:'Invoice November',recurringNote:'Fixed service charges'},
 {id:'farm-2',title:'Maintenance Y',owner:'Owner Y',property:'C456',location:'Example city',receiver:'Example maintenance',category:'Maintenance',amount:6000,due:'2026-12-20',remind:5,note:'Invoice November',recurringNote:'Fixed service charges'}]};
 const a=applyRecurringUpdate(d,parseRecurringUpdateLink('#billfolio-recurring='+encodeURIComponent(JSON.stringify(raw))),'2026-12-14');
 assert.equal(a.data.bills.length,7);assert.equal(a.data.rules.length,7);assert.equal(summary(a.data,'2026-12').closing,25000);
 assert.equal(summary(a.data,'2026-12').pending,15500);assert.equal(reminders(a.data,'2026-12-14').length,0);assert.equal(reminders(a.data,'2026-12-15').length,2);
 assert.ok(a.data.bills.filter(b=>b.ruleId==='farm-1'||b.ruleId==='farm-2').every(b=>!b.paidAt&&b.due==='2026-12-20'&&b.remind===5));
 const again=applyRecurringUpdate(a.data,raw,'2026-12-14');assert.equal(again.data.bills.length,7);
 const n=syncRecurring(a.data,'2027-01','2027-01-01');const jan=n.bills.find(b=>b.ruleId==='farm-1'&&b.due==='2027-01-20');assert.equal(jan.amount,4000);assert.equal(jan.note,'Fixed service charges');assert.equal(reminders(n,'2027-01-15').filter(b=>b.due==='2027-01-20').length,2);
 const paid={...a.data,bills:a.data.bills.map(b=>b.ruleId==='farm-1'?{...b,paidAt:'2026-12-16T12:00:00'}:b)};
 assert.throws(()=>applyRecurringUpdate(paid,raw,'2026-12-16'));
});
test('recurring import preserves paid history and manually overridden future bills',()=>{
 let d=syncRecurring(initializeDefaultBills(fresh(),'2026-12'),'2027-01','2026-12-14');
 d.bills=d.bills.map(b=>b.ruleId==='farm-1'&&b.due.startsWith('2027-01')?{...b,amount:777}:b);
 const raw={kind:'billfolio-recurring-v1',bills:[{id:'farm-1',title:'Maintenance X',owner:'Owner X',property:'C123',receiver:'Maintenance office',amount:4000,due:'2026-12-20',remind:5,note:'Invoice',recurringNote:'Fixed'}]};
 const a=applyRecurringUpdate(d,raw,'2026-12-14').data;assert.equal(a.bills.find(b=>b.ruleId==='farm-1'&&b.due.startsWith('2027-01')).amount,777);
 assert.throws(()=>applyRecurringUpdate(a,{...raw,bills:[{...raw.bills[0],owner:'Different Owner'}]},'2026-12-14'));
});

test('NayaPay 1% recharge fee deducts only fee, preserves cash and rules',()=>{
 const d=sample(),old=summary(d,'2026-12');
 assert.equal(rechargeFee(1000),10);assert.equal(rechargeFee(2500),25);assert.equal(rechargeFee(1234.56),12.35);assert.equal(rechargeFee(0),null);
 const a=recordRechargeFee(d,{recordId:'fee-1',principal:10000,paidAt:'2026-12-13T12:00:00'},'2026-12-14T13:00:00');
 const b=recordRechargeFee(a,{recordId:'fee-2',principal:5000,paidAt:'2026-12-14T11:00:00'},'2026-12-14T13:00:00');
 const s=summary(b,'2026-12');assert.equal(s.rechargeFees,150);assert.equal(s.paid,old.paid+150);assert.equal(s.closing,old.closing-150);assert.equal(s.received,old.received);assert.equal(s.pending,old.pending);assert.equal(b.rules.length,d.rules.length);
 assert.equal(validate(b).bills.find(x=>x.id==='fee-1').rechargeAmount,10000);
 assert.equal(summary(b,'2027-01').opening,s.closing);assert.equal(summary(b,'2027-01').rechargeFees,0);
 assert.throws(()=>recordRechargeFee(a,{recordId:'fee-duplicate',principal:10000,paidAt:'2026-12-13T12:00:00'},'2026-12-14T13:00:00'));
 assert.throws(()=>recordRechargeFee(a,{recordId:'fee-1',principal:10000,paidAt:'2026-12-13T12:00:00'},'2026-12-14T13:00:00'));
 assert.throws(()=>recordRechargeFee(a,{recordId:'future',principal:1000,paidAt:'2026-12-15T12:00:00'},'2026-12-14T13:00:00'));
 const edited=recordRechargeFee(b,{recordId:'fee-1',editing:true,principal:12000,paidAt:'2026-12-13T12:00:00'},'2026-12-14T13:00:00');
 assert.equal(edited.bills.length,b.bills.length);assert.equal(summary(edited,'2026-12').rechargeFees,170);
 const removed={...edited,bills:edited.bills.filter(x=>x.id!=='fee-1')};assert.equal(summary(removed,'2026-12').rechargeFees,50);
 assert.throws(()=>validate({...edited,bills:edited.bills.map(x=>x.id==='fee-1'?{...x,amount:999}:x)}));
});
test('monthly statement itemizes NayaPay fee and excludes it from money receipt',async()=>{
 const d=recordRechargeFee(sample(),{recordId:'fee-pdf',principal:10000,paidAt:'2026-12-13T12:00:00'},'2026-12-14T13:00:00');
 const full=await makePDF(d,'2026-12').text();
 for(const phrase of ['Less: recharge fees','NayaPay recharge fee','Recharge: PKR 10,000','Recharge fees','PKR 36,400'])assert.ok(full.includes(phrase),'PDF missing '+phrase);
 const cash=await makePDF(d,'2026-12','money').text();assert.ok(!cash.includes('NayaPay recharge fee'));assert.ok(!cash.includes('Less: recharge fees'));
});

test('batch records both recharge fees once and marks unknown time honestly',()=>{
 const raw={kind:'billfolio-recharge-v1',recharges:[{id:'example-recharge-a',principal:10000},{id:'example-recharge-b',principal:25000}]};
 const rows=parseRechargeBatchLink('#billfolio-recharge='+encodeURIComponent(JSON.stringify(raw))).map(r=>({...r,paidOn:'2026-12-14',paidTime:''}));
 const d=sample(),now='2026-12-14T13:00:00',r=recordRechargeBatch(d,rows,now);
 assert.equal(r.added,2);assert.equal(r.fees,350);assert.equal(summary(r.data,'2026-12').closing,summary(d,'2026-12').closing-350);
 assert.equal(r.data.bills.find(b=>b.id===rows[0].recordId).dateOnly,true);
 assert.equal(recordRechargeBatch(r.data,rows,now).added,0);
 assert.throws(()=>recordRechargeBatch(d,[...rows,{...rows[0],recordId:'duplicate-other'}],now));
 assert.throws(()=>recordRechargeBatch(d,rows.map(x=>({...x,paidOn:'2026-12-15'})),now));
 assert.throws(()=>recordRechargeBatch(r.data,rows.map(x=>({...x,paidOn:'2026-12-13'})),now));
 assert.equal(rechargeStamp('2026-12-14','10:37').paidAt,'2026-12-14T10:37:00');
});
