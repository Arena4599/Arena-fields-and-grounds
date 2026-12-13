const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const validQuantity=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000000000&&Math.abs(n*1000-Math.round(n*1000))<.00001;
const uuid=/^[a-zA-Z0-9-]{1,150}$/;
export default {async fetch(request,env){
 const url=new URL(request.url);const p=url.pathname;
 if(!p.startsWith('/api/'))return new Response(HTML,{headers:{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});
 const owner=request.headers.get('oai-authenticated-user-id');if(!owner)return json({error:'Sign in to access your grounds records.'},401);
 if(request.method!=='GET' && request.headers.get('Origin') && request.headers.get('Origin')!==url.origin)return json({error:'Invalid request origin.'},403);
 try{
 if(p==='/api/calendar'&&request.method==='GET'){const all=await calendarSnapshot(env,owner);return json({events:all.filter(r=>r.kind==='event').map(calendarView),revision:calendarRevision(all)})}
 if(p==='/api/calendar/restore'&&request.method==='POST'){const text=await request.text();if(text.length>524288)return json({error:'Calendar backup batch is too large.'},413);let d;try{d=JSON.parse(text)}catch{return json({error:'Invalid JSON.'},400)}return await restoreCalendarEvents(d,env,owner)}
 if(p==='/api/calendar/import'&&request.method==='POST'){const text=await request.text();if(text.length>524288)return json({error:'Schedule import is too large.'},413);let d;try{d=JSON.parse(text)}catch{return json({error:'Invalid JSON.'},400)}return await importCalendarEvents(d,env,owner)}
 if(p==='/api/version'&&request.method==='GET')return json({release:APP_RELEASE});
 if(p==='/api/inventory/counts'&&request.method==='POST'){const body=await request.text();if(body.length>1024*1024)return json({error:'Import is too large (maximum 1 MB).'},413);let d;try{d=JSON.parse(body)}catch{return json({error:'Invalid import JSON.'},400)}return await saveInventoryCounts(d,env,owner);}
 if(p==='/api/records'&&request.method==='GET'){const data=await env.DB.prepare('SELECT id,kind,payload FROM records WHERE owner=? AND kind NOT IN (\'inventoryBatch\',\'calendarState\',\'calendarImport\')').bind(owner).all();return json(data.results.map(r=>{const value={...JSON.parse(r.payload),id:JSON.parse(r.payload).clientId,kind:r.kind};return r.kind==='event'?calendarView(value):value}));}
 if(p==='/api/records'&&request.method==='POST'){
 const raw=await request.text();if(raw.length>262144)return json({error:'Record is too large.'},413);let d;try{d=JSON.parse(raw)}catch{return json({error:'Invalid JSON.'},400)}if(!d||typeof d!=='object'||Array.isArray(d))return json({error:'A record object is required.'},400);if(d.kind!=='event'&&raw.length>15000)return json({error:'Record is too large.'},413);
 if(!uuid.test(d.id)||!['work','rain','event','photo','check','inventory','stock'].includes(d.kind)||!['Baseball','Softball'].includes(d.field)||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||isNaN(Date.parse(d.date)))return json({error:'Check the date and field.'},400);
 if(d.kind==='event')return await saveCalendarEvent(d,env,owner);
 let record={date:d.date,field:d.field};
 if(['inventory','stock'].includes(d.kind)){try{Object.assign(record,inventoryMetadata(d))}catch(e){return json({error:e.message},400)}}
 if(d.kind==='inventory'){
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>160||typeof d.unit!=='string'||!d.unit.trim()||d.unit.length>30||!validQuantity(d.opening)||typeof d.consumable!=='boolean')return json({error:'Enter an item name, unit, and non-negative opening quantity (up to three decimals).'},400);
 record={...record,title:d.title.trim(),unit:d.unit.trim(),opening:d.opening,consumable:d.consumable,clientId:d.id};
 const existing=await env.DB.prepare('SELECT kind,payload FROM records WHERE id=? AND owner=?').bind(owner+':'+d.id,owner).first();
 if(existing)return existing.kind==='inventory'?json({...JSON.parse(existing.payload),id:d.id,kind:'inventory'}):json({error:'Record ID already exists.'},409);
 const result=await env.DB.prepare('INSERT INTO records (id,owner,kind,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(owner+':'+d.id,owner,'inventory',JSON.stringify(record)).run();
 if(!result.meta.changes)return json({error:'Item was already saved. Refresh your inventory.'},409);
 return json({...record,id:d.id,kind:'inventory'});
 }
 if(d.kind==='stock'){
 if(!uuid.test(d.itemId)||!['usage','restock','remove'].includes(d.action)||!validQuantity(d.quantity)||d.quantity===0||typeof d.notes!=='string'||!d.notes.trim()||d.notes.length>2000)return json({error:'Enter a valid quantity, action, and job or reason.'},400);
 const existing=await env.DB.prepare('SELECT kind,payload FROM records WHERE id=? AND owner=?').bind(owner+':'+d.id,owner).first();
 if(existing)return existing.kind==='stock'?json({...JSON.parse(existing.payload),id:d.id,kind:'stock'}):json({error:'Record ID already exists.'},409);
 const item=await env.DB.prepare("SELECT payload FROM records WHERE id=? AND owner=? AND kind='inventory'").bind(owner+':'+d.itemId,owner).first();
 if(!item)return json({error:'Inventory item not found.'},404);
 const i=JSON.parse(item.payload);if(i.field!==d.field)return json({error:'Choose the field that owns this item.'},400);
 if(d.action==='usage'&&!i.consumable)return json({error:'Usage can only be logged for consumables.'},400);
 const delta=Math.round(d.quantity*1000)*(d.action==='restock'?1:-1);
 record={...record,title:i.title,unit:i.unit,itemId:d.itemId,quantity:d.quantity,delta,action:d.action,notes:d.notes.trim(),worker:String(d.worker||'').slice(0,80),createdAt:new Date().toISOString(),clientId:d.id};
 // The balance check and ledger insert are one SQLite statement, so concurrent deductions cannot overspend stock.
 const result=await env.DB.prepare(`INSERT INTO records (id,owner,kind,payload)
 SELECT ?,?,'stock',? WHERE
 (SELECT CAST(ROUND(json_extract(payload,'$.opening')*1000) AS INTEGER) FROM records WHERE id=? AND owner=? AND kind='inventory')
 + COALESCE((SELECT SUM(json_extract(payload,'$.delta')) FROM records WHERE owner=? AND kind='stock' AND json_extract(payload,'$.itemId')=?),0) + ? BETWEEN 0 AND 1000000000000
 ON CONFLICT(id) DO NOTHING`).bind(owner+':'+d.id,owner,JSON.stringify(record),owner+':'+d.itemId,owner,owner,d.itemId,delta).run();
 if(!result.meta.changes)return json({error:'Not enough stock, quantity limit reached, or this adjustment was already saved. Refresh your inventory.'},409);
 return json({...record,id:d.id,kind:'stock'});
 }

 if(['work','event','photo'].includes(d.kind)){if(typeof d.title!=='string'||!d.title.trim()||d.title.length>160)return json({error:'Enter a title (up to 160 characters).'},400);record.title=d.title.trim()}
 if(d.notes!==undefined){if(typeof d.notes!=='string'||d.notes.length>2000)return json({error:'Notes must be under 2,000 characters.'},400);record.notes=d.notes}
 if(d.kind==='rain'){if(!Number.isFinite(d.amount)||d.amount<0||d.amount>100)return json({error:'Enter rainfall between 0 and 100 inches.'},400);record.amount=d.amount}
 if(d.kind==='work'){if(!Number.isInteger(d.minutes)||d.minutes<1||d.minutes>1440)return json({error:'Enter time between 1 and 1,440 minutes.'},400);record.minutes=d.minutes;record.worker=String(d.worker||'').slice(0,80)}
 if(d.kind==='event')record.done=!!d.done;
 if(d.kind==='check'){if(!Number.isInteger(d.task)||d.task<0||d.task>5||d.id!==`check-${d.date}-${d.field}-${d.task}`)return json({error:'Invalid checklist task.'},400);record.task=d.task;record.done=!!d.done}
 if(d.kind==='photo'){for(let k of ['before','after']){if(!uuid.test(d[k]))return json({error:'Both photos are required.'},400);let f=await env.BUCKET.head(owner+'/'+d[k]);if(!f)return json({error:'A photo is missing. Please upload again.'},400);record[k]=d[k]}}
 // Composite ownership key keeps daily checklist IDs independent for each user.
 const saved=await env.DB.prepare("INSERT INTO records (id,owner,kind,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,payload=excluded.payload WHERE records.owner=excluded.owner AND records.kind NOT IN ('inventory','stock','inventoryBatch','event','calendarState','calendarImport')").bind(owner+':'+d.id,owner,d.kind,JSON.stringify({...record,clientId:d.id})).run();
 if(!saved.meta.changes)return json({error:'Inventory history cannot be overwritten.'},409);
 return json({...record,id:d.id,kind:d.kind});}
 if(p.startsWith('/api/records/')&&request.method==='DELETE'){let id=decodeURIComponent(p.slice(13));if(!uuid.test(id))return json({error:'Invalid record.'},400);let r=await env.DB.prepare('SELECT kind,payload FROM records WHERE id=? AND owner=?').bind(owner+':'+id,owner).first();if(r?.kind==='event')return await deleteCalendarEvent(id,env,owner);if(['inventory','stock','inventoryBatch','calendarState','calendarImport'].includes(r?.kind))return json({error:'Inventory history is permanent. Record a correction instead.'},409);if(r?.kind==='photo'){let data=JSON.parse(r.payload);await Promise.all(['before','after'].map(k=>env.BUCKET.delete(owner+'/'+data[k])))}await env.DB.prepare('DELETE FROM records WHERE id=? AND owner=?').bind(owner+':'+id,owner).run();return json({ok:true})}
 if(p==='/api/photos'&&request.method==='POST'){if(request.headers.get('Content-Type')!=='image/jpeg')return json({error:'JPEG images required.'},400);let bytes=await request.arrayBuffer();if(bytes.byteLength>8*1024*1024)return json({error:'Photo exceeds 8 MB.'},413);let id=crypto.randomUUID();await env.BUCKET.put(owner+'/'+id,bytes,{httpMetadata:{contentType:'image/jpeg'}});return json({id})}
 if(p.startsWith('/api/photos/')&&request.method==='GET'){let id=p.slice(12);if(!uuid.test(id))return json({error:'Invalid photo.'},400);let obj=await env.BUCKET.get(owner+'/'+id);if(!obj)return json({error:'Photo not found.'},404);return new Response(obj.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private,max-age=3600','X-Content-Type-Options':'nosniff'}})}
 return json({error:'Not found.'},404)
 }catch(e){console.error('Arena request failed:',e.message);return json({error:'Unable to access your records. Please try again.'},500)}
}};
