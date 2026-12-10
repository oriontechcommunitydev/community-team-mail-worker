import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {once} from 'node:events'
import type {SupabaseClient} from '@supabase/supabase-js'
import {createDashboardRouter} from '../routes/dashboard'
import {requireMailOperator} from '../lib/mailAuthorization'
import {isRetiredBrandSetting,brandingFromSettings,TTC_LOGO_URL} from '../../src/lib/templateEngine'

test('legacy cleanup preserves custom URL and unrelated settings; requires administrator',async()=>{
 const old='https://test.supabase.co/storage/v1/object/public/Orion%20Tech%20Community/orion-tech-community-logo/orionlogo.png'
 let current=old,writes=0
 const db={from:()=>{let key='',expected='';const chain={update:()=>chain,eq:(k:string,v:string)=>{if(k==='setting_key')key=v;else expected=v;return chain},select:async()=>{if(key==='sender_logo_url'&&current===expected){current='';writes++;return{data:[{setting_key:key}],error:null}}return{data:[],error:null}}};return chain}} as unknown as SupabaseClient
 const app=express();app.use('/api',requireMailOperator(async token=>({id:token,app_metadata:{mail_role:token}})),express.json(),createDashboardRouter(db))
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 try{
  const a=server.address();assert.ok(a&&typeof a!=='string')
  const call=(role:string,key:string,expected:string)=>fetch('http://127.0.0.1:'+a.port+'/api/settings/retired-brand/'+key,{method:'POST',headers:{Authorization:'Bearer '+role,'Content-Type':'application/json'},body:JSON.stringify({expected})})
  assert.equal((await call('operator','sender_logo_url',old)).status,403)
  assert.equal((await call('admin','enabled','true')).status,400)
  assert.equal((await call('admin','sender_logo_url','https://custom.example.invalid/logo.png')).status,400)
  current='https://custom.example.invalid/logo.png';assert.equal((await call('admin','sender_logo_url',old)).status,409);assert.equal(writes,0)
  current=old;assert.equal((await call('admin','sender_logo_url',old)).status,200);assert.equal(writes,1)
  assert.equal(brandingFromSettings({sender_name:'Turkish Tech Community',sender_logo_url:current}).sender_logo_url,TTC_LOGO_URL)
  assert.equal(isRetiredBrandSetting('sender_website','https://turkishtechcommunity.netlify.app/'),false)
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
})
