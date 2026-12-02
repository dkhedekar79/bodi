// Smoke-test apps-script.gs logic with minimal mocks of the Apps Script services.
const fs=require('fs'),vm=require('vm');
function mkSheet(initial){let rows=initial.map(r=>r.slice());return{rows,getLastRow:()=>rows.length,getLastColumn:()=>rows.reduce((m,r)=>Math.max(m,r.length),0),getName:()=>'Users',setName(){return this},appendRow(r){rows.push(r.slice())},setFrozenRows(){},
 getRange(r,c,nr=1,nc=1){return{getValues:()=>{const o=[];for(let i=0;i<nr;i++){const row=[];for(let j=0;j<nc;j++)row.push((rows[r-1+i]||[])[c-1+j]??'');o.push(row)}return o},setValue(v){rows[r-1]=rows[r-1]||[];rows[r-1][c-1]=v},setValues(vs){vs.forEach((v,i)=>{rows[r-1+i]=v.slice()})}}},
 getDataRange:()=>({getValues:()=>rows.map(r=>r.slice())})}}
const sheets={};let props={ADMIN_TOKEN:'sekret'};const cache={};
const ctx={Date,Math,JSON,String,Number,Array,Object,RegExp,console,
 SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:n=>sheets[n]||null,getSheets:()=>[{getLastRow:()=>1,getName:()=>'Other'}],insertSheet:n=>sheets[n]=mkSheet([])})},
 CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>{cache[k]=String(v)}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null})},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 ContentService:{MimeType:{JSON:'json',CSV:'csv'},createTextOutput:t=>({text:t,setMimeType(m){this.mime=m;return this}})}};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','bodi-site','apps-script.gs')+'','utf8')+';this.api={doPost,doGet,USER_COLUMNS,EVENT_COLUMNS};',ctx);
const {doPost,doGet}=ctx.api;const post=p=>JSON.parse(doPost({parameter:p}).text);const get=p=>doGet({parameter:p});
const assert=require('assert');
// An OLD sheet without the pilot column
sheets.Users=mkSheet([['email','name','plan','code','ref','referrals','struggle','want','adhd','use','stake','utm_source','utm_medium','utm_campaign','referrer','survey_done','created','updated']]);
sheets.Events=mkSheet([['received','stage','plan','email','name','struggle','want','adhd','use','stake','code','ref','utm_source','utm_medium','utm_campaign','referrer','at']]);
let r=post({stage:'email',plan:'founding',email:'a@x.com',name:'Ann',code:'aaaa11',utm_source:'reddit',utm_campaign:'r-adhd',ref:'zzzz99'});assert(r.ok,JSON.stringify(r));
post({stage:'complete',plan:'founding',email:'a@x.com',name:'Ann',adhd:'Diagnosed',use:'School',code:'aaaa11',pilot:'yes'});
post({stage:'email',plan:'lifetime',email:'b@x.com',name:'Bo',code:'bbbb22'});
post({stage:'complete',plan:'lifetime',email:'b@x.com',pilot:'no',code:'bbbb22'});
post({stage:'email',plan:'lifetime',email:'c@x.com',name:'=cmd()',code:'cccc33'});
post({stage:'complete',plan:'lifetime',email:'c@x.com',pilot:'yes',code:'cccc33'});
const hdr=sheets.Users.rows[0];assert(hdr.includes('pilot'),'pilot column added to old header: '+hdr);
const c=JSON.parse(get({action:'counts'}).text);assert.deepStrictEqual([c.ok,c.founding,c.lifetime],[true,1,2]);
let csv=get({action:'pilot',token:'sekret'});assert.strictEqual(csv.mime,'csv');
const lines=csv.text.trim().split('\n');assert.strictEqual(lines.length,3,csv.text);assert(lines[1].includes('a@x.com')&&lines[2].includes('c@x.com')&&!csv.text.includes('b@x.com'));
assert(csv.text.includes('\'=cmd()'),'formula-injection guard kept in CSV');
assert.strictEqual(JSON.parse(get({action:'pilot',token:'nope'}).text).error,'forbidden');
props={};assert.strictEqual(JSON.parse(get({action:'pilot',token:''}).text).error,'forbidden');assert.strictEqual(JSON.parse(get({action:'pilot',token:'undefined'}).text).error,'forbidden');
props={ADMIN_TOKEN:'sekret'};
for(let i=0;i<12;i++)get({action:'pilot',token:'bad'+i});assert.strictEqual(JSON.parse(get({action:'pilot',token:'sekret'}).text).error,'forbidden','locked after 10 wrong guesses');
// events rows align to the sheet's own header
const ev=sheets.Events.rows[1];assert.strictEqual(ev[3],'a@x.com');assert.strictEqual(ev[12],'reddit');
// referral credited
console.log('apps-script smoke test: all passed');
