import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,unlinkSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {measureBuild,enforceBudgets} from '../scripts/check-bundle-budgets.mjs';

test('CI controla tamanho gzip e evita retorno a bundle de uma peça só',()=>{
  const dir=mkdtempSync(join(tmpdir(),'planora-bundles-'));
  try{
    const assets=join(dir,'assets');mkdirSync(assets);
    for(const name of ['index','FoodDashboard','PlatformDashboard','PlatformShell',
      'FoodMesasPage','PlatformAIPage','FoodAIPage'])
      writeFileSync(join(assets,name+'-build.js'),'export const ok = true;');
    writeFileSync(join(assets,'index-build.css'),'body{margin:0}');
    const report=measureBuild(dir);
    assert.equal(report.lazyChunks,6);
    assert.equal(enforceBudgets(report),true);
    assert.throws(()=>enforceBudgets({...report,entryJs:102401}),/BUNDLE_BUDGET_EXCEEDED/);
    assert.throws(()=>enforceBudgets({...report,entryCss:-1}),/BUNDLE_BUDGET_EXCEEDED/);
    unlinkSync(join(assets,'FoodAIPage-build.js'));
    assert.throws(()=>measureBuild(dir),/BUNDLE_CHUNK_MISSING_OR_DUPLICATED/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
