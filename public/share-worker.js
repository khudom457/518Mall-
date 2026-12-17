// Receive an audio attachment from the OS share sheet on the device.
const cacheName='518-incoming-voice-v1';
const prefix='/local-shared-voice/';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin===self.location.origin&&url.pathname==='/receive-voice'&&event.request.method==='POST'){
  event.respondWith(receive(event.request));
 }
});
async function receive(request){
 const destination=new URL('/',self.location.origin);
 try{
  const data=await request.formData();
  const file=data.get('voice');
  const message=data.get('message');
  const isText=!(file instanceof Blob&&file.size)&&typeof message==='string'&&message.trim().length>0&&message.length<=65536;
  if(!isText&&(!(file instanceof Blob)||!file.size||file.size>20*1024*1024||
     !(/^audio\//i.test(file.type)||/\.(?:aac|mp3|m4a|mp4|wav|webm|ogg|oga|opus|amr|caf)$/i.test(file.name||''))))throw Error();
  const cache=await caches.open(cacheName);
  const now=Date.now();
  for(const key of await cache.keys()){
   const stamp=Number(new URL(key.url).pathname.slice(prefix.length).split('-')[0]);
   if(!Number.isFinite(stamp)||now-stamp>600000)await cache.delete(key);
  }
  const id=now+'-'+crypto.randomUUID();
  await cache.put(prefix+id,new Response(isText?message:file,{headers:{'Content-Type':isText?'text/plain;charset=UTF-8':file.type||'application/octet-stream'}}));
  destination.searchParams.set(isText?'sharedMessage':'sharedVoice',id);
 }catch{destination.searchParams.set('shareError','1')}
 return Response.redirect(destination.href,303);
}
