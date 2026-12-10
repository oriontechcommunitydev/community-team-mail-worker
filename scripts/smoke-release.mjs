// Read-only smoke check, intentionally never invokes queue delivery routes.
const root=process.argv[2]
if(!root)throw Error('Usage: node scripts/smoke-release.mjs https://your-dashboard.example/')
const origin=new URL(root)
if(origin.protocol!=='https:'||origin.username||origin.password||root!==origin.origin+'/')throw Error('Use exact HTTPS origin with trailing slash')
for(const [path,expected,jsonKey] of [['health',200,'ok'],['ready',200,'ok'],['api/session',401,null],['api/queue',401,null],['api/settings',401,null],['api/logs',401,null]]){
 const response=await fetch(new URL(path,origin),{redirect:'error',signal:AbortSignal.timeout(30000)})
 if(response.status!==expected||!response.headers.get('content-type')?.includes('application/json'))throw Error(path+' unexpected response '+response.status)
 if(jsonKey&&(await response.json())[jsonKey]!==true)throw Error(path+' not ready')
 console.log(path,expected)
}
const logo=await fetch(new URL('branding/ttc-logo.jpg',origin),{redirect:'error',signal:AbortSignal.timeout(30000)})
if(!logo.ok||!logo.headers.get('content-type')?.includes('image/jpeg'))throw Error('Public logo unavailable')
const image=new Uint8Array(await logo.arrayBuffer())
if(image.length<4||image[0]!==255||image[1]!==216||image.at(-2)!==255||image.at(-1)!==217)throw Error('Invalid JPEG')
console.log('branding/ttc-logo.jpg',200)
