const adminEntry='/shop-management';
const adminSettings='/shop-settings';
const ownerEmail='owner@example.invalid';
const now=()=>Math.floor(Date.now()/1000);
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function verifier(password,salt){
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:new TextEncoder().encode(salt)},k,256));
}
const cookie=(v,ttl)=>'__Host-mall='+v+'; Secure; HttpOnly; SameSite=None; Path=/; Max-Age='+ttl;
function reply(body,status=200,type='application/json',extra={}){
 return new Response(type==='application/json'?JSON.stringify(body):body,{status,headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...extra}});
}
const fail=(status,message)=>reply({error:message},status);
const invalid=()=>fail(403,'សិទ្ធិចូលប្រើមិនត្រឹមត្រូវ ឬតំណត្រូវបានបិទ។');
const emailOf=value=>String(value||'').trim().toLowerCase();
async function issue(sql,principal,kind){
 const raw=secret(),ttl=kind==='admin'?43200:604800;
 await sql('INSERT INTO mall_session(digest,principal,kind,expires,seen) VALUES(?,?,?,?,?)',await digest(raw),principal,kind,now()+ttl,now()).run();
 return reply({kind},200,'application/json',{'Set-Cookie':cookie(raw,ttl)});
}
async function handle(request,env){
 const url=new URL(request.url),post=request.method==='POST';let path=url.pathname;
 if(!['GET','HEAD','POST'].includes(request.method))return fail(405,'Method unavailable');
 if(post&&request.headers.get('Origin')!==url.origin)return invalid();
 const requested=url.searchParams.get('lang')||(request.headers.get('Cookie')||'').match(/(?:^|;\s*)mall_lang=(km|en|zh)(?:;|$)/)?.[1];
 const language=['en','zh','km'].includes(requested)?requested:'km';
 function localized(markup){
  const picker=`<select style="width:auto;margin-inline-start:auto" aria-label="Language" onchange="document.cookie='mall_lang='+this.value+';Path=/;Max-Age=31536000;SameSite=None;Secure';const u=new URL(location.href);u.searchParams.set('lang',this.value);location.replace(u)">`+
   [['km','ខ្មែរ'],['en','English'],['zh','简体中文']].map(([v,t])=>'<option value="'+v+'"'+(v===language?' selected':'')+'>'+t+'</option>').join('')+'</select>';
  return markup.replace('<!--LANG_PICKER-->',picker);
 }
 const sql=(q,...args)=>env.DB.prepare(q).bind(...args);
 const token=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-mall=([a-f0-9]{64})(?:;|$)/)?.[1];
 const mobileHint=request.headers.get('Sec-CH-UA-Mobile');
 const device=mobileHint==='?1'||(mobileHint!=='?0'&&/Android|iPhone|iPod|iPad|Mobile/i.test(request.headers.get('User-Agent')||''))?'phone':'computer';
 const fullMessage=language==='zh'?'此 VIP 链接已达到设备上限。请联系管理员。':language==='en'?'This VIP link has reached its device limit. Please contact the administrator.':'លីង VIP នេះបានគ្រប់ចំនួនឧបករណ៍ហើយ។ សូមទាក់ទង Admin។';
 async function enterVip(id){
  const seatName='__Host-vip-'+id;
  const saved=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(seatName+'='))?.slice(seatName.length+1);
  const ttl=604800,time=now();
  let raw;
  for(const candidate of new Set([token,saved])){
   if(!candidate||!/^[a-f0-9]{64}$/.test(candidate))continue;
   const result=await sql("UPDATE mall_session SET expires=?,seen=?,device=coalesce(device,?) WHERE digest=? AND kind='staff' AND principal=? AND expires>? AND EXISTS(SELECT 1 FROM mall_staff WHERE id=? AND enabled=1 AND (paired=0 OR mall_session.device=?))",time+ttl,time,device,await digest(candidate),id,time,id,device).run();
   if(result.meta.changes){raw=candidate;break}
  }
  if(!raw){
   raw=secret();
   const result=await sql(`INSERT INTO mall_session(digest,principal,kind,expires,seen,device)
    SELECT ?,id,'staff',?,?,? FROM mall_staff WHERE id=? AND enabled=1 AND
    (paired=0 OR NOT EXISTS(SELECT 1 FROM mall_session WHERE principal=? AND kind='staff' AND expires>? AND device=?)) AND
    (device_limit IS NULL OR (SELECT count(*) FROM mall_session WHERE principal=? AND kind='staff' AND expires>?)<device_limit)`,await digest(raw),time+ttl,time,device,id,id,time,device,id,time).run();
   if(!result.meta.changes)return fail(409,fullMessage);
  }
  const response=reply({kind:'staff'},200,'application/json',{'Set-Cookie':cookie(raw,ttl)});
  response.headers.append('Set-Cookie',cookie(raw,ttl).replace('__Host-mall=',seatName+'='));
  return response;
 }
 async function current(){
  if(!token)return null;
  return sql(`SELECT s.principal,s.kind FROM mall_session s WHERE s.digest=? AND s.expires>? AND
  ((s.kind='admin' AND EXISTS(SELECT 1 FROM mall_admin a WHERE a.email=s.principal AND a.verifier IS NOT NULL))
   OR (s.kind='staff' AND EXISTS(SELECT 1 FROM mall_staff f WHERE f.id=s.principal AND f.enabled=1)))`,await digest(token),now()).first();
 }
 async function vipLink(f){
  let slug=f.slug;
  if(!slug){
   const base=f.name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,40)||'vip';
   for(let i=0;!slug;i++){
    const candidate=i?base+'-'+crypto.randomUUID().slice(0,6):base;
    const row=await sql('UPDATE OR IGNORE mall_staff SET slug=coalesce(slug,?) WHERE id=? RETURNING slug',candidate,f.id).first();
    slug=row?.slug;
   }
  }
  let code=f.access_code;
  while(!code){
   const bytes=crypto.getRandomValues(new Uint32Array(2));
   const candidate=Array.from(bytes,n=>String(n%100000000).padStart(8,'0')).join('');
   code=(await sql('UPDATE OR IGNORE mall_staff SET access_code=coalesce(access_code,?) WHERE id=? RETURNING access_code',candidate,f.id).first())?.access_code;
  }
  return url.origin+'/vip/'+code+'/'+encodeURIComponent(slug);
 }
 async function pausedStaff(){
  return token&&await sql("SELECT f.id AS paused FROM mall_session s JOIN mall_staff f ON s.principal=f.id WHERE s.kind='staff' AND s.digest=? AND s.expires>? AND f.enabled=0",await digest(token),now()).first();
 }
 if(!post&&path==='/brand-logo'){
  const brand=await sql('SELECT png FROM mall_brand WHERE id=1').first();
  if(!brand)return reply('',302,'text/plain',{Location:'/518-gold-logo.png'});
  return new Response(Uint8Array.from(atob(brand.png),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png','Cache-Control':'no-store'}});
 }
 if(!post&&['/staff','/staff/'].includes(path))return reply(localized(STAFF_PAGES[language]),200,'text/html');
 if(/^\/admin(?:\/|$)/i.test(path))return fail(404,'Not found');
 if(!post&&(path===adminEntry||path===adminSettings)){
  const who=await current();
  if(who?.kind==='staff'||(path===adminSettings&&who?.kind!=='admin'))return fail(404,'Not found');
  if(path===adminEntry&&who?.kind==='admin')return reply('',302,'text/plain',{Location:adminSettings});
  const html=localized(ADMIN_PAGES[language]).replace('/*ADMIN_READY*/false',String(who?.kind==='admin')).replaceAll('__ADMIN_ENTRY__',adminEntry);
  return reply(html,200,'text/html');
 }
 const staffTools=()=>sql('SELECT record,voice,telegram FROM mall_staff_tools WHERE id=1').first();
 async function orderPage(user,knownVip=null){
  const [{results},logo,vip,features,catalog,translations,fontPrefs]=await Promise.all([
   sql('SELECT lang,original,replacement FROM mall_copy').all(),sql('SELECT id FROM mall_brand WHERE id=1').first(),
   user.kind==='staff'&&!knownVip?sql('SELECT slug,access_code FROM mall_staff WHERE id=?',user.principal).first():knownVip,user.kind==='staff'?staffTools():null,sql('SELECT data,revision FROM mall_catalog WHERE kind=? AND principal=?',user.kind,user.principal).first(),
   sql('SELECT original,lang,label FROM mall_product_names WHERE kind=? AND principal=?',user.kind,user.principal).all(),
   sql('SELECT setting,font FROM mall_slip_font WHERE kind=? AND principal=?',user.kind,user.principal).all()
  ]);
  const data=JSON.stringify(results).replaceAll('<','\\u003c');
  const customLogo=!!logo;
  const vipPath=vip?.access_code?'/vip/'+vip.access_code+'/'+encodeURIComponent(vip.slug):'';
  const markup=user.kind==='staff'?ORDER_HTML.replace(/<!--DEVICE_LAUNCH-->.*?<!--END_DEVICE_LAUNCH-->/,''):ORDER_HTML;
  const disabled=features?Object.keys(features).filter(k=>!features[k]).map(k=>'off-'+k).join(' '):'';
  const navAdmin=language==='zh'?'管理后台':language==='km'?'គ្រប់គ្រង':'Admin';
  const page=markup.replace('<meta charset="utf-8">','<meta charset="utf-8"><link rel="preload" as="script" href="/'+ORDER_SCRIPTS[language]+'">').replace('/*PREVIEW_SCOPE*/null',()=>JSON.stringify(user.kind+'-'+user.principal).replaceAll('<','\\u003c')).replace('/*PAGE_LANG*/null',JSON.stringify(requested?language:null)).replace('ORDER_SCRIPT_PATH',ORDER_SCRIPTS[language]).replace('messenger-share.js',language==='zh'?'messenger-share-zh.js':'messenger-share.js').replace('<html lang="km">','<html lang="'+language+'" translate="no" class="'+disabled+'">').replace('href="/manifest.webmanifest"',vipPath?'href="'+vipPath+'?manifest=1"':'href="/manifest.webmanifest"').replaceAll("'/admin'",JSON.stringify(user.kind==='admin'?adminEntry:'/staff')).replace('/*IS_STAFF*/false',String(user.kind==='staff')).replace('/*CUSTOM_LOGO*/false',String(customLogo)).replace('<!--ADMIN_NAV-->',user.kind==='admin'?('<a href="'+adminSettings+'">'+navAdmin+'</a> · <button type="button" id="mallLogout">ចាកចេញ / Sign out</button>'):'<strong>VIP</strong> · <a href="/my-prints?lang='+language+'">'+({km:'ប្រវត្តិព្រីនរបស់ខ្ញុំ',en:'My print history',zh:'我的打印记录'}[language])+'</a>');
  return reply(page.replace('/*CATALOG*/null',()=>JSON.stringify({scope:user.kind+'-'+user.principal,fontPrefs:fontPrefs.results,revision:catalog?.revision||0,translations:translations.results,data:catalog?JSON.parse(catalog.data):null}).replaceAll('<','\\u003c')).replace('/*COPY_DATA*/[]',()=>data),200,'text/html');
 }
 if(!post&&path.startsWith('/vip/')){
  const match=path.match(/^\/vip\/(\d{16})\/([^/]+)$/);
  if(!match)return fail(404,'លីង VIP មិនត្រឹមត្រូវ។');
  const f=await sql('SELECT id,enabled,slug,access_code FROM mall_staff WHERE deleted=0 AND access_code=? AND slug=?',match[1],decodeURIComponent(match[2]).toLowerCase()).first();
  if(!f)return fail(404,'លីង VIP មិនត្រឹមត្រូវ។');
  if(url.searchParams.has('manifest'))return reply(JSON.stringify({...APP_MANIFEST,start_url:path}),200,'application/manifest+json');
  if(url.searchParams.has('ready'))return reply({ready:!!f.enabled});
  if(!f.enabled)return reply(localized(STAFF_PAGES[language]),200,'text/html');
  if(request.method==='HEAD')return reply('',200,'text/html');
  const preview=/facebookexternalhit|TelegramBot|Twitterbot|WhatsApp\/|Slackbot-LinkExpanding|Discordbot/i.test(request.headers.get('User-Agent')||'');
  if(preview||/prefetch|prerender/i.test([request.headers.get('Purpose'),request.headers.get('Sec-Purpose')].join(' ')))
   return reply('<!doctype html><title>518 Mall · VIP</title>',200,'text/html');
  const session=await enterVip(f.id);
  if(!session.ok)return reply(localized(STAFF_PAGES[language]).split('<script>')[0].replace(/(<p id="notice" role="status">)[^<]*/,(_,tag)=>tag+fullMessage)+'</html>',409,'text/html');
  const page=await orderPage({kind:'staff',principal:f.id},f);
  for(const value of (session.headers.getSetCookie?.()??session.headers.getAll('Set-Cookie')))page.headers.append('Set-Cookie',value);
  return page;
 }
 if(!post&&path==='/my-prints'){
  const user=await current();if(user?.kind!=='staff')return invalid();
  return reply(MY_PRINTS.replace('<html lang="km">','<html lang="'+language+'">'),200,'text/html');
 }
 if(!post&&['/','/index.html'].includes(path)){
  const user=await current();if(!user)return reply('',302,'text/plain',{Location:await pausedStaff()?'/staff?wait=1':'/staff'});
  return orderPage(user);
 }
 if(post&&(path===adminEntry+'/login'||path===adminEntry+'/activate'))path='/api'+path.slice(adminEntry.length);
 else if(path==='/api/login'||path==='/api/activate')return fail(404,'Not found');
 if(!post&&/^\/(?:orders-[a-f0-9]{20}\.js|shop-khmer-[a-f0-9]{16}\.woff)$/.test(path)&&env.ASSETS){
  const asset=await env.ASSETS.fetch(request);
  if(!asset.ok)return asset;
  const cached=new Response(asset.body,asset);cached.headers.set('Cache-Control','public,max-age=31536000,immutable');return cached;
 }
 if(!path.startsWith('/api/'))return env.ASSETS?env.ASSETS.fetch(request):fail(404,'Not found');
 let b={};if(post){
  if(!request.headers.get('Content-Type')?.includes('application/json'))return invalid();
  const raw=await request.text();if(raw.length>(path==='/api/slip-image'?1500000:path==='/api/logo'?440000:path==='/api/catalog'||path==='/api/print-start'?250000:20000))return fail(413,'Too large');
  try{b=JSON.parse(raw);if(!b||typeof b!=='object')throw Error()}catch{return fail(400,'Invalid JSON')}
 }
 if(path==='/api/login'&&post){
  const email=emailOf(b.email),pass=b.password;
  if(typeof pass!=='string'||pass.length>256||email.length>254)return invalid();
  const key=await digest((request.headers.get('CF-Connecting-IP')||'local')+'|login'),w=Math.floor(now()/900);
  const limit=await sql('INSERT INTO mall_login_limit VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET tries=CASE WHEN window=excluded.window THEN tries+1 ELSE 1 END,window=excluded.window RETURNING tries',key,w).first();
  if(limit.tries>30)return fail(429,'សូមសាកម្តងទៀតក្រោយ ១៥ នាទី។');
  const a=await sql('SELECT * FROM mall_admin WHERE email=?',email).first();
  const candidate=await verifier(pass,a?.salt||'invalid-518-mall');
  if(!a?.verifier||candidate!==a.verifier)return invalid();
  return issue(sql,email,'admin');
 }
 if(path==='/api/activate'&&post){
  const email=emailOf(b.email);
  if(typeof b.token!=='string'||b.token.length<32||b.token.length>128||typeof b.password!=='string'||b.password.length<10||b.password.length>256)return fail(400,'សូមពិនិត្យតំណ និងប្រើពាក្យសម្ងាត់ពី ១០ ដល់ ២៥៦ តួ។');
  const h=await digest(b.token),salt=secret();
  const root=email===ownerEmail&&h===SETUP_HASH;
  if(!root&&!await sql('SELECT email FROM mall_admin WHERE email=? AND invite=? AND expires>? AND verifier IS NULL',email,h,now()).first())return invalid();
  const v=await verifier(b.password,salt);
  const result=root?await sql('INSERT OR IGNORE INTO mall_admin(email,verifier,salt,owner) VALUES(?,?,?,1)',email,v,salt).run():await sql('UPDATE mall_admin SET verifier=?,salt=?,invite=NULL,expires=NULL WHERE email=? AND verifier IS NULL AND invite=? AND expires>?',v,salt,email,h,now()).run();
  if(!result.meta.changes)return invalid();return issue(sql,email,'admin');
 }
 if(path==='/api/staff-enter'&&post){
  if(typeof b.token!=='string'||b.token.length!==64)return invalid();
  const f=await sql('SELECT id,enabled FROM mall_staff WHERE deleted=0 AND (digest=? OR share_key=?)',await digest(b.token),b.token).first();
  if(!f)return invalid();
  if(!f.enabled)return url.searchParams.has('wait')?fail(423,'តំណបានបិទ'):invalid();
  return enterVip(f.id);
 }
 if(path==='/api/logout'&&post){
  if(token)await sql('DELETE FROM mall_session WHERE digest=?',await digest(token)).run();
  return reply({},200,'application/json',{'Set-Cookie':cookie('',0)});
 }
 if(path==='/api/closed-notice'&&post){
  let id;
  if(typeof b.slug==='string'){
   id=(await sql('SELECT id FROM mall_staff WHERE deleted=0 AND access_code=? AND slug=? AND enabled=0',String(b.code||''),b.slug.toLowerCase()).first())?.id;
  }else if(typeof b.token==='string'){
   id=(await sql('SELECT id FROM mall_staff WHERE deleted=0 AND enabled=0 AND (digest=? OR share_key=?)',await digest(b.token),b.token).first())?.id;
  }else id=(await pausedStaff())?.paused;
  if(!id)return invalid();
  const note=await sql('SELECT message,revision FROM mall_shared_notice WHERE id=1 AND revision<>?',String(b.revision||'')).first();
  return reply(note||{});
 }
 const user=await current();if(!user){if(path==='/api/me'&&url.searchParams.has('wait')&&await pausedStaff())return fail(423,'តំណបានបិទ');return invalid()}
 if(post&&path==='/api/slip-font'){
  if(b.scope!==user.kind+'-'+user.principal)return invalid();
  if(!['active','favorite'].includes(b.setting)||!(FONT_IDS.includes(b.font)||(b.setting==='active'&&b.font==='default')))return fail(400,'Unknown font');
  const args=[user.kind,user.principal,b.setting==='active'?'active':b.font];
  if(b.setting==='favorite'&&typeof b.enabled!=='boolean')return fail(400,'Invalid favorite');
  if(b.setting==='favorite'&&!b.enabled)await sql('DELETE FROM mall_slip_font WHERE kind=? AND principal=? AND setting=?',...args).run();
  else await sql('INSERT INTO mall_slip_font(kind,principal,setting,font) VALUES(?,?,?,?) ON CONFLICT(kind,principal,setting) DO UPDATE SET font=excluded.font',...args,b.font).run();
  return reply({});
 }
 if(path==='/api/product-name'&&post){
  const {name,lang,scope}=b;
  if(scope!==user.kind+'-'+user.principal||!['km','en','zh'].includes(lang)||typeof name!=='string'||!name.trim())return invalid();
  const owner=[user.kind,user.principal];
  const catalog=await sql('SELECT data FROM mall_catalog WHERE kind=? AND principal=?',...owner).first();
  if(!catalog||!JSON.parse(catalog.data).products.some(p=>p.name===name))return fail(404,'Unknown product');
  const key=[...owner,name,lang];
  const saved=await sql('SELECT label FROM mall_product_names WHERE kind=? AND principal=? AND original=? AND lang=?',...key).first();
  const khmerSource=/[\u1780-\u17ff]/u.test(name);
  const usable=label=>typeof label==='string'&&label.trim()&&!(khmerSource&&lang!=='km'&&/[\u1780-\u17ff]/u.test(label));
  if(usable(saved?.label))return reply(saved);
  const params=new URLSearchParams({client:'gtx',sl:khmerSource?'km':'auto',tl:lang==='zh'?'zh-CN':lang,dt:'t',q:name});
  try{
   const result=await fetch('https://translate.googleapis.com/translate_a/single?'+params,{signal:AbortSignal.timeout(8000)});
   if(!result.ok)throw Error();
   const value=await result.json(),label=value[0].map(s=>s[0]||'').join('').trim();
   if(!usable(label))throw Error();
   await sql('INSERT INTO mall_product_names VALUES(?,?,?,?,?) ON CONFLICT(kind,principal,original,lang) DO UPDATE SET label=excluded.label',...key,label).run();
   return reply({label});
  }catch{return fail(503,'Translation unavailable')}
 }
 if(path==='/api/catalog'&&post){
  if(b.scope!==user.kind+'-'+user.principal)return fail(409,'Catalog changed');
  const {products,delivery,revision}=b;
  const price=v=>typeof v==='string'&&/^\d{1,12}(?:[.,]\d{1,2})?$/.test(v.replace(/[០-៩]/g,c=>String('០១២៣៤៥៦៧៨៩'.indexOf(c))));
  if(!Array.isArray(products)||!products.length||!price(delivery)||!Number.isSafeInteger(revision)||revision<0||
   products.some(p=>!p||typeof p.name!=='string'||!p.name.trim()||typeof p.base!=='string'||(p.price!==''&&!price(p.price)))||
   new Set(products.map(p=>p.name)).size!==products.length)return fail(400,'Invalid catalog');
  const data=JSON.stringify({products:products.map(({name,price,base})=>({name,price,base})),delivery});
  const row=revision===0?await sql('INSERT OR IGNORE INTO mall_catalog VALUES(?,?,?,1) RETURNING revision',user.kind,user.principal,data).first():
   await sql('UPDATE mall_catalog SET data=?,revision=revision+1 WHERE kind=? AND principal=? AND revision=? RETURNING revision',data,user.kind,user.principal,revision).first();
  return row?reply(row):fail(409,'Catalog changed');
 }
 if(path==='/api/me'&&!post){
  if(user.kind==='staff'&&url.searchParams.has('active'))await sql('UPDATE mall_session SET seen=? WHERE digest=? AND (seen IS NULL OR seen<?)',now(),await digest(token),now()-3).run();
  return reply(user.kind==='staff'?{...user,tools:await staffTools()}:user);
 }
 if(post&&['/api/print-start','/api/print-confirm'].includes(path)){
  if(!/^[a-f0-9-]{36}$/.test(b.id)||!Number.isInteger(b.pages)||b.pages<0||b.pages>10000)return fail(400,'សូមពិនិត្យចំនួនសន្លឹក។');
  const table=user.kind==='admin'?'mall_admin_print':'mall_print';
  if(path==='/api/print-start'){
   if(!b.pages)return fail(400,'Missing sheets');
   if(user.kind==='staff'&&b.draft){
    const d=b.draft,keys=['person','phone','place','items','delivery','cash','carrier','payment','zone','staffName','senderPhone'];
    if(!keys.every(k=>typeof d[k]==='string')||!Number.isInteger(d.template))return fail(400,'Invalid draft');
    const draft=Object.fromEntries(keys.map(k=>[k,d[k]]));
    Object.assign(draft,{roundCash:d.roundCash===true,auto:d.auto===true,template:d.template});
    await sql("INSERT OR IGNORE INTO mall_print(id,staff,day,pages,created,order_draft) VALUES(?,?,date('now','+7 hours'),?,?,?)",b.id,user.principal,b.pages,now(),JSON.stringify(draft)).run();
   }else await sql(`INSERT OR IGNORE INTO ${table}(id,staff,day,pages,created) VALUES(?,?,date('now','+7 hours'),?,?)`,b.id,user.principal,b.pages,now()).run();
  }else{
   const updated=await sql(`UPDATE ${table} SET confirmed=? WHERE id=? AND staff=? AND (confirmed IS NULL OR confirmed=?)`,b.pages,b.id,user.principal,b.pages).run();
   if(!updated.meta.changes)return invalid();
  }
  return reply({});
 }
 if(path==='/api/slip-image'&&post){
  if(user.kind!=='staff')return invalid();
  if(typeof b.id!=='string'||!Number.isInteger(b.page)||b.page<1||typeof b.jpeg!=='string'||!b.jpeg.startsWith('/9j/')||!/^[A-Za-z0-9+/]+=*$/.test(b.jpeg))return fail(400,'Invalid image');
  const job=await sql('SELECT pages FROM mall_print WHERE id=? AND staff=?',b.id,user.principal).first();
  if(!job||b.page>job.pages)return invalid();
  await sql('INSERT OR IGNORE INTO mall_slip_image(print_id,page,jpeg) VALUES(?,?,?)',b.id,b.page,b.jpeg).run();
  return reply({});
 }
 if(path==='/api/my-print-draft'&&!post){
  if(user.kind!=='staff'||url.searchParams.get('scope')!==user.principal)return invalid();
  const row=await sql('SELECT order_draft FROM mall_print WHERE staff=? AND id=?',user.principal,url.searchParams.get('id')).first();
  return row?reply({draft:row.order_draft?JSON.parse(row.order_draft):null}):fail(404,'Unavailable');
 }
 if(path==='/api/my-print-delete'&&post){
  if(user.kind!=='staff'||b.scope!==user.principal||typeof b.id!=='string')return invalid();
  await sql('DELETE FROM mall_print WHERE staff=? AND id=?',user.principal,b.id).run();
  return reply({});
 }
 if(!post&&path==='/api/my-prints'){
  if(user.kind!=='staff')return invalid();
  const q=url.searchParams,day=q.get('day');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return fail(400,'Invalid date');
  const before=Number(q.get('before')||21474836470);
  const [summary,list]=await Promise.all([
   sql('SELECT f.name,coalesce(sum(p.pages),0) requested,coalesce(sum(p.confirmed),0) printed FROM mall_staff f LEFT JOIN mall_print p ON p.staff=f.id AND p.day=? WHERE f.id=? GROUP BY f.id',day,user.principal).first(),
   sql(`SELECT id,pages,created,confirmed,(SELECT group_concat(page) FROM mall_slip_image WHERE print_id=p.id) images
    FROM mall_print p WHERE staff=? AND day=? AND (created<? OR (created=? AND id<?)) ORDER BY created DESC,id DESC LIMIT 31`,user.principal,day,before,before,q.get('id')||'').all()
  ]);
  return reply({summary,rows:list.results.slice(0,30),more:list.results.length>30,scope:user.principal});
 }
 if(!post&&path==='/api/my-print-image'){
  if(user.kind!=='staff'||url.searchParams.get('scope')!==user.principal)return invalid();
  const row=await sql('SELECT i.jpeg FROM mall_slip_image i JOIN mall_print p ON p.id=i.print_id WHERE p.staff=? AND p.id=? AND i.page=?',user.principal,url.searchParams.get('id'),url.searchParams.get('page')).first();
  if(!row)return fail(404,'Image unavailable');
  return new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(user.kind!=='admin')return invalid();
 if(path==='/api/staff-tool'&&post){
  if(!['record','voice','telegram'].includes(b.tool)||typeof b.enabled!=='boolean')return fail(400,'Invalid setting');
  await sql('UPDATE mall_staff_tools SET '+b.tool+'=? WHERE id=1',Number(b.enabled)).run();
  return reply({});
 }
 if(path==='/api/vip-note'&&post){
  if(typeof b.message!=='string'||b.message.length>600)return fail(400,'សូមសរសេរសារត្រឹម ៦០០ តួអក្សរ។');
  await sql('INSERT INTO mall_shared_notice(id,message,revision) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET message=excluded.message,revision=excluded.revision',b.message.trim(),crypto.randomUUID()).run();
  return reply({});
 }
 if(path==='/api/slip-image'&&!post){
  const row=await sql('SELECT jpeg FROM mall_slip_image WHERE print_id=? AND page=?',url.searchParams.get('id'),url.searchParams.get('page')).first();
  if(!row)return fail(404,'Image unavailable');
  return new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='/api/slip-gallery'&&!post){
  const q=url.searchParams;
  const rows=await sql(`SELECT p.id,p.created,p.pages,p.confirmed,
   (SELECT group_concat(page) FROM mall_slip_image WHERE print_id=p.id) AS images
   FROM mall_print p WHERE p.staff=? AND p.day=? AND (p.created<? OR (p.created=? AND p.id<?))
   ORDER BY p.created DESC,p.id DESC LIMIT 21`,q.get('staff'),q.get('day'),Number(q.get('before')||21474836470),Number(q.get('before')||21474836470),q.get('id')||'').all();
  return reply({rows:rows.results.slice(0,20),more:rows.results.length>20});
 }
 if(path==='/api/print-history'&&!post){
  const before=Number(url.searchParams.get('before')||21474836470),id=url.searchParams.get('id')||'';
  const rows=await sql(`SELECT * FROM (
    SELECT p.id,p.created,p.pages,p.confirmed,f.name,
     (SELECT group_concat(page) FROM mall_slip_image WHERE print_id=p.id) AS images FROM mall_print p JOIN mall_staff f ON f.id=p.staff
    UNION ALL SELECT id,created,pages,confirmed,staff AS name,NULL AS images FROM mall_admin_print
   ) WHERE created<? OR (created=? AND id<?) ORDER BY created DESC,id DESC LIMIT 51`,before,before,id).all();
  return reply({rows:rows.results.slice(0,50),more:rows.results.length>50});
 }
 if(path==='/api/activity'&&!post){
  const day=url.searchParams.get('day')||new Date(Date.now()+25200000).toISOString().slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return fail(400,'Invalid date');
  const rows=await sql(`SELECT f.id,f.name,f.enabled,
   (SELECT max(seen) FROM mall_session s WHERE s.kind='staff' AND s.principal=f.id AND s.expires>?) AS seen,
   COALESCE(SUM(p.pages),0) AS requested,COALESCE(SUM(p.confirmed),0) AS printed
   FROM mall_staff f LEFT JOIN mall_print p ON p.staff=f.id AND p.day=? WHERE f.deleted=0 OR p.id IS NOT NULL GROUP BY f.id ORDER BY f.name,f.id`,now(),day).all();
  return reply({day,time:now(),rows:rows.results});
 }
 if(path==='/api/logo'&&post){
  if(b.png===null){await sql('DELETE FROM mall_brand WHERE id=1').run();return reply({})}
  if(typeof b.png!=='string'||!b.png.startsWith('iVBORw0KGgo')||b.png.length>420000||!/^[a-zA-Z0-9+/]+=*$/.test(b.png))return fail(400,'សូមជ្រើសរូប PNG តូចជាងនេះ។');
  await sql('INSERT INTO mall_brand VALUES(1,?) ON CONFLICT(id) DO UPDATE SET png=excluded.png',b.png).run();return reply({});
 }
 if(path==='/api/manage'&&!post){
  const [admins,staff,copy,notice,tools]=await Promise.all([sql('SELECT email,owner,verifier IS NOT NULL AS active FROM mall_admin ORDER BY owner DESC,email').all(),sql('SELECT id,name,enabled,slug,access_code,device_limit,paired FROM mall_staff WHERE deleted=0 ORDER BY name').all(),sql('SELECT * FROM mall_copy ORDER BY lang,original').all(),sql('SELECT message FROM mall_shared_notice WHERE id=1').first(),staffTools()]);
  const links=await Promise.all(staff.results.map(async f=>({id:f.id,name:f.name,enabled:f.enabled,limit:f.device_limit,paired:!!f.paired,link:await vipLink(f)})));
  return reply({tools,admins:admins.results,staff:links,copy:copy.results,sharedNotice:notice?.message||'',labels:LABELS});
 }
 if(path==='/api/admin-invite'&&post){
  const email=emailOf(b.email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||email===ownerEmail)return fail(400,'សូមពិនិត្យអ៊ីមែល។');
  const key=secret();const result=await sql('INSERT INTO mall_admin(email,invite,expires) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET invite=excluded.invite,expires=excluded.expires WHERE mall_admin.verifier IS NULL',email,await digest(key),now()+86400).run();
  return result.meta.changes?reply({link:url.origin+adminEntry+'#invite='+key+'&email='+encodeURIComponent(email)}):fail(409,'គណនីនេះបានបើករួចហើយ។');
 }
 if(path==='/api/staff-new'&&post){
  const name=String(b.name||'').trim();if(!name||name.length>120)return fail(400,'សូមបញ្ចូលឈ្មោះបុគ្គលិក។');
  const limit=b.paired===true?2:(b.limit??1);
  if(!Number.isSafeInteger(limit)||limit<1)return fail(400,'សូមបញ្ចូលចំនួនឧបករណ៍ចាប់ពី ១ ឡើងទៅ។');
  const key=secret(),id=crypto.randomUUID();await sql('INSERT INTO mall_staff(id,name,digest,share_key,device_limit,paired) VALUES(?,?,?,?,?,?)',id,name,await digest(key),key,limit,Number(b.paired===true)).run();
  return reply({link:await vipLink({id,name})});
 }
 if(path==='/api/staff-delete'&&post){
  if(typeof b.id!=='string')return invalid();
  await env.DB.batch([sql('UPDATE mall_staff SET deleted=1,enabled=0,share_key=NULL WHERE id=?',b.id),
   sql("DELETE FROM mall_session WHERE principal=? AND kind='staff'",b.id)]);
  return reply({});
 }
 if(path==='/api/staff-limit'&&post){
  if(typeof b.id!=='string'||!Number.isSafeInteger(b.limit)||b.limit<1)return fail(400,'សូមបញ្ចូលចំនួនឧបករណ៍ចាប់ពី ១ ឡើងទៅ។');
  const paired=b.paired===true,limit=paired?2:b.limit;
  await env.DB.batch([sql('UPDATE mall_staff SET device_limit=?,paired=? WHERE id=? AND deleted=0',limit,Number(paired),b.id),
   ...(paired?[sql("DELETE FROM mall_session WHERE digest IN (SELECT digest FROM (SELECT digest,device,row_number() OVER(PARTITION BY device ORDER BY seen DESC,expires DESC,digest) AS seat FROM mall_session WHERE principal=? AND kind='staff' AND expires>?) WHERE device IS NULL OR seat>1)",b.id,now())]:[]),
   sql("DELETE FROM mall_session WHERE digest IN (SELECT digest FROM mall_session WHERE principal=? AND kind='staff' AND expires>? ORDER BY seen DESC,expires DESC,digest LIMIT -1 OFFSET ?)",b.id,now(),limit)]);
  return reply({});
 }
 if(path==='/api/staff-toggle'&&post){
  if(typeof b.enabled!=='boolean'||typeof b.id!=='string')return invalid();
  await env.DB.batch([sql('UPDATE mall_staff SET enabled=? WHERE id=? AND deleted=0',Number(b.enabled),b.id),...(b.enabled?[]:[sql("UPDATE mall_session SET seen=NULL WHERE kind='staff' AND principal=?",b.id)])]);return reply({});
 }
 if(path==='/api/copy'&&post){
  if(!['km','en','zh'].includes(b.lang)||typeof b.original!=='string'||!b.original.trim()||b.original.length>4000||typeof b.replacement!=='string'||b.replacement.length>4000)return fail(400,'សូមពិនិត្យអត្ថបទ។');
  if(!b.replacement.trim())await sql('DELETE FROM mall_copy WHERE lang=? AND original=?',b.lang,b.original).run();
  else await sql('INSERT INTO mall_copy VALUES(?,?,?) ON CONFLICT(lang,original) DO UPDATE SET replacement=excluded.replacement',b.lang,b.original,b.replacement.trim()).run();
  return reply({});
 }
 return fail(404,'Not found');
}
export default {async fetch(req,env){
 let response;
 try{response=await handle(req,env)}catch{response=fail(500,'មិនអាចបញ្ចប់សំណើបានទេ។ សូមសាកម្តងទៀត។')}
 if(response.status>=400&&response.headers.get('Content-Type')?.startsWith('application/json')){
  const lang=new URL(req.url).searchParams.get('lang')||(req.headers.get('Cookie')||'').match(/(?:^|;\s*)mall_lang=(km|en|zh)(?:;|$)/)?.[1];
  if(lang==='en'||lang==='zh'){
   const {error}=await response.clone().json();
   const pair=ERROR_TEXT[error];
   if(pair)return fail(response.status,pair[lang==='en'?0:1]);
  }
 }
 return response;
}};
