import {readFileSync,readdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

// Gzip de artefatos reais do build: não é uma estimativa de latência do navegador.
const lazyChunks=['PlatformDashboard','PlatformShell','FoodDashboard','FoodMesasPage','PlatformAIPage','FoodAIPage'];
// Tailwind CSS 4 + shadcn/ui generate one shared, tree-shaken stylesheet.
// Previous 14 KiB ceiling described the pre-Tailwind entry and no longer fits.
// Keep an explicit 32 KiB CSS ceiling; measured migration baseline was 22,031 B gzip.
export const maxGzipBytes={entryJs:102400,foodJs:40960,entryCss:32768};
function findAsset(names,prefix,ext){
  const found=names.filter(n=>n.startsWith(prefix+'-')&&n.endsWith('.'+ext));
  if(found.length!==1)throw Error('BUNDLE_CHUNK_MISSING_OR_DUPLICATED: '+prefix+'.'+ext);
  return found[0];
}
export function measureBuild(distDir){
  const dir=resolve(distDir,'assets'),files=readdirSync(dir);
  const compressed=(name,ext)=>gzipSync(readFileSync(resolve(dir,findAsset(files,name,ext)))).byteLength;
  for(const name of lazyChunks)findAsset(files,name,'js');
  return {entryJs:compressed('index','js'),foodJs:compressed('FoodDashboard','js'),
    entryCss:compressed('index','css'),lazyChunks:lazyChunks.length};
}
export function enforceBudgets(report,limits=maxGzipBytes){
  for(const [name,limit] of Object.entries(limits))
    if(!Number.isSafeInteger(report[name])||report[name]<0||report[name]>limit)
      throw Error(`BUNDLE_BUDGET_EXCEEDED: ${name} gzip=${report[name]} limit=${limit}`);
  return true;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const report=measureBuild(process.argv[2]??'apps/web/dist');
    enforceBudgets(report);
    console.info('Planora JS/CSS gzip budgets: OK',JSON.stringify(report));
  }catch(error){console.error(error instanceof Error?error.message:'BUNDLE_CHECK_FAILED');process.exitCode=1;}
}
