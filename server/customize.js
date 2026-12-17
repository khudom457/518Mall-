const copyRows=/*COPY_DATA*/[];
const copyMap=new Map(copyRows.filter(row=>row.lang===document.documentElement.lang).map(row=>[row.original,row.replacement]));
function editLabel(text){
 if(typeof text!=='string'||!text.trim())return text;
 const value=text.trim();
 if(copyMap.has(value))return text.replace(value,()=>copyMap.get(value));
 return text;
}
function applyShopText(){
 if(!copyMap.size)return;
 const translated=new WeakMap();
 function adjustText(n){
  if(!n.parentElement||n.parentElement.closest('script,style,textarea,[contenteditable]')||translated.get(n)===n.data)return;
  const v=editLabel(n.data);if(v!==n.data){n.data=v;translated.set(n,v)}
 }
 function adjustElement(n){
  if(n.nodeType!==1)return;
  for(const a of ['placeholder','aria-label','title','alt'])if(n.hasAttribute(a)){
   const v=n.getAttribute(a),mapped=editLabel(v);if(v!==mapped)n.setAttribute(a,mapped)
  }
 }
 function visit(node){
  if(node.nodeType===3){adjustText(node);return}
  adjustElement(node);
  const walk=document.createTreeWalker(node,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n;
  while(n=walk.nextNode()){if(n.nodeType===3)adjustText(n);else adjustElement(n)}
 }
 visit(document.body);document.title=editLabel(document.title);
 new MutationObserver(records=>{for(const r of records){if(r.type==='characterData')adjustText(r.target);else for(const n of r.addedNodes)visit(n)}}).observe(document.body,{subtree:true,childList:true,characterData:true});
 const draw=CanvasRenderingContext2D.prototype.fillText;
 CanvasRenderingContext2D.prototype.fillText=function(text,...args){return draw.call(this,editLabel(text),...args)};
}
if(document.getElementById('mallLogout'))document.getElementById('mallLogout').textContent=english?'Sign out':'ចាកចេញ';
applyShopText();
let checking=false;
async function checkAccess(){
 if(checking)return;checking=true;
 try{const r=await fetch('/api/me?wait=1'+(document.hidden?'':'&active=1'),{cache:'no-store'});if(r.status===423){location.replace('/staff?wait=1');return}if(r.ok&&isStaffView){
  const {tools}=await r.json();
  if(tools)for(const [key,value] of Object.entries(tools)){
   const cls='off-'+key,classes=document.documentElement.classList;
   if(classes.contains(cls)===!value)continue;
   classes.toggle(cls,!value);
   if(!value){
    if(key==='telegram')connection?.abort();
    if(key==='record'&&recording?.state==='recording')recording.stop();
    if(key==='voice'||key==='record'){el('voiceSection').classList.remove('recordOutput');cancelVoice()}
   }
  }
 }
 if(r.status===403){document.body.replaceChildren();location.replace(isStaffView?'/staff':'/admin')}}catch{}finally{checking=false}
}
window.addEventListener('pageshow',checkAccess);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkAccess()});setInterval(()=>{if(!document.hidden)checkAccess()},isStaffView?2000:15000);
