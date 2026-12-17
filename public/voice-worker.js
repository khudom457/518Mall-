// Seanghay Yath's Khmer Whisper small v2, ONNX export by uddompang (Apache-2.0).
let recognizer;
const sampleRate=16000;
function energy(samples,start,end){
 let sum=0;
 for(let i=start;i<end;i++)sum+=samples[i]*samples[i];
 return sum/Math.max(1,end-start);
}
function* segments(samples){
 let start=0;
 while(start<samples.length){
  let end=Math.min(start+20*sampleRate,samples.length);
  if(end<samples.length){
   // Prefer a pause near the end of the window.
   let best=Infinity;
   for(let i=end-2*sampleRate;i+320<=Math.min(start+20*sampleRate,samples.length);i+=320){
    const e=energy(samples,i,i+320);
    if(e<best){best=e;end=i+160}
   }
  }
  yield samples.subarray(start,end);
  start=end;
 }
}
function readable(text){
 const repeated=/(.{2,20}?)\1{5,}/u;
 return /[ក-អ០-៩0-9]/u.test(text)&&!repeated.test(text.replace(/\s+/g,' '));
}
self.onmessage=async({data:samples})=>{
 try{
  if(!recognizer){
   const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
   env.allowLocalModels=false;
   env.backends.onnx.wasm.numThreads=1;
   recognizer=await pipeline('automatic-speech-recognition','uddompang/whisper-small-khmer-v2-onnx',{
    device:'wasm',dtype:'q8',progress_callback:event=>{
     if(event.status==='progress')self.postMessage({stage:'model',percent:Math.round(event.progress)})
    }
   });
  }
  const parts=[];
  for(const clip of segments(samples)){
   if(energy(clip,0,clip.length)<1e-8)continue;
   self.postMessage({stage:'listen'});
   const options={language:'khmer',task:'transcribe',return_timestamps:false,max_new_tokens:192};
   let result=await recognizer(clip,options);
   if(!readable(result.text))result=await recognizer(clip,{...options,num_beams:2,repetition_penalty:1.15});
   if(!readable(result.text)){self.postMessage({stage:'unclear'});return}
   parts.push(result.text.trim());
  }
  if(!parts.length){self.postMessage({stage:'unclear'});return}
  self.postMessage({stage:'done',text:parts.join(' ')});
 }catch{self.postMessage({stage:'error'})}
};
