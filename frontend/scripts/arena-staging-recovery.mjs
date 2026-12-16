import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { browser, login, api, waitJob, begin } from './arena-staging-client.mjs';

const worker='pylake-arena-staging-worker';
const sql='SELECT SUM(SIN('+Array.from({length:10},(_,i)=>'o'+i+'.amount').join('+')+')) AS total FROM '+Array.from({length:10},(_,i)=>'orders o'+i).join(' CROSS JOIN ');
let killed=false;
try{
 const {page}=await login('learner');
 const draft=await begin(page,sql);
 const queued=await api(page,'attempts/'+draft.id+'/jobs','POST',{mode:'run',revision:draft.revision,request_key:crypto.randomUUID()});assert.equal(queued.status,202);
 const started=Date.now();
 while(true){
  const job=await api(page,'jobs/'+queued.data.id);assert.equal(job.status,200);
  if(job.data.status==='RUNNING') break;
  assert.ok(['QUEUED','STARTING'].includes(job.data.status),'Job finished before interruption');
  assert.ok(Date.now()-started<60000,'Claim deadline');
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 execFileSync('docker',['kill','--signal=KILL',worker],{stdio:'pipe'});killed=true;
 execFileSync('docker',['start',worker],{stdio:'pipe'});killed=false;
 const final=await waitJob(page,queued.data.id);
 assert.equal(final.status,'TIMED_OUT',final.error_code??'Expected actual SQL timeout after recovery');
 const evidence=JSON.parse(execFileSync('docker',['exec',worker,'python','-c',"import json;from uuid import UUID;from app.core.db import SessionLocal;from app.arena.models import ArenaEvaluationJob as J,ArenaSubmission as S;db=SessionLocal();j=db.get(J,UUID('"+queued.data.id+"'));print(json.dumps({'tries':j.tries,'submissions':db.query(S).filter_by(attempt_id=j.attempt_id,revision=j.revision).count(),'status':j.status}));db.close()"],{encoding:'utf8'}));
 assert.equal(evidence.tries,2);assert.equal(evidence.submissions,0);
 const report={worker_sigkill:true,restarted:true,lease_reclaimed:true,...evidence,elapsed_ms:Date.now()-started};
 fs.writeFileSync('.test-tmp/staging-recovery-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{
 if(killed) execFileSync('docker',['start',worker],{stdio:'pipe'});
 await browser.close();
}
