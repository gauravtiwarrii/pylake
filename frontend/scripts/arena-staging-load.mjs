import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { browser, login, api, begin, solution } from './arena-staging-client.mjs';

// Explicitly bounded: two clients, one active job each, 30 public runs total.
const samples=[];
const contexts=[];
const started=Date.now();
const resourceSamples=[];
const command=promisify(execFile);
let sampling=false;
async function sampleResources(){
 if(sampling)return;
 sampling=true;
 try{
  const {stdout}=await command('docker',['stats','--no-stream','--format','{{json .}}','pylake-arena-staging-worker'],{timeout:10000});
  const row=JSON.parse(stdout.trim());
  resourceSamples.push({elapsed_ms:Date.now()-started,cpu:row.CPUPerc,memory:row.MemUsage,memory_percent:row.MemPerc,pids:row.PIDs});
 }catch{resourceSamples.push({elapsed_ms:Date.now()-started,error:'RESOURCE_SAMPLE_UNAVAILABLE'});}
 finally{sampling=false;}
}
await sampleResources();
const resourceTimer=setInterval(sampleResources,10000);
let clients=[];
try{
 clients=await Promise.allSettled(['learner','author'].map(async role=>{
  const {context,page}=await login(role);contexts.push(context);
  const attempt=await begin(page,solution);
  for(let i=0;i<15;i++){
   const queuedAt=Date.now();
   const queued=await api(page,'attempts/'+attempt.id+'/jobs','POST',{mode:'run',revision:attempt.revision,request_key:crypto.randomUUID()});
   const admissionMs=Date.now()-queuedAt;
   assert.equal(queued.status,202);
   let firstActiveMs=null,job;
   while(Date.now()-queuedAt<180000){
    const r=await api(page,'jobs/'+queued.data.id);assert.equal(r.status,200);job=r.data;
    if(firstActiveMs===null&&job.status!=='QUEUED') firstActiveMs=Date.now()-queuedAt;
    if(!['QUEUED','STARTING','RUNNING','EVALUATING'].includes(job.status)) break;
    await new Promise(resolve=>setTimeout(resolve,1000));
   }
   samples.push({role,admission_ms:admissionMs,queue_observed_upper_bound_ms:firstActiveMs,total_ms:Date.now()-queuedAt,execution_ms:job.result?.runtime_ms??null,status:job.status});
   assert.equal(job.status,'COMPLETED',job.error_code??'Execution deadline exceeded');
   assert.deepEqual(job.result.columns,['customer_id','order_count','total_spend']);
   console.log(JSON.stringify({completed:samples.length,total:30,status:job.status}));
  }
 }));
 assert.equal(clients.filter(result=>result.status==='rejected').length,0,'One or more load clients failed; inspect the result report.');
}finally{
 clearInterval(resourceTimer);
 const durationMs=Date.now()-started;
 const percentile=(values,p)=>{const sorted=values.filter(v=>v!==null).sort((a,b)=>a-b);return sorted[Math.ceil(sorted.length*p)-1]??null;};
 const metrics={jobs:samples.length,concurrent_clients:2,duration_ms:durationMs,throughput_jobs_per_minute:samples.length/(durationMs/60000),failures:samples.filter(s=>s.status!=='COMPLETED').length,percentiles:{}};
 for(const key of ['admission_ms','queue_observed_upper_bound_ms','execution_ms','total_ms']) metrics.percentiles[key]={p50:percentile(samples.map(s=>s[key]),.5),p95:percentile(samples.map(s=>s[key]),.95),p99:percentile(samples.map(s=>s[key]),.99)};
 metrics.client_failures=clients.filter(result=>result.status==='rejected').length;
 metrics.complete=samples.length===30&&metrics.failures===0&&metrics.client_failures===0;
 fs.writeFileSync('.test-tmp/staging-load-results.json',JSON.stringify({metrics,samples,resourceSamples},null,2));
 console.log(JSON.stringify(metrics));
 await Promise.all(contexts.map(context=>context.close()));await browser.close();
}
