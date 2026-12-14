import {clean,validAmount,validDate,validStamp,localStamp,round,id,validate,CATEGORIES,syncRecurring} from './ledger.js';
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const AMOUNT=String.raw`(?:PKR|Rs\.?|₨)\s*([0-9][0-9,]*(?:\.\d{1,2})?)`;
const amountNumber=s=>{if(s==null||String(s).trim()==='')return null;const n=Number(String(s).replace(/,/g,''));return Number.isFinite(n)?round(n):null;};
const sameName=(a,b)=>{const x=normalizeName(a),y=normalizeName(b);return !!x&&!!y&&x===y;};
export const normalizeName=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w&&!['mr','mrs','ms','muhammad','mohammad','muhammed','muhmmad','mohd','muhd','syed'].includes(w)).join(' ');
function labelValue(text,labels,{name=false}={}){
  const lines=text.split('\n').map(x=>x.trim()).filter(Boolean);
  const start=new RegExp('^(?:'+labels+')\\s*[:\\-]?\\s*','i');
  const stop=/^(?:destination|source|transaction|reference|amount|total|service fee|channel|bank|account|payment|date|time|status|additional information|sent with|from|to)\b/i;
  for(let i=0;i<lines.length;i++){
    const m=lines[i].match(start);if(!m)continue;
    let result=lines[i].slice(m[0].length).trim();
    if(!result&&lines[i+1]&&!stop.test(lines[i+1]))result=lines[++i];
    if(name&&result&&lines[i+1]&&!stop.test(lines[i+1])&&/^[\p{L} .'-]{2,45}$/u.test(lines[i+1])&&!/\b(?:Rs|PKR|successful|paid|completed)\b/i.test(lines[i+1]))result+=' '+lines[i+1];
    if(result)return clean(result,100);
  }
  return '';
}
function labelledAmount(text,labels){const lines=text.split('\n').map(x=>x.trim()).filter(Boolean);const label=new RegExp('^(?:'+labels+')\\s*[:\\-]?\\s*(.*)$','i');for(let i=0;i<lines.length;i++){const m=lines[i].match(label);if(!m)continue;const value=m[1]||lines[i+1]||'';const currency=value.match(new RegExp(AMOUNT,'i'));const bare=value.match(/^([0-9][0-9,]*(?:\.\d{1,2})?)\s*$/);const n=amountNumber((currency||bare)?.[1]);if(n!==null)return n;}return null;}
function extractDateTime(text){
  let date='',time='',dateAmbiguous=false;
  const named=/\b(\d{1,2})[\s\/-]+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[\s,\/-]+(20\d{2})\b/i.exec(text);
  const iso=/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(text);
  const numeric=/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/.exec(text);
  const fmt=(y,m,d)=>`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  let match=named||iso||numeric;
  if(named)date=fmt(named[3],MONTHS.indexOf(named[2].slice(0,3).toLowerCase())+1,named[1]);
  else if(iso)date=fmt(iso[1],iso[2],iso[3]);
  else if(numeric){date=fmt(numeric[3],numeric[2],numeric[1]);dateAmbiguous=+numeric[1]<=12&&+numeric[2]<=12;}
  if(!validDate(date))date='';
  const nearby=match?text.slice(match.index,match.index+match[0].length+45):text;
  const t=nearby.match(/\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s*(A\.?M\.?|P\.?M\.?)?\b/i);
  if(t){let hour=+t[1];const mer=t[4]?.toLowerCase();if(mer&&hour>=1&&hour<=12)hour=hour%12+(mer.startsWith('p')?12:0);else if(mer)hour=99;if(hour<24)time=`${String(hour).padStart(2,'0')}:${t[2]}`;}
  return {paidOn:date,paidTime:time,dateAmbiguous};
}
export function parseReceiptText(input){
  const text=String(input||'').normalize('NFKC').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
  const total=labelledAmount(text,'total amount(?: paid| sent)?|total paid|amount debited|total debit');
  const sent=labelledAmount(text,'amount sent|amount paid|paid amount|payment amount|transfer amount|transaction amount|amount');
  const fee=labelledAmount(text,String.raw`service fee(?:\s*\([^)]*\))?|transaction fee|fee(?:\s*\([^)]*\))?|charges`);
  // Prefer explicitly labelled total debit; never take the largest arbitrary number.
  const values=[...text.matchAll(new RegExp(AMOUNT,'gi'))].map(m=>amountNumber(m[1])).filter(x=>x!==null&&x>0);
  let amount=total??(sent!==null?(fee!==null?round(sent+fee):sent):null);
  if(amount===null&&new Set(values).size===1)amount=values[0];
  if(!validAmount(amount))amount=null;
  const receiver=labelValue(text,String.raw`destination\s+acc(?:ount)?\.?\s*title|beneficiary(?:\s+name)?|recipient(?:\s+name)?|receiver(?:\s+name)?|paid\s+to|sent\s+to|payee(?:\s+name)?`,{name:true});
  const owner=labelValue(text,String.raw`owner(?:\s+name)?|consumer\s+name|customer\s+name|account\s+holder`,{name:true});
  const sender=labelValue(text,String.raw`source\s+acc(?:ount)?\.?\s*title|sender(?:\s+name)?|sent\s+from`,{name:true});
  const bank=labelValue(text,String.raw`destination\s+bank|beneficiary\s+bank|recipient\s+bank`);
  const channel=labelValue(text,String.raw`channel|payment\s+channel`);
  const reference=labelValue(text,String.raw`transaction\s*(?:id|reference)|reference\s*(?:no\.?|id)|rrn|trace\s*(?:id|no\.?)`).replace(/\s+/g,'').slice(0,80);
  const {paidOn,paidTime,dateAmbiguous}=extractDateTime(text);
  const providerRules=[[/\b(?:transworld|ptcl|stormfiber|nayatel|wifi|wi-fi|internet|broadband)\b/i,'Internet'],[/\b(?:iesco|lesco|fesco|mepco|pesco|hesco|k-electric|electricity)\b/i,'Electricity'],[/\b(?:sngpl|ssgc|gas bill)\b/i,'Gas'],[/\b(?:security guard|security bill)\b/i,'Security'],[/\b(?:maintenance|farm maintenance)\b/i,'Maintenance'],[/\b(?:water bill|wasa)\b/i,'Water']];
  const category=providerRules.find(([re])=>re.test(text))?.[1]||'';
  const description=labelValue(text,String.raw`bill(?:\s+name|\s+type)|biller(?:\s+name)?|payment\s+purpose|service\s+provider|payment\s+description`);
  const warnings=[];if(amount===null)warnings.push('Amount could not be identified.');if(!paidOn)warnings.push('Payment date could not be identified.');if(dateAmbiguous)warnings.push('Numeric date interpreted as DD/MM/YYYY; verify it.');if(!receiver)warnings.push('Receiver not identified.');if(!owner)warnings.push('Owner not shown on this receipt.');if(!category)warnings.push('Bill purpose not shown; select the correct bill.');
  if(total!==null&&sent!==null&&fee!==null&&Math.abs(total-round(sent+fee))>0.01)warnings.push('Amount and service fee do not reconcile; check total debit.');
  const status=/\b(?:failed|declined|unsuccessful|pending|reversed|cancelled|canceled)\b/i.test(text)?'review':'unknown';if(status==='review')warnings.push('Receipt may show a pending, failed or reversed payment. Check before recording.');
  return {amount,paidOn,paidTime,receiver,owner,sender,bank,channel,reference,fee,category,description,warnings,status};
}
export function suggestedBill(data,scan){
  const month=scan.paidOn?.slice(0,7);if(!month)return null;
  const source=String(scan.raw||'').toLowerCase();
  const items=data.bills.filter(b=>!b.paidAt&&b.due.slice(0,7)===month).map(b=>{
    const rule=data.rules.find(r=>r.id===b.ruleId);const receiver=sameName(scan.receiver,b.receiver)||sameName(scan.receiver,rule?.receiver);const owner=sameName(scan.owner,b.owner)||sameName(scan.owner,rule?.owner);
    const title=normalizeName(b.title);const words=title.split(' ').filter(w=>w.length>3&&!['bill','payment','monthly','maintenance','security','internet'].includes(w));
    const provider=words.some(w=>source.includes(w));const cat=scan.category&&scan.category===b.category;
    const knownAmount=scan.amount!=null&&b.amount!=null&&Math.abs(scan.amount-b.amount)<.01;
    return {b,score:(receiver?8:0)+(owner?5:0)+(provider?4:0)+(cat?2:0)+(knownAmount?1:0),strong:receiver||owner||provider};
  }).sort((a,b)=>b.score-a.score);
  // A matching amount by itself must not choose a bill automatically.
  if(!items[0]?.strong||items[0].score<5||items[0].score===(items[1]?.score??-1))return null;
  return items[0].b;
}
export function applyScannedPayment(data,form,now=localStamp()){
  const d=validate(data),amount=amountNumber(form.amount),paidOn=String(form.paidOn||''),paidTime=String(form.paidTime||'');
  const paidAt=paidOn+'T'+(paidTime||'00:00')+':00';
  if(!validAmount(amount))throw Error('Enter a valid positive paid amount.');
  if(!validDate(paidOn)||!validStamp(paidAt)||paidAt>now)throw Error('Enter an actual payment date and time, not in the future.');
  if(form.confirmed!==true)throw Error('Confirm that the screenshot shows a completed payment.');
  const month=paidOn.slice(0,7), synced=syncRecurring(d,month,now.slice(0,10));
  const bills=[...synced.bills], rules=[...synced.rules];let old=null;
  if(form.billId){old=bills.find(b=>b.id===form.billId);if(!old)throw Error('The selected bill no longer exists.');if(old.paidAt)throw Error('This bill has already been paid. No duplicate added.');}
  const title=clean(old?.title||form.title,120),receiver=clean(form.receiver||old?.receiver,100),owner=clean(form.owner||old?.owner,100),category=old?.category||clean(form.category,80);
  if(!title||!category)throw Error('Select a bill or enter a description and category.');
  const ref=clean(form.reference,80).replace(/\s+/g,'');const uniqueRef=ref.length>=10&&!/[.…]/.test(ref);
  if(bills.some(b=>b.paidAt&&(uniqueRef&&(b.note||'').includes('Ref: '+ref)||b.paidAt.slice(0,10)===paidOn&&Math.abs(b.amount-amount)<.01&&(sameName(receiver,b.receiver)||normalizeName(title)===normalizeName(b.title)))))throw Error('A matching payment is already recorded. Check Paid bills before adding another.');
  const metadata=[form.bank?'Bank: '+clean(form.bank,50):'',form.channel?'Channel: '+clean(form.channel,30):'',form.sender?'From: '+clean(form.sender,50):'',form.fee!==null&&form.fee!==undefined&&form.fee!==''?'Fee: PKR '+String(form.fee):'',ref?'Ref: '+ref:''].filter(Boolean);
  // Put reference first so it remains available for duplicate checks after note truncation.
  const note=clean([ref?'Ref: '+ref:'',clean(old?.note,200),clean(form.note,200),...metadata.filter(x=>!x.startsWith('Ref: '))].filter(Boolean).join(' | '),200);
  const record={...(old||{id:id(),due:paidOn,dueDateProvisional:true,ruleId:null,remind:3}),title,category,receiver,owner,amount,paidAt,dateOnly:!paidTime,legacy:false,note};
  const nextBills=old?bills.map(b=>b.id===old.id?record:b):[...bills,record];
  // Optional user-approved association for recognizing this payee next month. Never change recurring price.
  const nextRules=old?.ruleId&&form.rememberReceiver&&receiver?rules.map(r=>r.id===old.ruleId?{...r,receiver:r.receiver||receiver,owner:r.owner||owner}:r):rules;
  return {data:validate({...synced,bills:nextBills,rules:nextRules}),bill:record};
}
// Private prefill links are browser-only and require explicit payment confirmation.
export function parseReceiptDraftLink(hash){
  const prefix='#billfolio-receipt=';if(typeof hash!=='string'||!hash.startsWith(prefix))return null;
  if(hash.length>10000)throw Error('Receipt link is too large.');let raw;
  try{raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}catch{throw Error('Invalid receipt link.');}
  if(raw?.kind!=='billfolio-receipt-v1')throw Error('Invalid receipt link.');
  const amount=amountNumber(raw.amount);if(!validAmount(amount)||!validDate(raw.paidOn))throw Error('Invalid payment amount or date.');
  const time=clean(raw.paidTime,5);if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Invalid receipt time.');
  return {amount,paidOn:raw.paidOn,paidTime:time,title:clean(raw.title,120),category:clean(raw.category,80),receiver:clean(raw.receiver,100),owner:clean(raw.owner,100),sender:clean(raw.sender,50),bank:clean(raw.bank,50),channel:clean(raw.channel,30),reference:clean(raw.reference,80),note:clean(raw.note,200),fee:raw.fee!=null&&Number.isFinite(Number(raw.fee))&&Number(raw.fee)>=0?Number(raw.fee):'',billRuleId:clean(raw.billRuleId,150),rememberReceiver:true,confirmed:false};
}
