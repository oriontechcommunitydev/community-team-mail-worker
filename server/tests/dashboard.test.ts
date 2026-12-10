import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createDashboardRouter, publicSettings } from '../routes/dashboard'
import { requireMailOperator } from '../lib/mailAuthorization'

test('settings projection excludes provider and unknown secret values',()=>{
  const data=publicSettings([{setting_key:'brevo_api_key',setting_value:'mock-secret'},{setting_key:'sender_name',setting_value:'Test'},{setting_key:'other_secret',setting_value:'mock-other'}])
  assert.equal(data.sender_name,'Test')
  assert.equal(JSON.stringify(data).includes('mock-secret'),false)
  assert.equal(JSON.stringify(data).includes('mock-other'),false)
})
test('dashboard rejects unauthorized reads and writes; provider credentials are not writable and outages are explicit',async()=>{
  let reads=0,writes=0,down=false
  const db={from:(_table:string)=>{
    reads++
    const chain={
      select:()=>chain,in:()=>chain,eq:()=>chain,not:()=>chain,neq:()=>chain,
      maybeSingle:async()=>({data:down?null:{setting_key:'brevo_api_key'},error:down?{message:'mock-private-error'}:null}),
      upsert:async()=>{writes++;return{error:null}},
      then:(resolve:(v:unknown)=>unknown)=>resolve({data:[{setting_key:'sender_name',setting_value:'Test'},{setting_key:'brevo_api_key',setting_value:'mock-secret'}],error:down?{message:'mock-private-error'}:null}),
    }
    return chain
  }} as unknown as SupabaseClient
  const app=express()
  app.use('/api',requireMailOperator(async token=>({id:token,app_metadata:{mail_role:token}})))
  app.use(express.json())
  app.use('/api',createDashboardRouter(db))
  const server=app.listen(0,'127.0.0.1');await once(server,'listening')
  try{
    const addr=server.address();assert.ok(addr&&typeof addr!=='string')
    const root='http://127.0.0.1:'+addr.port+'/api'
    const get=(role?:string)=>fetch(root+'/settings',{headers:role?{Authorization:'Bearer '+role}:{}})
    const patch=(role:string,key:string,value:string)=>fetch(root+'/settings/'+key,{method:'PATCH',headers:{Authorization:'Bearer '+role,'Content-Type':'application/json'},body:JSON.stringify({value})})
    assert.equal((await get()).status,401);assert.equal((await get('member')).status,403);assert.equal(reads,0)
    const result=await get('operator');assert.equal(result.status,200)
    const body=await result.json();assert.equal(body.brevo_configured,true);assert.equal(body.can_edit,false);assert.equal(JSON.stringify(body).includes('mock-secret'),false)
    assert.equal((await patch('operator','enabled','true')).status,403);assert.equal(writes,0)
    assert.equal((await patch('admin','unexpected','x')).status,400)
    assert.equal((await patch('admin','retry_limit','99')).status,400)
    assert.equal((await patch('admin','brevo_api_key','mock-value-'.repeat(3))).status,400)
    assert.equal((await patch('admin','sender_website','javascript:alert(1)')).status,400)
    assert.equal((await patch('admin','sender_website','https://name:pass@example.invalid')).status,400)
    assert.equal((await patch('admin','sender_name','bad\nvalue')).status,400)
    assert.equal(writes,0)
    const saved=await patch('admin','enabled','false');assert.equal(saved.status,200);assert.deepEqual(await saved.json(),{success:true});assert.equal(writes,1)
    const auth={Authorization:'Bearer admin'}
    for (const query of ['page=0','page=1&page=2','limit=101','status=unknown']) {
      assert.equal((await fetch(root+'/queue?'+query,{headers:auth})).status,400)
    }
    down=true;const unavailable=await get('admin');assert.equal(unavailable.status,503);const error=await unavailable.json();assert.equal(error.code,'DATABASE_UNAVAILABLE');assert.equal(JSON.stringify(error).includes('mock-private-error'),false)
  }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
})

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
test('browser source contains no direct Supabase table calls', async()=>{
  async function walk(dir:string):Promise<string[]>{const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(e=>e.isDirectory()?walk(join(dir,e.name)):Promise.resolve([join(dir,e.name)])))).flat()}
  for(const file of (await walk('src')).filter(f=>/\.tsx?$/.test(f))){const source=await readFile(file,'utf8');assert.doesNotMatch(source,/supabase\s*\.\s*from\s*\(/,file)}
})

test('log list returns explicit empty, authorized data and failures without exposing raw audit payloads',async()=>{
 let mode='data',reads=0
 const db={from:(table:string)=>{
  reads++
  const result=()=>mode==='down'?{data:null,count:null,error:{message:'private provider payload'}}:mode==='missing-count'?{data:[],count:null,error:null}:table==='email_send_logs'?{data:mode==='empty'?[]:[{id:1,queue_id:2,recipient_email:'synthetic@example.invalid',template_code:'portal_task_assigned',event_type:'sent',event_data:{secret:'private-token',attempt:1},created_at:'2026-12-10T12:00:00Z'}],count:mode==='empty'?0:1,error:null}:table==='email_queue'?{data:[{id:2,recipient_name:'Fixture',recipient_email:'synthetic@example.invalid'}],error:null}:{data:[],error:null}
  const chain={select:()=>chain,is:()=>chain,in:()=>chain,order:()=>chain,range:async()=>result(),then:(resolve:(v:unknown)=>unknown)=>resolve(result())}
  return chain
 }} as unknown as SupabaseClient
 const app=express();app.use('/api',requireMailOperator(async token=>({id:token,app_metadata:{mail_role:token}})),createDashboardRouter(db))
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 try{
  const a=server.address();assert.ok(a&&typeof a!=='string')
  const request=(query='',role='admin')=>fetch('http://127.0.0.1:'+a.port+'/api/logs'+query,{headers:{Authorization:'Bearer '+role}})
  assert.equal((await request('','member')).status,403);assert.equal(reads,0)
  for(const invalid of ['?page=0','?page=1&page=2','?page=1e2','?page=100001'])assert.equal((await request(invalid)).status,400)
  const success=await request();assert.equal(success.status,200);const data=await success.json()
  assert.equal(data.total,1);assert.equal(data.data[0].recipient_name,'Fixture');assert.equal(data.data[0].template_display_name,'Task Assignment');assert.deepEqual(data.data[0].event_data,{attempt:1})
  mode='empty';assert.deepEqual(await(await request()).json(),{success:true,total:0,data:[]})
  mode='missing-count';assert.equal((await request()).status,503)
  mode='down';const fail=await request();assert.equal(fail.status,503);assert.ok(!(await fail.text()).includes('private provider payload'))
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
})
