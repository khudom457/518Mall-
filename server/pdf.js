function makePdf(images,w=283.4646,h=425.1969,px=1200,py=1800){
 const encoder=new TextEncoder(),chunks=[],offsets=[0];
 let length=0;
 function write(value){const bytes=typeof value==='string'?encoder.encode(value):value;chunks.push(bytes);length+=bytes.length}
 function object(id){offsets[id]=length;write(id+' 0 obj\n')}
 write('%PDF-1.4\n');
 object(1);write('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
 object(2);write('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>\nendobj\n');
 images.forEach((image,i)=>{
  const id=3+i*3;
  object(id);write('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Label '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>\nendobj\n');
  const pixels=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
  object(id+1);write('<< /Type /XObject /Subtype /Image /Width '+px+' /Height '+py+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+pixels.length+' >>\nstream\n');write(pixels);write('\nendstream\nendobj\n');
  const paint='q '+w+' 0 0 '+h+' 0 0 cm /Label Do Q\n';
  object(id+2);write('<< /Length '+paint.length+' >>\nstream\n'+paint+'endstream\nendobj\n');
 });
 const start=length;
 write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const pos of offsets.slice(1))write(String(pos).padStart(10,'0')+' 00000 n \n');
 write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
 return new Blob(chunks,{type:'application/pdf'});
}
