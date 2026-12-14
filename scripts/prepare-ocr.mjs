import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,copyFile,readdir,access} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const tess=join(root,'node_modules','tesseract.js');
const tessRequire=createRequire(join(tess,'package.json'));
let core;try{core=dirname(tessRequire.resolve('tesseract.js-core/package.json'));}catch{core=dirname(tessRequire.resolve('tesseract.js-core'));}
const dest=join(root,'public','ocr');
await mkdir(join(dest,'core'),{recursive:true});await mkdir(join(dest,'lang'),{recursive:true});
await copyFile(join(tess,'dist','worker.min.js'),join(dest,'worker.min.js'));
const files=(await readdir(core)).filter(f=>/^tesseract-core.*\.wasm(?:\.js)?$/.test(f));
if(!files.length)throw Error('OCR engine assets missing.');
for(const file of files)await copyFile(join(core,file),join(dest,'core',file));
await copyFile(join(root,'node_modules','@tesseract.js-data','eng','4.0.0_best_int','eng.traineddata.gz'),join(dest,'lang','eng.traineddata.gz'));
console.log('Browser OCR engine and English language assets prepared.');
