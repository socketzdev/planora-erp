// Keep identity writes on a dedicated PostgreSQL login, never on planora_runtime.
// Do not accept libpq parameters that could override the URL's authenticated user.
export function identityDatabaseUrlAllowed(runtimeUrl:string,identityUrl:string):boolean{
 try{
  const a=new URL(runtimeUrl),b=new URL(identityUrl);
  // PostgreSQL decodes percent-escapes before authentication. Compare effective
  // secrets rather than URL-encoded text to prevent equivalent-password bypasses.
  const runtimeSecret=decodeURIComponent(a.password),identitySecret=decodeURIComponent(b.password);
  const overrides=new Set(['user','password','host','hostaddr','port','dbname','database','service','options']);
  if([...a.searchParams.keys(),...b.searchParams.keys()].some(k=>overrides.has(k.toLowerCase())))return false;
  const port=(u:URL)=>u.port||'5432';
  return ['postgres:','postgresql:'].includes(a.protocol)&&a.protocol===b.protocol
    &&a.username==='planora_runtime'&&b.username==='planora_identity'
    &&runtimeSecret.length>0&&identitySecret.length>0&&runtimeSecret!==identitySecret
    &&a.hostname.length>0&&a.hostname===b.hostname&&port(a)===port(b)&&a.pathname===b.pathname&&a.pathname!=='/'
    &&a.search===b.search&&!a.hash&&!b.hash;
 }catch{return false;}
}
