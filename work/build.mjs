import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
const html=readFileSync('work/page.html','utf8').replace(/\/\/ Inventory balances[\s\S]*?(?=function render\(\))/,()=>['work/inventory-client.js','work/inventory-counts-core.js','work/inventory-counts-ui.js','work/inventory-metadata.js','work/inventory-report-core.js','work/inventory-report-ui.js'].map(p=>readFileSync(p,'utf8')).join('\n')+'\n').replace(/\/\* CALENDAR_MODULE_START \*\/[\s\S]*?\/\* CALENDAR_MODULE_END \*\//,()=> '/* CALENDAR_MODULE_START */\n'+['work/calendar-core.js','work/calendar-ui.js'].map(p=>readFileSync(p,'utf8')).join('\n')+'\n/* CALENDAR_MODULE_END */');
const api=['work/calendar-core.js','worker/calendar-api.js','work/inventory-metadata.js','work/inventory-counts-core.js','worker/inventory-counts.js','worker/api.js'].map(p=>readFileSync(p,'utf8')).join('\n');
writeFileSync('worker/index.js','const HTML='+JSON.stringify(html)+';\nconst APP_RELEASE=\"phase1-20261211-r2\";\n'+api);
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
copyFileSync('worker/index.js','dist/server/index.js');copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
