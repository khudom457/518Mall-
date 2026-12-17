const km=(k,e)=>document.documentElement.lang==='en'?e:k;
const byId=id=>document.getElementById(id);
const guide=byId('messengerGuide'),launch=byId('messengerForward');
launch.textContent=km('នាំចូលសំឡេងពី Messenger','Import voice from Messenger');
guide.querySelector('p').textContent=km('លើ Android ដំឡើង 518 Mall ពីម៉ឺនុយ Chrome ជាមុន។ ក្នុង Messenger ចុចជាប់សារសំឡេង រួចជ្រើស ចែករំលែក និង 518 Mall បើមាន។ បើឃើញតែឈ្មោះឆាត សូមប្រើឯកសារសំឡេងដែលបានរក្សាទុក។','On Android, install 518 Mall from the Chrome menu first. In Messenger, hold the voice message and choose Share and 518 Mall if offered. If only chats appear, import a saved copy of the recording.');
const choose=byId('messengerChoose');
choose.textContent=km('ជ្រើសសំឡេងដែលបានរក្សាទុក','Choose saved recording');
choose.onclick=()=>byId('voiceFile').click();
launch.onclick=()=>{
 guide.hidden=!guide.hidden;launch.setAttribute('aria-expanded',String(!guide.hidden));
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./share-worker.js').catch(()=>{});
const inbox=byId('messengerInbox'),draft=byId('inboxText');
byId('inboxTitle').textContent=km('ទទួលសារពី Messenger','Receive a Messenger message');
byId('inboxGuide').textContent=km('ចម្លងសារពី Messenger រួចបិទភ្ជាប់ខាងក្រោម។ លើ Android អ្នកក៏អាចដំឡើង 518 Mall ក្នុង Chrome ហើយជ្រើសវាពេលមានជម្រើសចែករំលែកទៅកម្មវិធីផ្សេង។','Copy a Messenger message and paste it below. On Android, install 518 Mall in Chrome to receive text when sharing to other apps is available.');
byId('inboxLabel').textContent=km('សារសម្រាប់ការបញ្ជាទិញ','Order message');
byId('inboxApply').textContent=km('បង្កើតបញ្ជាទិញពីសារនេះ','Create order from this message');
byId('inboxApply').onclick=()=>{
 if(!draft.value.trim()){draft.focus();return}
 byId('chat').value=draft.value;importChat();byId('person').scrollIntoView({block:'center'});
};
async function receiveShared(){
 const url=new URL(location.href);
 if(url.searchParams.has('shareError')){
  inbox.open=true;byId('inboxStatus').textContent=km('សូមបិទភ្ជាប់អត្ថបទ ឬជ្រើសឯកសារសំឡេង។','Paste the text or choose an audio file.');
  url.searchParams.delete('shareError');history.replaceState(null,'',url);return;
 }
 const isText=url.searchParams.has('sharedMessage');
 const param=isText?'sharedMessage':'sharedVoice';
 const id=url.searchParams.get(param);
 if(!id)return;
 if(!isText&&document.documentElement.classList.contains('off-voice')){url.searchParams.delete(param);history.replaceState(null,'',url);return}
 if(isText)inbox.open=true;else{byId('voiceSection').open=true;guide.hidden=false;launch.setAttribute('aria-expanded','true')}
 url.searchParams.delete(param);history.replaceState(null,'',url);
 try{
  if(!/^\d{13}-[a-f0-9-]{36}$/i.test(id)||Date.now()-Number(id.split('-')[0])>600000)throw Error();
  const cache=await caches.open('518-incoming-voice-v1');
  const key='/local-shared-voice/'+id;
  const response=await cache.match(key);
  if(!response)throw Error();
  if(isText){draft.value=await response.text();await cache.delete(key);inbox.scrollIntoView();draft.focus();return}
  const blob=await response.blob();await cache.delete(key);
  byId('voiceSection').scrollIntoView();await transcribeVoice(blob);
 }catch{if(isText){byId('inboxStatus').textContent=km('សូមចម្លងសារមកបិទភ្ជាប់ម្ដងទៀត។','Copy and paste the message again.');return}byId('voiceStatus').textContent=km('មិនអាចបើកសំឡេងដែលបានផ្ញើមក។ សូមចែករំលែកម្ដងទៀត ឬជ្រើសឯកសារសំឡេងក្រោម ២០ MB។','The shared audio could not be opened. Share again or choose a recording under 20 MB.')}
}
receiveShared();
