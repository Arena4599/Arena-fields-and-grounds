async function saveInventoryCounts(d,env,owner){
 const fingerprint=JSON.stringify([d?.id,d?.date,d?.notes,d?.worker,Array.isArray(d?.counts)?d.counts.map(c=>[c?.itemId,c?.field,c?.title,c?.unit,c?.quantity,c?.expected,c?.consumable]):null]);
 if(!d||typeof d.id!=='string'||!/^[a-zA-Z0-9-]{1,90}$/.test(d.id))return json({error:'Invalid count import ID.'},400);
 const batchKey=owner+':count-import-'+d.id;
 const previous=await env.DB.prepare("SELECT payload FROM records WHERE id=? AND owner=? AND kind='inventoryBatch'").bind(batchKey,owner).first();
 if(previous){const stored=JSON.parse(previous.payload);return stored.fingerprint===fingerprint?json(stored.result):json({error:'Import ID already used for different counts.'},409)}
 const data=await env.DB.prepare("SELECT kind,payload FROM records WHERE owner=? AND kind IN ('inventory','stock')").bind(owner).all();
 const all=data.results.map(r=>({...JSON.parse(r.payload),id:JSON.parse(r.payload).clientId,kind:r.kind}));let plan;
 try{plan=inventoryCountPlan(d,all)}catch(err){return json({error:err.message},409)}
 const statements=[];const guard=(sql,...args)=>statements.push(env.DB.prepare(sql).bind(...args));
 // A failing guard aborts the entire D1 transaction, so a changed balance cannot leave a partial import.
 guard("SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM records WHERE id=?) THEN 1 ELSE json('stale-inventory-count') END",batchKey);
 for(const c of d.counts){
 if(c.itemId){guard(`SELECT CASE WHEN
 (SELECT CAST(ROUND(json_extract(payload,'$.opening')*1000) AS INTEGER) FROM records WHERE id=? AND owner=? AND kind='inventory')
 + COALESCE((SELECT SUM(json_extract(payload,'$.delta')) FROM records WHERE owner=? AND kind='stock' AND json_extract(payload,'$.itemId')=?),0)=?
 THEN 1 ELSE json('stale-inventory-count') END`,owner+':'+c.itemId,owner,owner,c.itemId,Math.round(c.expected*1000));}
 else{guard(`SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM records WHERE owner=? AND kind='inventory' AND json_extract(payload,'$.field')=? AND lower(trim(json_extract(payload,'$.title')))=lower(?) AND lower(trim(json_extract(payload,'$.unit')))=lower(?)) THEN 1 ELSE json('stale-inventory-count') END`,owner,c.field,c.title.trim(),c.unit.trim());}
 }
 const result={records:plan.records,summary:plan.summary};
 for(const r of plan.records)statements.push(env.DB.prepare('INSERT INTO records (id,owner,kind,payload) VALUES (?,?,?,?)').bind(owner+':'+r.id,owner,r.kind,JSON.stringify({...r,clientId:r.id})));
 statements.push(env.DB.prepare('INSERT INTO records (id,owner,kind,payload) VALUES (?,?,?,?)').bind(batchKey,owner,'inventoryBatch',JSON.stringify({fingerprint,result})));
 try{await env.DB.batch(statements)}catch(err){if(/json|constraint|unique/i.test(err.message))return json({error:'Stock changed while importing. Nothing was applied. Review the counts again.'},409);throw err}
 return json(result);
}
