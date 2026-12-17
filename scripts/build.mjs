import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>fs.readFileSync(p,'utf8');
const injectPdf=html=>html.replace('/*PDF_WRITER*/',()=>read('server/pdf.js')).replace('/*PRINT_STAMP*/',()=>read('server/print-stamp.js'));
const fontChoices=JSON.parse(read('server/slip-fonts.json'));
let orders=injectPdf(read('server/orders.html')).replace('/*SLIP_FONT_PICKER*/',()=>read('server/slip-font-picker.js').replace('/*FONT_CHOICES*/[]',()=>JSON.stringify(fontChoices)));
const dictionary=JSON.parse(orders.match(/const words=(\{.*\});/)[1]);
const langs={km:new Set(Object.keys(dictionary)),en:new Set(Object.values(dictionary))};
const markup=orders.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
function label(v){
 const s=v.trim();if(!s||s.length>1000||s.includes('data:image'))return;
 if(/[\u1780-\u17ff]/.test(s))langs.km.add(s);else if(/[A-Za-z]/.test(s))langs.en.add(s);
}
for(const m of markup.matchAll(/>([^<>]+)</g))label(m[1]);
for(const m of markup.matchAll(/(?:placeholder|title|aria-label)="([^"]+)"/g))label(m[1]);
// Literal captions outside the translation dictionary include receipt and shipping labels.
for(const m of orders.matchAll(/'([^'\n\\]{2,160})'/g)){
 const v=m[1];if(/^[\p{L}\p{M}\p{N} .!?·$()×៖។★☆←-]+$/u.test(v)&&(/[\u1780-\u17ff]/.test(v)||/[A-Za-z] [A-Za-z]/.test(v)))label(v);
}
orders=orders.replace('</script><script type="module" src="./messenger-share.js">',()=>read('server/customize.js')+'\n</script><script type="module" src="./messenger-share.js">');
orders=orders.replace('<main', '<aside style="text-align:right;padding:6px 3vw" class="mall-account"><!--ADMIN_NAV--></aside><main');
orders=orders.replace('applyShopText();',"document.getElementById('mallLogout')?.addEventListener('click',async()=>{const r=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(r.ok)location.replace(isStaffView?'/staff':'/admin')});\napplyShopText();");
orders=orders.replace('<meta charset="utf-8">','<meta charset="utf-8"><base href="/">');
orders=orders.replace('<title>', '<style>@media print{.mall-account{display:none!important}}</style><title>');
fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});
fs.cpSync('public','dist/client',{recursive:true});
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
const locales=JSON.parse(read('server/locales.json'));
const scripts={};
function asset(source){
 const hash=createHash('sha256').update(source).digest('hex').slice(0,20),name='orders-'+hash+'.js';
 fs.writeFileSync('dist/client/'+name,source);return name;
}
function chineseScript(source){
 for(const [en,zh] of Object.entries(locales.order)){
  source=source.replaceAll(JSON.stringify(en),()=>JSON.stringify(zh));
  source=source.replaceAll("'"+en.replaceAll("'","\\'")+"'",()=>JSON.stringify(zh));
 }
 return source;
}
function localPages(source){
 const pages={km:source};
 for(const [index,lang] of ['en','zh'].entries()){
  let translated=source;
  for(const key of Object.keys(locales.admin).sort((a,b)=>b.length-a.length))translated=translated.replaceAll(key,locales.admin[key][index]);
  pages[lang]=translated.replace('<html lang="km">','<html lang="'+lang+'">');
 }
 return pages;
}
// Keep session-specific values in the document and cache the shared application separately.
orders=orders.replace(/<script>([\s\S]*?)<\/script>/,(_,source)=>{
 const script=source.replace('/*IS_STAFF*/false','mallPage.staff').replace('/*CUSTOM_LOGO*/false','mallPage.brand')
  .replace('/*COPY_DATA*/[]','mallPage.copy').replaceAll("'/admin'",'mallPage.entry');
 scripts.en=scripts.km=asset(script);scripts.zh=asset(chineseScript(script));
 return `<script>const mallPage={language:/*PAGE_LANG*/null,catalog:/*CATALOG*/null,staff:/*IS_STAFF*/false,brand:/*CUSTOM_LOGO*/false,copy:/*COPY_DATA*/[],entry:'/admin'};</script><script src="/ORDER_SCRIPT_PATH"></script>`;
});
fs.writeFileSync('dist/client/messenger-share-zh.js',chineseScript(read('public/messenger-share.js')).replace("lang==='en'","lang==='zh'"));
orders=orders.replace('<meta charset="utf-8">',()=>'<meta charset="utf-8"><meta name="google" content="notranslate"><script>'+read('server/preview-boot.js')+'</script>').replace('<script>const mallPage=', '<script>restoreSlipShell();const mallPage=');
const withHeadBody=html=>html.includes('</head>')?html:html.replace(/(<html\b[^>]*>)/i,'$1<head>').replace(/<(aside|main)\b/i,'</head><body><$1').replace(/<\/html>\s*$/i,'</body></html>');
const constants={FONT_IDS:fontChoices.map(font=>font.id),MY_PRINTS:withHeadBody(injectPdf(read('server/my-prints.html'))),ERROR_TEXT:locales.admin,ORDER_SCRIPTS:scripts,APP_MANIFEST:JSON.parse(read('public/manifest.webmanifest')),SETUP_HASH:process.env.MALL_ADMIN_SETUP_SHA256 || '',LABELS:{km:[...langs.km].sort(),en:[...langs.en].sort(),zh:Object.values(locales.order).sort()},STAFF_PAGES:localPages(withHeadBody(read('server/staff.html'))),ADMIN_PAGES:localPages(withHeadBody(read('server/admin.html'))),ORDER_HTML:withHeadBody(orders)};
const prefix=Object.entries(constants).map(([k,v])=>'const '+k+'='+JSON.stringify(v)+';').join('\n');
fs.writeFileSync('dist/server/index.js',prefix+'\n'+read('server/router.mjs'));
