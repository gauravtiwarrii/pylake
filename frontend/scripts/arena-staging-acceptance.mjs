import { chromium } from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const origin=process.env.ARENA_STAGING_URL ?? 'https://staging-pylake.hellogaurav.me';
assert.equal(new URL(origin).hostname, 'staging-pylake.hellogaurav.me', 'This test mutates dedicated staging accounts only');
const secret=process.env.CLERK_SECRET_KEY;
if (!secret?.startsWith('sk_test_')) throw new Error('Only Clerk test authentication is permitted');
const users=JSON.parse(fs.readFileSync(process.env.ARENA_TEST_ACCOUNTS_FILE ?? '../backend/.test-tmp/staging-users.json','utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true});
fs.mkdirSync('.test-tmp',{recursive:true});
const reports=[];
let learnerAttemptId=null;
try {
 for(const [role,user] of Object.entries(users)) {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage();
  await page.goto(origin+'/arena',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.Clerk?.loaded,{timeout:30000});
  const response=await fetch('https://api.clerk.com/v1/sign_in_tokens',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({user_id:user.id,expires_in_seconds:120})});
  if(!response.ok) throw new Error('Test sign-in token request failed '+response.status);
  const {token}=await response.json();
  await page.evaluate(async({ticket,organization})=>{
   const attempt=await window.Clerk.client.signIn.create({strategy:'ticket',ticket});
   if(attempt.status!=='complete') throw new Error('Clerk sign-in incomplete');
   await window.Clerk.setActive({session:attempt.createdSessionId,organization});
  },{ticket:token,organization:user.organization});
  await page.goto(origin+'/arena',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.Clerk?.session,{timeout:30000});
  const result=await page.evaluate(async({role,otherAttempt})=>{
   const token=await window.Clerk.session.getToken({skipCache:true});
   const get=async(path)=>{const r=await fetch('/api/v1/arena/'+path,{headers:{Authorization:'Bearer '+token}});return {status:r.status,data:await r.json()};};
   const missions=await get('missions');const authors=await get('authoring/drafts');
   const request=async(path,method,body)=>{const r=await fetch('/api/v1/arena/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
   const checks={};
   if(role==='learner' && missions.status===200){
    const api=async(path,options={})=>fetch('/api/v1/'+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers}});
    const created=await api('workspaces',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Staging storage acceptance',slug:'arena-storage-'+crypto.randomUUID()})});
    checks.storageWorkspaceStatus=created.status;
    if(created.status===201){
     const workspace=await created.json();
     let datasetId;
     try {
      const form=new FormData();form.append('file',new Blob(['id,value\n1,staging-only\n'],{type:'text/csv'}),'synthetic.csv');
      const uploaded=await api('workspaces/'+workspace.id+'/datasets/upload',{method:'POST',body:form});
      checks.storageUploadStatus=uploaded.status;
      if(uploaded.status===201){
       const dataset=await uploaded.json();datasetId=dataset.id;
       checks.storageIngestion=dataset.ingestion_status;
       const downloaded=await api('workspaces/'+workspace.id+'/datasets/'+datasetId+'/download');
       checks.storageDownloadStatus=downloaded.status;
       checks.storageContentMatches=(await downloaded.text())==='id,value\n1,staging-only\n';
      }
     } finally {
      if(datasetId) checks.storageDeleteStatus=(await api('workspaces/'+workspace.id+'/datasets/'+datasetId,{method:'DELETE'})).status;
      checks.storageWorkspaceDeleteStatus=(await api('workspaces/'+workspace.id,{method:'DELETE'})).status;
     }
    }
    const mission=missions.data.missions.find(m=>m.slug==='customer-retention-sql');
    const started=await request('attempts','POST',{mission_slug:mission.slug,idempotency_key:crypto.randomUUID()});
    checks.startStatus=started.status;
    if(started.status<300){
     const id=started.data.id;checks.attemptId=id;
     const saved=await request('attempts/'+id,'PATCH',{revision:started.data.revision,sql:'SELECT 1 AS staging_probe'});
     checks.saveStatus=saved.status;
     checks.restored=(await get('attempts/'+id)).data.sql==='SELECT 1 AS staging_probe';
     const job=await request('attempts/'+id+'/jobs','POST',{mode:'run',revision:saved.data.revision,request_key:crypto.randomUUID()});
     checks.executionGateStatus=job.status;
     checks.submissionGateStatus=(await request('attempts/'+id+'/submit','POST',{revision:saved.data.revision})).status;
     checks.xp=(await get('dashboard')).data.xp;
    }
   }
   if(otherAttempt) checks.otherOwnerStatus=(await get('attempts/'+otherAttempt)).status;
   const banned=['reference_sql','reference_config','reference_plan','protected_cases','grading_asset_sha256','evaluation_seed'];
   const hasPrivateKey=value=>{
    if(!value || typeof value!=='object') return false;
    return Object.entries(value).some(([key,child])=>banned.includes(key)||hasPrivateKey(child));
   };
   const leaked=hasPrivateKey(missions.data);
   return {missionsStatus:missions.status,missionCount:missions.data.missions?.length,executionEnabled:missions.data.execution?.enabled,authorStatus:authors.status,leaked:!!leaked,...checks};
  },{role,otherAttempt:learnerAttemptId});
  if(role==='learner') learnerAttemptId=result.attemptId;
  delete result.attemptId;
  reports.push({role,...result});
  await page.getByRole('heading',{name:'Missions',exact:true}).waitFor({timeout:20000});
  await page.screenshot({path:'.test-tmp/staging-'+role+'-desktop.png',fullPage:true});
  if(role==='learner'){
   await page.setViewportSize({width:390,height:844});
   await page.screenshot({path:'.test-tmp/staging-learner-mobile.png',fullPage:true});
   reports.push({viewport:'mobile',overflow:await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth)});
   await page.goto(origin+'/arena/missions/customer-retention-sql',{waitUntil:'networkidle'});
   await page.getByRole('link',{name:'All missions',exact:true}).waitFor();
   await page.screenshot({path:'.test-tmp/staging-learner-mobile-workbench.png',fullPage:true});
   const clipped=await page.getByRole('button',{name:'Submit solution',exact:true}).evaluate(el=>el.getBoundingClientRect().right>window.innerWidth);
   reports.push({viewport:'mobile-workbench',clippedAction:clipped});
  }
  await context.close();
 }
 fs.writeFileSync('.test-tmp/staging-smoke-results.json',JSON.stringify(reports,null,2));
 console.log(JSON.stringify(reports));
 for(const r of reports){
  if(r.role){assert.equal(r.missionsStatus,200);assert.equal(r.missionCount,102);assert.equal(r.leaked,false);assert.equal(r.executionEnabled,false);assert.equal(r.authorStatus,r.role==='learner'?403:200);}
  if(r.role==='learner'){assert.equal(r.startStatus,201);assert.equal(r.saveStatus,200);assert.equal(r.restored,true);assert.equal(r.executionGateStatus,503);assert.equal(r.submissionGateStatus,503);assert.equal(r.xp,0);}
  if(r.role==='learner'){assert.equal(r.storageWorkspaceStatus,201);assert.equal(r.storageUploadStatus,201);assert.equal(r.storageIngestion,'COMPLETED');assert.equal(r.storageDownloadStatus,200);assert.equal(r.storageContentMatches,true);assert.equal(r.storageDeleteStatus,204);assert.equal(r.storageWorkspaceDeleteStatus,204);}
  if(r.otherOwnerStatus) assert.equal(r.otherOwnerStatus,404);
  if(r.viewport==='mobile') assert.equal(r.overflow,false);
  if(r.viewport==='mobile-workbench') assert.equal(r.clippedAction,false);
 }
} finally {await browser.close();}
