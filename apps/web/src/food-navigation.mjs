// A Food section belongs in browser history, not just React component state.
// Only known navigation sections can be opened; unrelated query parameters survive.
const key='secao';
export function foodSectionFromSearch(search,items,fallback='overview'){
  const requested=new URLSearchParams(search).get(key);
  return items.find(item=>item.path===requested)?.key??fallback;
}
export function foodSectionHref(currentHref,section,items){
  const url=new URL(currentHref);
  const item=items.find(entry=>entry.key===section);
  if(!item)throw Error('UNKNOWN_FOOD_SECTION');
  if(section==='overview')url.searchParams.delete(key);
  else url.searchParams.set(key,item.path);
  return url.pathname+url.search+url.hash;
}
