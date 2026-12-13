import {money,monthName,stampLabel,summary,today,dateLabel,download,billDetails,monthlyReportData} from './ledger.js';
// Standalone vector PDF writer. Unicode records use the browser print layout instead.
export function makePDF(data, month, kind='full'){
  const model=monthlyReportData(data,month),s=model.s,profile=data.profile,onlyMoney=kind==='money';
  const ascii=t=>String(t||'').replace(/[\u2010-\u2015\u2212]/g,'-').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[\u00a0\u202f]/g,' ').replace(/\u2022|\u00b7/g,' / ').replace(/\u2026/g,'...').replace(/[\r\n\t]+/g,' ');
  const strings=[profile.recipient,profile.location,profile.manager,...model.receipts.flatMap(r=>[r.title,r.note]),...(!onlyMoney?[...model.paid,...model.pending].flatMap(b=>[b.title,b.category,b.note,b.receiver,...billDetails(b)]):[])];
  if(strings.some(t=>/[^\x20-\x7E]/.test(ascii(t))))return null;
  const pages=[];let cmds=[],y=0;const ink='0.09 0.14 0.20', muted='0.35 0.42 0.50', teal='0.03 0.45 0.40';
  const esc=t=>ascii(t).replace(/([\\()])/g,'\\$1');
  const txt=(x,yy,t,size=10,bold=false,color=ink)=>cmds.push(`${color} rg BT /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${x} ${yy} Tm (${esc(t)}) Tj ET`);
  const rect=(x,yy,w,h,c)=>cmds.push(`${c} rg ${x} ${yy} ${w} ${h} re f`);
  const line=(x1,yy,x2)=>cmds.push(`0.88 0.91 0.93 RG 0.6 w ${x1} ${yy} m ${x2} ${yy} l S`);
  function wrap(t,n){const a=[];let str=ascii(t);while(str.length>n){let i=str.lastIndexOf(' ',n);if(i<n/2)i=n;a.push(str.slice(0,i));str=str.slice(i).trimStart();}a.push(str);return a;}
  function finish(){line(38,46,557);txt(38,30,(onlyMoney?'Confidential money receipt | ':'Confidential bill statement | ')+monthName(month),8,false,muted);txt(510,30,'Page '+(pages.length+1),8,false,muted);pages.push(cmds.join('\n'));}
  function header(){cmds=[];rect(0,771,595,71,'0.07 0.14 0.20');txt(38,811,'BILLFOLIO.',22,true,'1 1 1');txt(38,790,onlyMoney?'MONTHLY MONEY RECEIPT':'MONTHLY BILL STATEMENT',9,false,'0.72 0.87 0.86');txt(365,810,monthName(month),15,true,'1 1 1');txt(365,790,'PKR | Generated '+today(),9,false,'0.72 0.87 0.86');y=746;}
  function ensure(h,section,cols){if(y-h<65){finish();header();txt(38,y,section+' (continued)',13,true);y-=18;tableHeader(cols);}}
  function tableHeader(cols){rect(38,y-20,519,23,'0.92 0.95 0.95');for(const [x,t] of cols)txt(x,y-12,t,8,true,muted);y-=29;}
  header();txt(38,y,'PREPARED FOR',9,true,muted);y-=19;for(const t of wrap(profile.recipient||'Client',60)){txt(38,y,t,16,true);y-=18;}for(const t of wrap(profile.location||'',84)){if(t){txt(38,y,t,10,false,muted);y-=14;}}if(profile.manager){for(const t of wrap('Managed by: '+profile.manager,86)){txt(38,y,t,10,false,muted);y-=14;}}y-=10;
  const cards=onlyMoney?[['Money received',s.received],['Old money recorded',s.openingAdded],['Total recorded',s.received+s.openingAdded]]:[['Opening balance',s.opening],['Money received',s.received],['Old money recorded',s.openingAdded],['Payments made',s.paid],['Closing balance',s.closing],['Known outstanding',s.outstanding]];
  cards.forEach(([label,v],i)=>{const x=38+(i%2)*263,yy=y-Math.floor(i/2)*51;const important=label==='Closing balance'||label==='Total recorded';rect(x,yy-42,256,46,important?'0.89 0.96 0.93':'0.95 0.97 0.98');txt(x+10,yy-9,label,10,false,muted);txt(x+10,yy-28,money(v),14,true,important?teal:ink);});y-=Math.ceil(cards.length/2)*51+8;
  if(onlyMoney){txt(38,y,'Acknowledgement of money records for the selected month.',10,false,muted);y-=14;txt(38,y,'Carry-forward cash is not a new receipt.',9,false,muted);y-=18;}
  else{txt(38,y,'Estimated cash after known outstanding bills: '+money(s.availableAfterBills),10,true);y-=15;if(s.unknownOutstanding){txt(38,y,s.unknownOutstanding+' unpaid bill(s) have no amount yet.',9,false,muted);y-=14;}txt(38,y,'Pending bills are not deducted from cash.',9,false,muted);y-=18;}
  const cols=[[45,'DATE / MONTH'],[166,'DESCRIPTION / DETAILS'],[458,'AMOUNT (PKR)']];
  const section=(title,items,empty,draw)=>{if(y<145){finish();header();}else y-=10;txt(38,y,title,13,true);y-=18;tableHeader(cols);if(!items.length){txt(45,y-10,empty,10,false,muted);y-=30;return;}for(const item of items)draw(item,title);};
  const row=(date,details,amount,title,subDate='')=>{const lines=details.flatMap(t=>wrap(t,47));const h=Math.max(33,lines.length*12+12,subDate?35:0);ensure(h,title,cols);txt(45,y-12,date,10);if(subDate)txt(45,y-25,subDate,8,false,muted);lines.forEach((t,i)=>txt(166,y-12-i*12,t,i===0?10:9,i===0,i===0?ink:muted));txt(458,y-12,amount==null?'Pending':money(amount).replace('PKR ',''),10,true,amount==null?muted:ink);y-=h;line(38,y,557);y-=4;};
  section('Money records',model.receipts,'No money records this month.',(r,title)=>row(dateLabel(r.at),[r.title==='Funds received'?'Money received':r.title==='Opening funds'?'Old money':r.title,r.type==='opening'?'Old money recorded':'Received from client',...(r.note?['Note: '+r.note]:[])],r.amount,title,r.legacy||r.dateOnly?'Time not recorded':r.at.slice(11,19)+' PKT'));
  const details=b=>[b.title,b.category+(b.ruleId?' / Monthly':' / One-time'),...(b.receiver?['Receiver: '+b.receiver]:[]),...billDetails(b),...(b.note?['Note: '+b.note]:[])];
  if(!onlyMoney){
    section('Payments made',model.paid,'No payments recorded this month.',(b,title)=>row(dateLabel(b.paidAt),details(b),b.amount,title,b.legacy||b.dateOnly?'Time not recorded':b.paidAt.slice(11,16)+' PKT'));
    section('Outstanding bills',model.pending,'No outstanding bills through this month.',(b,title)=>row(monthName(b.due.slice(0,7)),details(b),b.amount,title,b.dueDateProvisional?'Not set':dateLabel(b.due)));
  }
  finish();const objects=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];const kids=[];for(const p of pages){const n=objects.length;kids.push(n+' 0 R');objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${n+1} 0 R >>`,`<< /Length ${p.length} >>\nstream\n${p}\nendstream`);}objects[2]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let out='%PDF-1.4\n';const offsets=[0];for(let i=1;i<objects.length;i++){offsets[i]=out.length;out+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}const start=out.length;out+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`;for(let i=1;i<objects.length;i++)out+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';out+=`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return new Blob([out],{type:'application/pdf'});
}
export function downloadReport(data,month,kind='full'){const pdf=makePDF(data,month,kind);if(!pdf)return false;download(pdf,`Billfolio-${kind==='money'?'money-receipt':'bill-statement'}-${month}.pdf`);return true;}
