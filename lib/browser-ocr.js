// OCR runs on the user's device. All engine and language assets are served from this app.
export async function readReceiptImage(file,{onProgress=()=>{},signal}={}){
  if(!file||!['image/png','image/jpeg','image/webp','image/bmp'].includes(file.type)||file.size>12*1024*1024)throw Error('Choose a PNG, JPG, WEBP or BMP receipt under 12 MB.');
  const bitmap=await createImageBitmap(file);let canvas;
  try{if(bitmap.width*bitmap.height>40000000)throw Error('Image is too large. Crop the screenshot and try again.');const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);}finally{bitmap.close();}
  if(signal?.aborted)throw Error('Scan cancelled.');
  const {createWorker}=await import('tesseract.js');
  const origin=window.location.origin;let worker,aborted=false;const abort=()=>{aborted=true;worker?.terminate().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
  try{worker=await createWorker('eng',1,{workerPath:origin+'/ocr/worker.min.js',corePath:origin+'/ocr/core',langPath:origin+'/ocr/lang',workerBlobURL:false,logger:m=>onProgress(m.status,m.progress)});if(aborted||signal?.aborted)throw Error('Scan cancelled.');const result=await worker.recognize(canvas);if(aborted)throw Error('Scan cancelled.');return {text:result.data.text||'',confidence:result.data.confidence};}finally{signal?.removeEventListener('abort',abort);if(worker)await worker.terminate().catch(()=>{});}
}
