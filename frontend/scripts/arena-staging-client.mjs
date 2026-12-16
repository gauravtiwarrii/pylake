import { chromium } from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const origin='https://staging-pylake.hellogaurav.me';
const secret=process.env.CLERK_SECRET_KEY;
assert.ok(secret?.startsWith('sk_test_'));
const users=JSON.parse(fs.readFileSync('../backend/.test-tmp/staging-users.json','utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true});
const solution="SELECT customer_id, COUNT(*) AS order_count, SUM(amount) AS total_spend FROM orders WHERE status='completed' GROUP BY customer_id HAVING COUNT(*) >= 2 ORDER BY total_spend DESC, customer_id ASC";
async function login(role){
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();await page.goto(origin+'/arena');
 await page.waitForFunction(()=>window.Clerk?.loaded);
 const response=await fetch('https://api.clerk.com/v1/sign_in_tokens',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({user_id:users[role].id,expires_in_seconds:120})});
 assert.equal(response.status,200);
 const {token}=await response.json();
 await page.evaluate(async({ticket,organization})=>{
  const attempt=await window.Clerk.client.signIn.create({strategy:'ticket',ticket});
  if(attempt.status!=='complete') throw Error('Incomplete Clerk session');
  await window.Clerk.setActive({session:attempt.createdSessionId,organization});
 },{ticket:token,organization:users[role].organization});
 return {context,page};
}
async function api(page,path,method='GET',body){
 return page.evaluate(async({path,method,body})=>{
  const token=await window.Clerk.session.getToken();
  const response=await fetch('/api/v1/arena/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
 },{path,method,body});
}
async function waitJob(page,id){
 const started=Date.now();
 while(Date.now()-started<150000){
  const r=await api(page,'jobs/'+id);assert.equal(r.status,200);
  if(!['QUEUED','STARTING','RUNNING','EVALUATING'].includes(r.data.status)) return {...r.data,elapsed_ms:Date.now()-started};
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 throw Error('Worker completion deadline exceeded');
}
async function begin(page,sql){
 const r=await api(page,'attempts','POST',{mission_slug:'customer-retention-sql',idempotency_key:crypto.randomUUID()});assert.equal(r.status,201);
 const saved=await api(page,'attempts/'+r.data.id,'PATCH',{revision:r.data.revision,sql});assert.equal(saved.status,200);
 return saved.data;
}

export { browser, login, api, waitJob, begin, solution };
