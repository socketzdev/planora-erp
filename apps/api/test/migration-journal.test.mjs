import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';

const root=new URL('../migrations/',import.meta.url);

test('every committed SQL migration is registered once and in order in the Drizzle journal',async()=>{
  const raw=await readFile(new URL('meta/_journal.json',root),'utf8');
  const journal=JSON.parse(raw);
  const entries=journal.entries;
  assert.ok(Array.isArray(entries)&&entries.length>0);
  const names=(await readdir(root)).filter(name=>/^\d{4}_.+\.sql$/.test(name))
    .map(name=>name.slice(0,-4)).sort();
  const tags=entries.map(entry=>entry.tag);
  assert.deepEqual(tags,[...new Set(tags)],'duplicate migration journal tags');
  assert.deepEqual([...tags].sort(),names,'missing or untracked SQL migrations');
  for(let i=0;i<entries.length;i++){
    assert.equal(entries[i].idx,i,'out-of-order migration journal index');
    assert.equal(entries[i].version,'7');
    assert.equal(entries[i].breakpoints,true);
    if(i>0)assert.ok(entries[i].when>entries[i-1].when,'non-increasing journal timestamp');
    assert.match(entries[i].tag,new RegExp('^'+String(i).padStart(4,'0')+'_'));
  }
});
