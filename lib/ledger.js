export const KEY = 'ledger-bill-manager-v6';
export const LEGACY_KEYS = ['ledger-personal-v1'];
export const TZ = 'Asia/Karachi';
export const CATEGORIES = ['Electricity','Gas','Water','Internet','Mobile','Rent','Maintenance','Security','Installment','Recharge fees','Other'];
export const LEADS = [0,1,3,5,7,14,30];
export const money = n => n==null?'Amount pending':'PKR ' + new Intl.NumberFormat('en-PK',{maximumFractionDigits:2}).format(round(n));
export const round = n => Math.round((Number(n)+Number.EPSILON)*100)/100;
export const id = () => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function localStamp(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}
export const today = () => localStamp().slice(0,10);
export const currentMonth = () => today().slice(0,7);
export const nowInput = () => localStamp().slice(0,16);
export const monthName = m => new Date(m+'-01T12:00:00+05:00').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:TZ});
export const dateLabel = d => new Date(d.slice(0,10)+'T12:00:00+05:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:TZ});
export function stampLabel(s, seconds=false) {
  if (!s) return 'Not recorded';
  const d = new Date(s+'+05:00');
  if (Number.isNaN(+d)) return 'Invalid date';
  return new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',...(seconds?{second:'2-digit'}:{}),hour12:true,timeZone:TZ}).format(d);
}
export function validDate(s){return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s+'T12:00:00Z')) && new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;}
export function validStamp(s){return typeof s==='string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s) && validDate(s.slice(0,10));}
export const stamp = s => s.length===16 ? s+':00':s;
export function nextMonth(m,delta=1){const d=new Date(m+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);}
export function dueDate(start, m){const [y,mo]=m.split('-').map(Number);const max=new Date(Date.UTC(y,mo,0)).getUTCDate();return m+'-'+String(Math.min(Number(start.slice(8,10)),max)).padStart(2,'0');}
export const daysUntil = (d, now=today()) => Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(now+'T00:00:00Z'))/86400000);
export const clean = (s,n=200) => typeof s==='string'?s.trim().slice(0,n):'';
export const validAmount = n => typeof n==='number' && Number.isFinite(n) && n>0 && n<=999999999999;
export const fresh = () => ({version:6,defaultBillsInitialized:false,privatePresetApplied:false,profile:{recipient:'',location:'',manager:''},receipts:[],bills:[],rules:[]});
// Generic templates contain no private owner, payee or property information.
const FIXED_BILLS = [
  {id:'fixed-security',title:'Security Guard Bill',amount:2500,category:'Security'},
  {id:'fixed-wifi',title:'Transworld WiFi Bill',amount:3000,category:'Internet'},
  {id:'farm-1',title:'Farm Maintenance 1',amount:null,category:'Maintenance'},
  {id:'farm-2',title:'Farm Maintenance 2',amount:null,category:'Maintenance'},
  {id:'club',title:'Islamabad Club Bill',amount:null,category:'Other'},
  {id:'ptcl',title:'PTCL Bill',amount:null,category:'Internet'},
  {id:'sngpl',title:'SNGPL Bill',amount:null,category:'Gas'}
];
const meta = x => ({receiver:clean(x.receiver,100),owner:clean(x.owner,100),property:clean(x.property,100),location:clean(x.location,100)});
export const billDetails = x => [x.owner&&'Owner: '+x.owner,x.property&&'Property: '+x.property,x.location&&'Location: '+x.location,x.rechargeAmount!=null&&'NayaPay recharge: '+money(x.rechargeAmount),x.rechargeAmount!=null&&'Fee rate: 1%'].filter(Boolean);
const normalTitle = s => clean(s,120).toLowerCase().replace(/[^a-z0-9]/g,'');
// Seed once, not every time the dashboard opens. Deleted or edited defaults stay deleted or edited.
export function initializeDefaultBills(data, month=currentMonth()){
  if(data.defaultBillsInitialized)return data;
  const start=month+'-01';
  const rules=[...data.rules];
  for(const b of FIXED_BILLS){
    if(rules.some(r=>r.id===b.id||normalTitle(r.title)===normalTitle(b.title)))continue;
    const existing=data.bills.filter(r=>normalTitle(r.title)===normalTitle(b.title));
    rules.push({...b,...meta(b),start,monthEnd:false,dueDateProvisional:true,remind:3,active:true,note:'',generated:[...new Set(existing.map(r=>r.due.slice(0,7)))]});
  }
  return {...data,defaultBillsInitialized:true,rules};
}
const ruleDue=(r,m)=>r.dueDateProvisional?m+'-01':dueDate(r.monthEnd?r.start.slice(0,7)+'-31':r.start,m);
const lead = n => LEADS.includes(n)?n:3;
const unique = (list) => {const ids=new Set();for(const e of list){if(!e.id||ids.has(e.id))throw new Error('Duplicate or missing record ID.');ids.add(e.id);}return list;};
export function validate(raw){
  if(!raw || raw.version!==6 || !Array.isArray(raw.receipts)||!Array.isArray(raw.bills)||!Array.isArray(raw.rules))throw new Error('Unsupported backup format.');
  const receipts=unique(raw.receipts.map(r=>{if(!r||!validAmount(r.amount)||!validStamp(r.receivedAt))throw new Error('Invalid received funds record.');return {id:clean(r.id,150),title:clean(r.title,100)||'Funds received',amount:round(r.amount),receivedAt:stamp(r.receivedAt),createdAt:validStamp(r.createdAt)?stamp(r.createdAt):null,kind:r.kind==='opening'?'opening':'receipt',note:clean(r.note),legacy:!!r.legacy};}));
  const bills=unique(raw.bills.map(b=>{if(!b||(!(b.amount==null&&!b.paidAt)&&!validAmount(b.amount))||!validDate(b.due)||!clean(b.title,120)|| (b.paidAt&&!validStamp(b.paidAt)))throw new Error('Invalid bill record.');return {id:clean(b.id,150),title:clean(b.title,120),amount:b.amount==null?null:round(b.amount),due:b.due,category:clean(b.category,80)||'Other',...meta(b),dateOnly:b.dateOnly===true,dueDateProvisional:b.dueDateProvisional===true,paidAt:b.paidAt?stamp(b.paidAt):null,note:clean(b.note),remind:lead(b.remind),ruleId:clean(b.ruleId,150)||null,legacy:!!b.legacy,...(b.rechargeAmount==null?{}:{rechargeAmount:validateRechargeRecord(b)})};}));
  const rules=unique(raw.rules.map(r=>{if(!r||(r.amount!=null&&!validAmount(r.amount))||!validDate(r.start)||!clean(r.title,120))throw new Error('Invalid recurring bill.');return {id:clean(r.id,150),title:clean(r.title,120),amount:r.amount==null?null:round(r.amount),start:r.start,category:clean(r.category,80)||'Other',...meta(r),monthEnd:r.monthEnd===true,dueDateProvisional:r.dueDateProvisional===true,note:clean(r.note),remind:lead(r.remind),active:r.active!==false,generated:[...new Set((Array.isArray(r.generated)?r.generated:[]).filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))]};}));
  return {version:6,defaultBillsInitialized:raw.defaultBillsInitialized===true,privatePresetApplied:raw.privatePresetApplied===true,profile:{recipient:clean(raw.profile?.recipient,80),location:clean(raw.profile?.location,100),manager:clean(raw.profile?.manager,80)},receipts,bills,rules};
}
export function migrate(raw){
  if(!raw||!Array.isArray(raw.entries))throw new Error('Invalid legacy backup.');
  const d=fresh();d.profile={recipient:clean(raw.reportRecipient,80),location:clean(raw.reportLocation,100),manager:clean(raw.name,80)};
  for(const e of raw.entries){if(!e||!validDate(e.date)||!validAmount(e.amount)||!['income','expense','bill'].includes(e.type))throw new Error('Invalid legacy entry.');
    if(e.type==='income')d.receipts.push({id:e.id,title:e.title,amount:e.amount,receivedAt:e.date+'T00:00:00',createdAt:null,kind:'receipt',note:e.note,legacy:true});
    else d.bills.push({id:e.id,title:e.title,amount:e.amount,due:e.date,category:e.category,paidAt:e.type==='expense'||e.status==='paid'?e.date+'T00:00:00':null,note:e.note,remind:e.remind,ruleId:e.ruleId,legacy:true});
  }
  d.rules=(raw.rules||[]).map(r=>({...r,active:true}));return validate(d);
}
export function syncRecurring(data, month=currentMonth(), now=today()){
  let changed=false; const bills=[...data.bills];const ids=new Set(bills.map(b=>b.id));const current=now.slice(0,7);
  const rules=data.rules.map(r=>{if(!r.active)return r;const generated=new Set(r.generated||[]);const targets=new Set();
    for(let m=r.start.slice(0,7), i=0; m<=current&&i<2400; m=nextMonth(m),i++)targets.add(m);
    if(month>=r.start.slice(0,7))targets.add(month);
    const next=nextMonth(current);if(!r.dueDateProvisional&&next>=r.start.slice(0,7)&&daysUntil(ruleDue(r,next),now)<=r.remind)targets.add(next);
    let modified=false;for(const m of targets){const key='rec-'+r.id+'-'+m;if(generated.has(m))continue;generated.add(m);modified=true;if(!ids.has(key)){bills.push({id:key,title:r.title,amount:r.amount,due:ruleDue(r,m),category:r.category,...meta(r),dueDateProvisional:!!r.dueDateProvisional,note:r.note,remind:r.remind,paidAt:null,ruleId:r.id});ids.add(key);}}
    if(modified){changed=true;return {...r,generated:[...generated]};}return r;
  });return changed?{...data,bills,rules}:data;
}
export function timeline(data){
  const rows=[...data.receipts.map(r=>({id:r.id,key:'r:'+r.id,type:r.kind==='opening'?'opening':'received',title:r.title,at:r.receivedAt,amount:r.amount,legacy:r.legacy,createdAt:r.createdAt,note:r.note})),...data.bills.filter(b=>b.paidAt).map(b=>({id:b.id,key:'b:'+b.id,type:'payment',title:b.title,at:b.paidAt,amount:-b.amount,legacy:b.legacy,dateOnly:b.dateOnly,note:b.note,...meta(b)}))];
  rows.sort((a,b)=>a.at.localeCompare(b.at)||a.key.localeCompare(b.key));let balance=0;return rows.map(r=>{const before=balance;balance=round(balance+r.amount);return {...r,before,after:balance};});
}
export function summary(data,month){const all=timeline(data),before=all.filter(r=>r.at.slice(0,7)<month),rows=all.filter(r=>r.at.slice(0,7)===month),opening=before.at(-1)?.after||0;
  const received=round(rows.filter(r=>r.type==='received').reduce((s,r)=>s+r.amount,0));const openingAdded=round(rows.filter(r=>r.type==='opening').reduce((s,r)=>s+r.amount,0));
  const paid=round(-rows.filter(r=>r.type==='payment').reduce((s,r)=>s+r.amount,0));const rechargeFees=round(data.bills.filter(b=>b.category==='Recharge fees'&&b.paidAt?.slice(0,7)===month).reduce((sum,b)=>sum+b.amount,0));const closing=round(opening+received+openingAdded-paid);
  const dueBills=data.bills.filter(b=>b.due.slice(0,7)===month);const unpaidAtEnd=b=>!b.paidAt||b.paidAt.slice(0,7)>month;const pending=round(dueBills.filter(unpaidAtEnd).reduce((s,b)=>s+b.amount,0));
  const outstanding=round(data.bills.filter(b=>unpaidAtEnd(b)&&b.due.slice(0,7)<=month).reduce((s,b)=>s+b.amount,0));
  const unknownPending=dueBills.filter(b=>unpaidAtEnd(b)&&b.amount==null).length;const unknownOutstanding=data.bills.filter(b=>unpaidAtEnd(b)&&b.due.slice(0,7)<=month&&b.amount==null).length;return {opening,received,openingAdded,paid,rechargeFees,closing,pending,outstanding,unknownPending,unknownOutstanding,availableAfterBills:round(closing-outstanding),rows,dueBills,all};
}
export const billStatus = (b,now=today()) => b.paidAt?'Paid':!b.dueDateProvisional&&b.due<now?'Overdue':'Unpaid';
export function reminders(data,now=today()){return data.bills.filter(b=>!b.paidAt&&!b.dueDateProvisional&&daysUntil(b.due,now)<=b.remind).sort((a,b)=>a.due.localeCompare(b.due)||a.title.localeCompare(b.title));}
export const dueText = (b,now=today()) => {if(b.dueDateProvisional)return 'No due date set';const days=daysUntil(b.due,now);return days<0?`${-days} day${days===-1?'':'s'} overdue`:days===0?'Due today':`Due in ${days} day${days===1?'':'s'}`;};
export function download(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}

// Merge private metadata into matching template IDs without replacing cash history.
export function applyPreset(data, raw, month=currentMonth()){
  if(raw?.kind!=='ledger-private-bill-setup'||!Array.isArray(raw.bills)||raw.bills.length!==7)throw new Error('Invalid private bill setup file.');
  const ids=new Set(FIXED_BILLS.map(x=>x.id));const map=new Map();
  for(const b of raw.bills){if(!b||!ids.has(b.id)||map.has(b.id)||!clean(b.title,120))throw new Error('Invalid bill template.');map.set(b.id,{title:clean(b.title,120),...meta(b)});}
  const seeded=initializeDefaultBills(data,month);
  const rules=seeded.rules.map(r=>map.has(r.id)?{...r,...map.get(r.id)}:r);
  const bills=seeded.bills.map(b=>!b.paidAt&&map.has(b.ruleId)?{...b,...map.get(b.ruleId)}:b);
  return validate({...seeded,rules,bills,privatePresetApplied:true,profile:{recipient:seeded.profile.recipient||clean(raw.profile?.recipient,80),location:seeded.profile.location||clean(raw.profile?.location,100),manager:seeded.profile.manager||clean(raw.profile?.manager,80)}});
}

export function mergePaidImport(data,raw,now=today()){
  if(raw?.kind!=='ledger-paid-import-v1'||!Array.isArray(raw.payments)||raw.payments.length<1||raw.payments.length>250)throw new Error('Invalid paid payment import.');
  const d=validate(data);let added=0,already=0,newRules=0;const keys=new Set();
  const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/hussan/g,'hussain').replace(/muhmmad/g,'muhammad');
  for(const e of raw.payments){
    if(!e||typeof e.id!=='string'||!/^[a-z0-9-]{1,90}$/.test(e.id)||keys.has(e.id)||!clean(e.title,120)||!validAmount(e.amount)||!validDate(e.paidOn)||e.paidOn>now||typeof e.recurring!=='boolean')throw new Error('Invalid or duplicate imported payment.');
    keys.add(e.id);const amount=round(e.amount),date=e.paidOn,month=date.slice(0,7),start=month+'-01',details=meta(e),title=clean(e.title,120),category=clean(e.category,80)||'Other';
    if(e.recurring&&!details.owner)throw new Error('A recurring imported bill needs an owner/account identifier.');
    const exactTitle=x=>norm(x.title)===norm(title);
    const match=x=>{if(x.id===e.id)return true;if(e.recurring){const owner=norm(details.owner),sameOwner=norm(x.owner)===owner||norm(x.title).includes(owner),service=norm(details.receiver)||norm(title);return sameOwner&&(exactTitle(x)||norm(x.title+' '+(x.receiver||'')).includes(service));}const receiver=norm(details.receiver);return exactTitle(x)||(receiver&&norm(x.title+' '+(x.receiver||'')).includes(receiver));};
    let rule=null;if(e.recurring){const found=d.rules.filter(match);if(found.length>1)throw new Error('Multiple matching recurring bills: '+title+'. Review before importing.');rule=found[0];if(!rule){rule={id:e.id,title,category,...details,amount:null,start,monthEnd:false,dueDateProvisional:true,note:'',remind:3,active:true,generated:[]};d.rules.push(rule);newRules++;}else if(rule.start.slice(0,7)>month)rule.start=start;}
    const key=rule?'rec-'+rule.id+'-'+month:e.id;
    const matching=d.bills.filter(b=>b.id===key||(e.recurring?(b.ruleId===rule.id||match(b))&&(b.due.slice(0,7)===month||b.paidAt?.slice(0,7)===month):match(b)&&(b.paidAt?.slice(0,10)===date||(!b.paidAt&&b.due===date))));
    if(matching.length>1)throw new Error('Multiple matching payments: '+title+'. Review before importing.');const existing=matching[0];
    if(existing&&existing.ruleId&&existing.ruleId!==rule?.id)throw new Error('Conflicting recurring bill: '+title+'. Review before importing.');
    if(existing?.paidAt){if(existing.amount!==amount||existing.paidAt.slice(0,10)!==date)throw new Error('Conflicting paid record: '+title+'. Review before importing.');if(rule)existing.ruleId=rule.id;already++;}
    else{if(existing?.amount!=null&&existing.amount!==amount)throw new Error('Conflicting unpaid amount: '+title+'. Review before importing.');const b={...(existing||{id:key,title,category,...details,due:rule?start:date,dueDateProvisional:true,note:clean(e.note),remind:3}),amount,paidAt:date+'T00:00:00',dateOnly:true,ruleId:rule?.id||null};if(existing)Object.assign(existing,b);else d.bills.push(b);added++;}
    if(rule)rule.generated=[...new Set([...(rule.generated||[]),month])];
  }return {data:validate(d),added,already,newRules};
}
export function parsePaidImportLink(hash){const prefix='#ledger-import=';if(typeof hash!=='string'||!hash.startsWith(prefix))return null;if(hash.length>100000)throw new Error('Payment link is too large.');let raw;try{raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}catch{throw new Error('Invalid payment import link.');}if(raw?.kind!=='ledger-paid-import-v1')throw new Error('Unsupported payment link.');return raw;}

export function monthlyReportData(data,month){
  const s=summary(data,month);
  return {s,receipts:s.rows.filter(r=>r.type!=='payment'),
    paid:data.bills.filter(b=>b.paidAt?.slice(0,7)===month).sort((a,b)=>a.paidAt.localeCompare(b.paidAt)),
    pending:data.bills.filter(b=>b.due.slice(0,7)<=month&&(!b.paidAt||b.paidAt.slice(0,7)>month)).sort((a,b)=>a.due.localeCompare(b.due))};
}

export function parseProfileLink(hash){
  const prefix='#billfolio-profile=';
  if(typeof hash!=='string'||!hash.startsWith(prefix))return null;
  if(hash.length>5000)throw Error('Profile link is too large.');
  let raw;try{raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}catch{throw Error('Invalid profile link.');}
  if(raw?.kind!=='billfolio-profile-v1')throw Error('Invalid profile link.');
  const profile={recipient:clean(raw.recipient,80),location:clean(raw.location,100),manager:clean(raw.manager,80)};
  if(!profile.recipient||!profile.location||!profile.manager)throw Error('Incomplete report profile.');
  return profile;
}

// A local-only batch can update the schedule of existing recurring bills.
export function parseRecurringUpdateLink(hash){
  const prefix='#billfolio-recurring=';
  if(typeof hash!=='string'||!hash.startsWith(prefix))return null;
  if(hash.length>40000)throw Error('Recurring update link is too large.');
  let raw;try{raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}catch{throw Error('Invalid recurring update link.');}
  if(raw?.kind!=='billfolio-recurring-v1')throw Error('Unsupported recurring update.');
  return raw;
}
export function applyRecurringUpdate(data,raw,now=today()){
  if(raw?.kind!=='billfolio-recurring-v1'||!Array.isArray(raw.bills)||!raw.bills.length||raw.bills.length>20)throw Error('Invalid recurring update.');
  if(!validDate(now))throw Error('Invalid current date.');
  const d=validate(data),seen=new Set(),months=new Set();
  const prop=s=>normalTitle(s).split('').sort().join('');
  const equalOwner=(a,b)=>normalTitle(a)===normalTitle(b);
  const identity=(a,b)=>!!a.property&&!!b.property&&prop(a.property)===prop(b.property)&&(!a.owner||!b.owner||equalOwner(a.owner,b.owner));
  for(const e of raw.bills){
    if(!e||typeof e.id!=='string'||!/^[a-z0-9-]{1,90}$/.test(e.id)||seen.has(e.id)||!validAmount(e.amount)||!validDate(e.due)||!LEADS.includes(e.remind)||!clean(e.title,120)||!clean(e.owner,100)||!clean(e.property,100)||!clean(e.receiver,100))throw Error('Invalid recurring bill details.');
    seen.add(e.id);const month=e.due.slice(0,7);months.add(month);const details=meta(e),title=clean(e.title,120),category=clean(e.category,80)||'Other';
    const defaults=FIXED_BILLS.find(x=>x.id===e.id);
    const sameTitle=x=>normalTitle(x.title)===normalTitle(title)||(defaults&&normalTitle(x.title)===normalTitle(defaults.title));
    const found=d.rules.filter(r=>r.id===e.id||identity(r,details)||sameTitle(r));
    if(found.length>1)throw Error('Multiple matching recurring bills: '+title+'. Review existing rules first.');
    const old=found[0];
    const checkIdentity=x=>{if((x.owner&&!equalOwner(x.owner,details.owner))||(x.property&&prop(x.property)!==prop(details.property)))throw Error('Existing owner or property conflicts with '+title+'. Review the record first.');};
    if(old)checkIdentity(old);
    const ruleId=old?.id||e.id;
    const matches=d.bills.filter(b=>b.due.slice(0,7)===month&&(b.ruleId===ruleId||identity(b,details)||sameTitle(b)));
    if(matches.length>1)throw Error('Multiple matching monthly bills: '+title+'. Review before importing.');
    const existing=matches[0];if(existing){checkIdentity(existing);if(existing.paidAt)throw Error(title+' is already paid. No changes were saved.');if(existing.ruleId&&existing.ruleId!==ruleId)throw Error('Bill belongs to a different recurring rule.');}
    const fields={title,category,...details,amount:round(e.amount),remind:e.remind,dueDateProvisional:false};
    const recurringNote=clean(e.recurringNote),invoiceNote=clean(e.note);
    const mergeNote=(previous,oldDefault,newNote)=>{if(!previous||previous===oldDefault||previous===newNote||previous.includes(newNote))return previous&&previous.includes(newNote)?previous:newNote;const combined=newNote+' | '+previous;if(combined.length>200)throw Error('Existing note needs review for '+title+'.');return combined;};
    const rule={...old,...fields,id:ruleId,start:e.due,monthEnd:false,active:true,note:recurringNote,generated:[...new Set([...(old?.generated||[]),month])]};
    if(old)d.rules=d.rules.map(r=>r.id===ruleId?rule:r);else d.rules.push(rule);
    const row={...existing,...fields,id:existing?.id||'rec-'+ruleId+'-'+month,ruleId,due:e.due,paidAt:null,note:mergeNote(existing?.note,old?.note,invoiceNote)};
    if(existing)d.bills=d.bills.map(b=>b.id===existing.id?row:b);else d.bills.push(row);
    // Update only future generated records still following the old template.
    // Preserve paid rows and any manually overridden future amounts or due dates.
    d.bills=d.bills.map(b=>{
      const m=b.due.slice(0,7);if(m<=month||b.ruleId!==ruleId||b.paidAt||!old)return b;
      if(b.amount!==old.amount||b.dueDateProvisional!==old.dueDateProvisional||b.due!==ruleDue(old,m)||b.note!==old.note)return b;
      return {...b,...fields,due:ruleDue(rule,m),note:recurringNote};
    });
  }
  if(months.size!==1)throw Error('Use one due month per recurring update.');
  const month=[...months][0];return {data:validate(syncRecurring(d,month,now)),month,count:seen.size};
}

// Client-provided fee rule: PKR 10 per 1,000, calculated proportionally to paisa.
// Wallet top-up principal remains client money; only the actual fee is an expense.
export function rechargeFee(principal){
  if(!validAmount(principal)||principal<1)return null;
  const fee=round(principal/100);
  return validAmount(fee)?fee:null;
}
function validateRechargeRecord(b){
  const fee=rechargeFee(b.rechargeAmount);
  if(fee===null||round(b.amount)!==fee||b.category!=='Recharge fees'||!b.paidAt||b.ruleId)throw Error('Invalid NayaPay recharge fee record.');
  return round(b.rechargeAmount);
}
export function recordRechargeFee(data,form,now=localStamp()){
  const d=validate(data);
  const principal=round(Number(form.principal)),fee=rechargeFee(principal);
  if(fee===null)throw Error('Enter a recharge amount of at least PKR 1.');
  if(!validStamp(form.paidAt)||stamp(form.paidAt)>now)throw Error('Choose the actual recharge date and time, not a future time.');
  const at=stamp(form.paidAt),key=clean(form.recordId,150);
  if(!key)throw Error('Missing recharge record ID.');
  const old=d.bills.find(b=>b.id===key);
  if(form.editing===true){if(!old||old.rechargeAmount==null)throw Error('The recharge record no longer exists.');}
  else if(old)throw Error('This recharge has already been recorded.');
  if(d.bills.some(b=>b.id!==key&&b.rechargeAmount===principal&&(b.paidAt===at||((b.dateOnly||form.dateOnly===true)&&b.paidAt?.slice(0,10)===at.slice(0,10)))))throw Error('A recharge for this amount and time is already recorded. Review it before adding another.');
  const record={id:key,title:'NayaPay recharge fee',category:'Recharge fees',receiver:'NayaPay',owner:'',property:'',location:'',amount:fee,rechargeAmount:principal,due:at.slice(0,10),paidAt:at,dateOnly:form.dateOnly===true,dueDateProvisional:true,ruleId:null,remind:0,legacy:false,note:clean(form.note)};
  return validate({...d,bills:[...d.bills.filter(b=>b.id!==key),record]});
}

export function parseRechargeBatchLink(hash){
 const prefix='#billfolio-recharge=';
 if(typeof hash!=='string'||!hash.startsWith(prefix))return null;
 if(hash.length>10000)throw Error('Recharge link is too large.');
 let raw;try{raw=JSON.parse(decodeURIComponent(hash.slice(prefix.length)));}catch{throw Error('Invalid recharge link.');}
 if(raw?.kind!=='billfolio-recharge-v1'||!Array.isArray(raw.recharges)||raw.recharges.length<1||raw.recharges.length>20)throw Error('Invalid recharge list.');
 const ids=new Set();
 return raw.recharges.map(r=>{
  if(!r||typeof r.id!=='string'||!/^[a-z0-9-]{1,100}$/.test(r.id)||ids.has(r.id)||rechargeFee(r.principal)===null)throw Error('Invalid or duplicate recharge details.');
  ids.add(r.id);return {recordId:r.id,principal:round(r.principal)};
 });
}
export function rechargeStamp(paidOn,paidTime=''){
 if(!validDate(paidOn))throw Error('Choose the actual recharge date.');
 if(paidTime&&!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(paidTime))throw Error('Invalid recharge time.');
 return {paidAt:paidOn+'T'+(paidTime?paidTime.length===5?paidTime+':00':paidTime:'00:00:00'),dateOnly:!paidTime};
}
export function recordRechargeBatch(data,rows,now=localStamp()){
 if(!Array.isArray(rows)||rows.length<1||rows.length>20)throw Error('Invalid recharge batch.');
 let d=validate(data),added=0,already=0,fees=0;const ids=new Set();
 for(const row of rows){
  if(!row||typeof row.recordId!=='string'||!/^[a-z0-9-]{1,100}$/.test(row.recordId)||ids.has(row.recordId)||rechargeFee(row.principal)===null)throw Error('Invalid recharge entry.');
  ids.add(row.recordId);const time=rechargeStamp(row.paidOn,row.paidTime),old=d.bills.find(b=>b.id===row.recordId);
  if(old){if(old.rechargeAmount!==round(row.principal)||old.paidAt!==time.paidAt||old.dateOnly!==time.dateOnly)throw Error('A recharge in this list already exists with different details. Edit it in Paid bills & expenses.');already++;continue;}
  d=recordRechargeFee(d,{...row,...time},now);added++;fees=round(fees+rechargeFee(row.principal));
 }
 return {data:d,added,already,fees};
}
