// CI mail tests may use ephemeral loopback HTTP servers, never remote providers.
import net from 'node:net'
const connect=net.Socket.prototype.connect
net.Socket.prototype.connect=function(...args){
 const first=args[0]
 const options=Array.isArray(first)?first[0]:first
 const host=typeof options==='object'&&options!==null?options.host:typeof args[1]==='string'?args[1]:undefined
 if(!['127.0.0.1','::1','localhost'].includes(host))throw new Error('External network blocked in test')
 return connect.apply(this,args)
}
