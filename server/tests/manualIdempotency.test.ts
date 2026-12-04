import {test} from 'node:test'
import assert from 'node:assert/strict'
import {executeOnce,queueKey,payloadHash,validRequestKey,type Identity,type Receipt,type RequestStore} from '../lib/manualIdempotency'
import {deliveryState,retryDelayMs,safeDeliveryReason} from '../lib/deliveryState'
function fixture(){
 let row:Receipt|null=null
 const store:RequestStore={
   async reserve(id){if(row)return false;row={state:'processing',operation:id.operation,payload_hash:id.payload_hash,response:null,http_status:null};return true},
   async get(){return row},
   async checkpoint(){},
   async finish(_id,reply,review){if(!row)throw Error('missing');row={...row,state:review?'review':'completed',response:reply.body,http_status:reply.status}}
 }
 const id:Identity={operator_id:'operator',request_key:'12345678-1234-4234-8234-123456789abc',operation:'send',payload_hash:payloadHash({subject:'test'})}
 return {store,id}
}
test('concurrent and replayed manual requests deliver only once',async()=>{
 const {store,id}=fixture();let sends=0
 const action=async()=>{sends++;await new Promise(r=>setTimeout(r,10));return{status:200,body:{success:true}}}
 const [a,b]=await Promise.all([executeOnce(store,id,action),executeOnce(store,id,action)])
 assert.deepEqual([a.status,b.status].sort(),[200,409])
 assert.equal((await executeOnce(store,id,action)).status,200);assert.equal(sends,1)
 assert.equal((await executeOnce(store,{...id,operation:'enqueue'},action)).status,409)
 assert.equal((await executeOnce(store,{...id,payload_hash:'different'},action)).status,409);assert.equal(sends,1)
})
test('ambiguous delivery or persistence failure never releases reservation',async()=>{
 const {store,id}=fixture();let sends=0
 const action=async()=>{sends++;throw Error('unknown')}
 assert.equal((await executeOnce(store,id,action)).status,409)
 assert.equal((await executeOnce(store,id,action)).status,409);assert.equal(sends,1)
 const f=fixture();f.store.finish=async()=>{throw Error('write failed')}
 const accepted=async()=>{sends++;return{status:200,body:{success:true}}}
 await executeOnce(f.store,f.id,accepted);await executeOnce(f.store,f.id,accepted);assert.equal(sends,2)
})
test('queue key is stable per logical recipient and scoped to operator',()=>{
 const {id}=fixture();assert.ok(validRequestKey(id.request_key));assert.equal(validRequestKey('bad'),false)
 assert.equal(queueKey(id,'TEST@example.com'),queueKey(id,'test@example.com'))
 assert.notEqual(queueKey(id,'test@example.com'),queueKey({...id,operator_id:'other'},'test@example.com'))
})
test('review deadline is not a retry; backoff bounded and error strings sanitized',()=>{
 const now=Date.now(),row={status:'pending',attempt_count:1,delivery_claimed_at:new Date(now-360000).toISOString()}
 assert.equal(deliveryState(row,now),'review');assert.equal(deliveryState({...row,delivery_claimed_at:new Date(now).toISOString()},now),'processing')
 assert.equal(deliveryState({...row,delivery_claimed_at:null,next_attempt_at:new Date(now+60000).toISOString()},now),'retry_wait')
 assert.equal(retryDelayMs(1),60000);assert.equal(retryDelayMs(2),120000);assert.equal(retryDelayMs(50),3600000)
 assert.notEqual(safeDeliveryReason('secret-value'),'secret-value')
})

test('review outcome remains locked even when a provider reply exists',async()=>{
 const {store,id}=fixture();let calls=0
 const action=async()=>{calls++;return{status:200,body:{success:false},review:true}}
 assert.equal((await executeOnce(store,id,action)).status,409)
 assert.equal((await executeOnce(store,id,action)).status,409);assert.equal(calls,1)
})
