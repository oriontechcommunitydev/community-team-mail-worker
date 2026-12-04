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
