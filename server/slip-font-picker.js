const slipFonts=/*FONT_CHOICES*/[];
const fontWords={
 km:['ប្ដូរពុម្ពអក្សរ','ពុម្ពទាំងអស់','ពេញចិត្ត','ពុម្ពអក្សរដើម','រក្សាទុកក្នុងបញ្ជីពេញចិត្ត','ដកពីបញ្ជីពេញចិត្ត','ចុច ☆ ក្បែរឈ្មោះពុម្ព ដើម្បីរក្សាទុកនៅទីនេះ។','រក្សាទុករួច','សូមសាកម្ដងទៀត។','បិទ','កំពុងផ្ទុក…'],
 en:['Change font','All fonts','Favorites','Original font','Add to favorites','Remove from favorites','Tap ☆ beside a font to save it here.','Saved','Please try again.','Close','Loading…'],
 zh:['更换字体','全部字体','收藏','原字体','收藏字体','取消收藏','点击字体旁的 ☆ 即可收藏。','已保存','请重试。','关闭','加载中…']
}[catalogLang];
const fontPrefs=mallPage.catalog.fontPrefs||[];
const fontFavorites=new Set(fontPrefs.filter(row=>row.setting!=='active').map(row=>row.font));
const loadedFaces=new Map();
let activeFont=null,favoritesOnly=false,changingFont=false;
const fontName=font=>catalogLang==='km'&&font.label==='Angkor'?'អង្គរ · Angkor':catalogLang==='km'&&font.label==='Bayon'?'បាយ័ន · Bayon':font.label;
const fontShort=catalogLang==='km'?['អក្សរ','ទាំងអស់','★','ដើម','អូសផ្លាស់ទី']:catalogLang==='zh'?['字体','全部','★','原版','拖动面板']:['Aa','All','★','Original','Drag panel'];
function shortFace(font){
 const words=font.label.split(' '),weights={Light:'L',Thin:'T',Black:'K',Bold:'B',Semibold:'SB',Italic:'I'};
 const suffix=weights[words.at(-1)]||'';
 if(suffix)words.pop();
 const stem=words.length>1?words.map(s=>s[0]).join(''):words[0].slice(0,3);
 return (catalogLang==='km'&&font.label==='Angkor'?'អង្គរ':catalogLang==='km'&&font.label==='Bayon'?'បាយ័ន':stem)+(suffix?'·'+suffix:'');
}
function slipFont(size,bold){
 if(!activeFont)return (bold?'bold ':'')+size+'px ReceiptLatin,ShopKhmer,sans-serif';
 return activeFont.weight+' '+size+'px "Slip-'+activeFont.file+'",ReceiptLatin,ShopKhmer,sans-serif';
}
async function loadSlipFace(font){
 if(!font)return;
 let promise=loadedFaces.get(font.file);
 if(!promise){
  const face=new FontFace('Slip-'+font.file,'url("/slip-fonts/'+font.file+'.woff")',{weight:font.variable?'100 900':String(font.weight)});
  promise=face.load().then(loaded=>document.fonts.add(loaded)).catch(error=>{loadedFaces.delete(font.file);throw error});
  loadedFaces.set(font.file,promise);
 }
 await promise;
}
const initialFont=slipFonts.find(font=>font.id===fontPrefs.find(row=>row.setting==='active')?.font);
let fontReady=loadSlipFace(initialFont).then(()=>{activeFont=initialFont||null}).catch(()=>{el('fontFeedback').textContent=fontWords[8]});
async function persistFont(settings){
 const result=await fetch('/api/slip-font',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:mallPage.catalog.scope,...settings})});
 if(!result.ok)throw Error('save');
}
let hoverVersion=0,hoverTimer,showingSample=false;
function clearFontSample(){
 ++hoverVersion;clearTimeout(hoverTimer);
 if(showingSample){showingSample=false;render()}
}
function sampleFont(font){
 const version=++hoverVersion;clearTimeout(hoverTimer);
 hoverTimer=setTimeout(async()=>{
  try{
   await fontReady;await loadSlipFace(font);
   if(version!==hoverVersion||changingFont||!el('fontPicker').open)return;
   const saved=activeFont;
   try{activeFont=font;render();showingSample=true}finally{activeFont=saved}
  }catch{if(version===hoverVersion)el('fontFeedback').textContent=fontWords[8]}
 },65);
}
function bindFontSample(button,font){
 button.onpointerenter=e=>{if(e.pointerType==='mouse')sampleFont(font)};
 button.onfocus=e=>{if(button.matches(':focus-visible'))sampleFont(font)};
 button.onblur=clearFontSample;
}
function closeFontPanel(){
 clearFontSample();el('fontPicker').close();el('openFontPicker').setAttribute('aria-expanded','false')
}
async function changeSlipFont(font){
 if(changingFont)return;
 clearFontSample();changingFont=true;el('fontFeedback').textContent=fontWords[10];
 try{
  await fontReady;await loadSlipFace(font);
  await persistFont({setting:'active',font:font?.id||'default'});
  activeFont=font;render();el('fontFeedback').textContent=fontWords[7];
 }catch{el('fontFeedback').textContent=fontWords[8]}
 finally{changingFont=false;listSlipFonts()}
}
async function favoriteFont(font,button){
 const enabled=!fontFavorites.has(font.id);button.disabled=true;
 try{
  await persistFont({setting:'favorite',font:font.id,enabled});
  if(enabled)fontFavorites.add(font.id);else fontFavorites.delete(font.id);
  listSlipFonts();el('fontFeedback').textContent=fontWords[7]+' · '+shortFace(font);
 }catch{el('fontFeedback').textContent=fontWords[8];button.disabled=false}
}
function listSlipFonts(){
 const root=el('fontList');root.replaceChildren();
 el('fontOriginal').setAttribute('aria-pressed',String(!activeFont));
 el('fontAll').setAttribute('aria-pressed',String(!favoritesOnly));
 el('fontSaved').setAttribute('aria-pressed',String(favoritesOnly));
 el('fontSaved').textContent=fontShort[2]+' ('+fontFavorites.size+')';
 const choices=favoritesOnly?slipFonts.filter(f=>fontFavorites.has(f.id)):slipFonts;
 if(!choices.length)root.textContent=fontWords[6];
 for(const font of choices){
  const row=document.createElement('div'),pick=document.createElement('button');
  row.className='fontRow';pick.type='button';pick.textContent=shortFace(font);pick.title=fontName(font);pick.setAttribute('aria-label',pick.title);
  pick.setAttribute('aria-pressed',String((font?.id||null)===(activeFont?.id||null)));pick.onclick=()=>changeSlipFont(font);
  bindFontSample(pick,font);row.append(pick);
  if(font){
   const star=document.createElement('button'),saved=fontFavorites.has(font.id);
   star.type='button';star.textContent=saved?'★':'☆';star.setAttribute('aria-pressed',String(saved));
   star.title=(saved?fontWords[5]:fontWords[4])+' · '+fontName(font);star.setAttribute('aria-label',star.title);
   star.onclick=()=>favoriteFont(font,star);row.append(star);
  }
  root.append(row);
 }
}
el('openFontPicker').textContent=el('fontTitle').textContent=fontShort[0];
el('fontAll').textContent=fontShort[1]+' ('+slipFonts.length+')';
el('fontOriginal').textContent=fontShort[3];el('fontOriginal').onclick=()=>changeSlipFont(null);
el('fontClose').setAttribute('aria-label',fontWords[9]);el('fontClose').onclick=closeFontPanel;
bindFontSample(el('fontOriginal'),null);
el('fontPicker').onpointerleave=clearFontSample;
el('fontPicker').onkeydown=e=>{if(e.key==='Escape'){closeFontPanel();el('openFontPicker').focus()}};
el('openFontPicker').onclick=()=>{if(el('fontPicker').open){closeFontPanel();return}favoritesOnly=fontFavorites.size>0;el('fontFeedback').textContent='';listSlipFonts();el('fontPicker').show();el('openFontPicker').setAttribute('aria-expanded','true')};
el('fontAll').onclick=()=>{clearFontSample();favoritesOnly=false;listSlipFonts()};
el('fontSaved').onclick=()=>{clearFontSample();favoritesOnly=true;listSlipFonts()};

for(const [id,index] of [['openFontPicker',0],['fontAll',1],['fontSaved',2],['fontOriginal',3]]){
 el(id).title=fontWords[index];el(id).setAttribute('aria-label',fontWords[index]);
}
