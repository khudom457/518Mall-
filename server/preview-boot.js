// Restore the preview shell before the editor can paint during a language change.
let pendingSlip=null;
try{
 const url=new URL(location.href);
 const key='518mall.switchDraft.'+/*PREVIEW_SCOPE*/null;
 const draft=url.searchParams.get('view')==='slip'&&JSON.parse(sessionStorage.getItem(key));
 if(draft&&Number.isInteger(draft.sheet)&&draft.lang===url.searchParams.get('lang')){
  pendingSlip=draft;
  document.documentElement.classList.add('resumeSlip');
 }
 document.documentElement.dataset.uiTheme=localStorage.getItem('518mall.uiTheme')==='light'?'light':'dark';
}catch{}
function restoreSlipShell(){
 if(!pendingSlip)return;
 document.body.classList.add('previewing');
 document.querySelector('article').classList.add('usesArt');
 const container=document.getElementById('artSheets');
 for(let i=0;i<(pendingSlip.pages||1);i++){
  const image=new Image();image.width=1200;image.height=1800;image.alt='';
  if(i===pendingSlip.visiblePage&&pendingSlip.frame?.startsWith('data:image/jpeg;base64,'))image.src=pendingSlip.frame;
  container.append(image);
 }
 window.scrollTo(0,pendingSlip.scrollY||0);
}
