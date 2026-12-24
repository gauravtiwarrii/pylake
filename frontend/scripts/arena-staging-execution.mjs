import fs from 'node:fs';
import assert from 'node:assert/strict';
import { browser, login, api, waitJob, begin, solution } from './arena-staging-client.mjs';
const origin='https://staging-pylake.hellogaurav.me';
const report=[];
let learnerJob;
try{
 const {context,page}=await login('learner');
 const catalog=await api(page,'missions');assert.equal(catalog.data.execution.enabled,true);
 const attempt=await begin(page,solution);
 await page.goto(origin+'/arena/missions/customer-retention-sql',{waitUntil:'networkidle'});
 for(const [label,mode] of [['Run code','run'],['Run tests','tests'],['Submit solution','submit']]){
  const responsePromise=page.waitForResponse(r=>r.url().endsWith('/jobs')&&r.request().method()==='POST');
  await page.getByRole('button',{name:label,exact:true}).click();
  const response=await responsePromise;assert.equal(response.status(),202);
  const queued=await response.json();learnerJob=queued.id;
  const job=await waitJob(page,queued.id);
  assert.equal(job.status,'COMPLETED',job.error_code??'Execution did not complete');
  assert.deepEqual(job.result.columns,['customer_id','order_count','total_spend']);
  if(mode!=='run') assert.equal(job.result.passed,true);
  if(mode==='submit'){
   assert.equal(job.result.score,100);
   const request=response.request().postDataJSON();
   const replay=await api(page,'attempts/'+attempt.id+'/jobs','POST',request);
   assert.equal(replay.data.id,queued.id);
  }
  await page.getByText(job.result.feedback,{exact:true}).waitFor({timeout:20000});
  report.push({case:mode,status:job.status,passed:job.result.passed,score:job.result.score,elapsed_ms:job.elapsed_ms,ui_feedback:true});
 }
 const history=await api(page,'attempts/'+attempt.id+'/submissions');assert.equal(history.data.submissions.length,1);
 const dashboard=await api(page,'dashboard');assert.ok(dashboard.data.xp>=120);
 report.push({case:'immutable-submission-and-xp',submission_count:1,xp:dashboard.data.xp});
 await page.screenshot({path:'.test-tmp/staging-execution-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'.test-tmp/staging-execution-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 for(const [name,sql] of [['incorrect','SELECT 1'],['syntax','SELEC 1'],['empty','']]){
  const draft=await begin(page,sql);
  const queued=await api(page,'attempts/'+draft.id+'/jobs','POST',{mode:'submit',revision:draft.revision,request_key:crypto.randomUUID()});assert.equal(queued.status,202);
  const job=await waitJob(page,queued.data.id);assert.equal(job.status,'COMPLETED');assert.equal(job.result.passed,false);assert.equal(job.result.score,0);
  report.push({case:name,status:job.status,score:job.result.score,elapsed_ms:job.elapsed_ms});
 }
 const draft=await begin(page,solution);
 const queued=await api(page,'attempts/'+draft.id+'/jobs','POST',{mode:'run',revision:draft.revision,request_key:crypto.randomUUID()});assert.equal(queued.status,202);
 const cancelled=await api(page,'jobs/'+queued.data.id+'/cancel','POST');assert.equal(cancelled.status,200);
 const terminal=await waitJob(page,queued.data.id);assert.equal(terminal.status,'CANCELLED');report.push({case:'cancellation',status:terminal.status});
 assert.equal((await api(page,'attempts/'+draft.id+'/submit','POST',{revision:draft.revision})).status,503);
 await context.close();
 for(const role of ['author','admin']){
  const {context,page}=await login(role);
  assert.equal((await api(page,'jobs/'+learnerJob)).status,404);
  assert.equal((await api(page,'authoring/drafts')).status,200);
  report.push({case:'cross-owner-job',role,status:404});await context.close();
 }
 fs.writeFileSync('.test-tmp/staging-execution-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{await browser.close();}
