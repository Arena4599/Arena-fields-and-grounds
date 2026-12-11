function validReportDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s}
function inventoryMovementCategory(r){if(r.action==='usage')return 'consumption';if(r.countImport===true||r.movementType==='correction'||/^Bulk count:/i.test(r.notes||'')||r.action==='remove')return 'correction';return 'restock'}
function buildInventoryReport(all,from,to,scope='Both'){
 if(!validReportDate(from)||!validReportDate(to)||from>to)throw Error('Choose a valid date range. The start date must be on or before the end date.');
 if(!['Baseball','Softball','Both'].includes(scope))throw Error('Choose Baseball, Softball, or Both.');
 const stocks=all.filter(r=>r.kind==='stock'),items=all.filter(r=>r.kind==='inventory'&&(scope==='Both'||r.field===scope)),lines=[],events=[];
 for(const i of items){const movements=stocks.filter(r=>r.itemId===i.id),historical=movements.filter(r=>r.date<=to);if(i.date>to&&!historical.length)continue;
 let opening=i.date<from?Math.round(i.opening*1000):0,initial=i.date>=from&&i.date<=to?Math.round(i.opening*1000):0,restocks=0,consumed=0,corrections=0;
 for(const r of movements){if(r.date<from)opening+=r.delta;else if(r.date<=to){const category=inventoryMovementCategory(r);if(category==='consumption')consumed-=r.delta;else if(category==='correction')corrections+=r.delta;else restocks+=r.delta;events.push({...r,title:i.title,unit:i.unit,field:i.field,category});}}
 if(initial||i.date>=from&&i.date<=to)events.push({...i,category:'initial',delta:Math.round(i.opening*1000)});
 const closing=opening+initial+restocks-consumed+corrections;
 lines.push({id:i.id,title:i.title,field:i.field,unit:i.unit,opening:opening/1000,initial:initial/1000,restocks:restocks/1000,consumed:consumed/1000,corrections:corrections/1000,closing:closing/1000,warning:historical.some(r=>r.date<i.date)||opening<0||closing<0});
 }
 lines.sort((a,b)=>a.field.localeCompare(b.field)||a.title.localeCompare(b.title)||a.unit.localeCompare(b.unit));events.sort((a,b)=>a.date.localeCompare(b.date)||(a.createdAt||'').localeCompare(b.createdAt||'')||a.id.localeCompare(b.id));
 return {from,to,scope,lines,events};
}
