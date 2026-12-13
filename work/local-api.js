const localDB=new Promise((resolve,reject)=>{const req=indexedDB.open('arena-fields-grounds-preview',1);req.onupgradeneeded=()=>req.result.createObjectStore('records',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(new Error('Local storage is unavailable. Open this preview in a browser with storage enabled.'));});
async function api(path,options={}){
 const db=await localDB;
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('records',options.method?'readwrite':'readonly'),store=tx.objectStore('records');let result,failed=false;
 const fail=message=>{failed=true;tx.abort();reject(new Error(message))};
 if(options.method==='POST'){
 const d=JSON.parse(options.body);if(!d||typeof d!=='object'||Array.isArray(d))throw Error('A record object is required.');
 if(path==='/api/calendar/import'||path==='/api/calendar/restore'||d.kind==='event'){const request=store.getAll();request.onsuccess=()=>{try{const all=request.result,revision=calendarRevision(all);if(all.some(r=>r.id==='calendar-state'&&r.kind!=='calendarState'))throw Error('Calendar state ID is occupied; nothing was saved.');if(path==='/api/calendar/restore'){result=calendarRestorePlan(d,all);if(!result.events.length)return;for(const event of result.events)store.add(event);}else if(path==='/api/calendar/import'){const key='calendar-import-'+d.id,old=all.find(r=>r.id===key),fingerprint=JSON.stringify(d);if(old){if(old.fingerprint!==fingerprint)return fail('Import ID was used for different schedule rows.');result=old.result;return}const events=calendarImportPlan(d,all);result={events,imported:events.length};if(!events.length)return;for(const e of events)store.add(e);store.add({id:key,kind:'calendarImport',fingerprint,result});}else{const event=calendarPrepareSave(d,all);store.put(event);result=event;}store.put({id:'calendar-state',kind:'calendarState',revision:revision+1});}catch(e){fail(e.message)}};
 }else if(path==='/api/inventory/counts'){
 const request=store.getAll();request.onsuccess=()=>{try{const all=request.result,key='count-import-'+d.id;const old=all.find(r=>r.id===key);const fingerprint=JSON.stringify([d?.id,d?.date,d?.notes,d?.worker,Array.isArray(d?.counts)?d.counts.map(c=>[c?.itemId,c?.field,c?.title,c?.unit,c?.quantity,c?.expected,c?.consumable]):null]);if(old){if(old.fingerprint!==fingerprint)return fail('Import ID already used for different counts.');result=old.result;return}const plan=inventoryCountPlan(d,all);result={records:plan.records,summary:plan.summary};for(const r of plan.records)store.add(r);store.add({id:key,kind:'inventoryBatch',fingerprint,result});}catch(err){fail(err.message)}};
 }else if(['inventory','stock'].includes(d.kind)){
 const request=store.getAll();request.onsuccess=()=>{
 let metadata;try{metadata=inventoryMetadata(d)}catch(e){return fail(e.message)}
 const all=request.result,existing=all.find(r=>r.id===d.id);if(existing){if(existing.kind!==d.kind)return fail('Record ID already exists.');result=existing;return}
 if(!/^[a-zA-Z0-9-]{1,150}$/.test(d.id)||!['Baseball','Softball'].includes(d.field)||!/^\d{4}-\d{2}-\d{2}$/.test(d.date))return fail('Check the item date and field.');
 if(d.kind==='inventory'){
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>160||typeof d.unit!=='string'||!d.unit.trim()||d.unit.length>30||!validQuantity(d.opening)||typeof d.consumable!=='boolean')return fail('Enter an item name, unit, and valid opening quantity.');
 result={id:d.id,kind:d.kind,title:d.title.trim(),field:d.field,date:d.date,unit:d.unit.trim(),opening:d.opening,consumable:d.consumable,...metadata};
 }else{
 const i=all.find(r=>r.kind==='inventory'&&r.id===d.itemId);
 if(!i||i.field!==d.field)return fail('Inventory item not found in this field.');
 if(!['usage','restock','remove'].includes(d.action)||!validQuantity(d.quantity)||d.quantity===0||typeof d.notes!=='string'||!d.notes.trim()||d.notes.length>2000)return fail('Enter a valid quantity, action, and job or reason.');
 if(d.action==='usage'&&!i.consumable)return fail('Usage can only be logged for consumables.');
 const delta=Math.round(d.quantity*1000)*(d.action==='restock'?1:-1),next=Math.round(inventoryBalance(i,all)*1000)+delta;
 if(next<0||next>1000000000000)return fail('Not enough stock or quantity limit reached.');
 result={id:d.id,kind:'stock',itemId:i.id,field:i.field,title:i.title,unit:i.unit,date:d.date,action:d.action,quantity:d.quantity,delta,notes:d.notes.trim(),worker:String(d.worker||'').slice(0,80),createdAt:d.createdAt||new Date().toISOString(),...metadata};
 }
 store.add(result);
 };
 }else{
 const request=store.get(d.id);request.onsuccess=()=>{if(['inventory','stock','inventoryBatch','event','calendarState','calendarImport'].includes(request.result?.kind))return fail('Inventory history cannot be overwritten.');result=d;store.put(d)};
 }
 }else if(options.method==='DELETE'){
 const id=decodeURIComponent(path.slice(13)),request=store.get(id);request.onsuccess=()=>{const event=request.result;if(event?.kind==='event'){if(event.calendarVersion===2)return fail('Cancel this event instead of deleting its history.');const scan=store.getAll();scan.onsuccess=()=>{store.delete(id);store.put({id:'calendar-state',kind:'calendarState',revision:calendarRevision(scan.result)+1});result={ok:true}};return}if(['inventory','stock','inventoryBatch','calendarState','calendarImport'].includes(event?.kind))return fail('Inventory history is permanent. Record a correction instead.');store.delete(id);result={ok:true}};
 }else{const request=store.getAll();request.onsuccess=()=>{const all=request.result;if(path==='/api/calendar')result={events:all.filter(r=>r.kind==='event').map(calendarView),revision:calendarRevision(all)};else result=all.filter(r=>!['inventoryBatch','calendarState','calendarImport'].includes(r.kind)).map(r=>r.kind==='event'?calendarView(r):r)}}
 tx.oncomplete=()=>resolve(result);tx.onerror=()=>{if(!failed)reject(new Error('Could not save locally. Check available browser storage.'))};tx.onabort=tx.onerror;
 });
}
