import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useEffect, useState, type FormEvent } from 'react';
import { passkeyAuth } from './passkey-client';

type Key = { id:string; name?:string|null; createdAt?:string|Date|null; aaguid?:string|null };
export default function PasskeySettings() {
  const [enabled,setEnabled]=useState(false);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [keys,setKeys]=useState<Key[]>([]);
  const [password,setPassword]=useState('');
  const [name,setName]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    let active=true;
    const init=async()=>{
      try{
        const response=await fetch('/api/auth/capabilities',{credentials:'include',cache:'no-store'});
        if(!response.ok)throw Error('unavailable');
        const data=await response.json() as {passkeys?:boolean};
        if(!active)return;
        setEnabled(data.passkeys===true);
        if(data.passkeys===true){
          const result=await passkeyAuth.passkey.listUserPasskeys();
          if(!active)return;
          if(result.error)throw Error('Falha ao consultar as chaves cadastradas.');
          setKeys((result.data??[]) as Key[]);
        }
      }catch{if(active)setError('Não foi possível consultar suas passkeys.');}
      finally{if(active)setLoading(false);}
    };
    void init();return()=>{active=false;};
  },[]);
  async function refresh(){
    const response=await passkeyAuth.passkey.listUserPasskeys();
    if(response.error)throw Error('Não foi possível atualizar suas chaves.');
    setKeys((response.data??[]) as Key[]);
  }
  async function stepup(){
    if(password.length<1)throw Error('Informe sua senha atual para autorizar a alteração.');
    const res=await fetch('/api/passkeys/authorize',{
      method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({password}),
    });
    if(!res.ok)throw Error(res.status===429?'Muitas tentativas. Tente novamente em quinze minutos.':
      res.status===403?'Senha incorreta ou confirmação MFA pendente.':'Não foi possível autorizar a alteração.');
  }
  async function add(event:FormEvent){
    event.preventDefault();setError('');setNotice('');setBusy(true);
    try{
      if(!window.isSecureContext)throw Error('Passkeys precisam de HTTPS ou localhost confiável.');
      await stepup();
      const result=await passkeyAuth.passkey.addPasskey({name:name.trim()||'Meu dispositivo'});
      if(result.error)throw Error('O navegador não conseguiu registrar a passkey. Verifique o autenticador.');
      setName('');setPassword('');
      await refresh();setNotice('Passkey cadastrada neste dispositivo.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível registrar a passkey.');}
    finally{setBusy(false);}
  }
  async function remove(id:string){
    setError('');setNotice('');setBusy(true);
    try{
      await stepup();
      const result=await passkeyAuth.passkey.deletePasskey({id});
      if(result.error)throw Error('Não foi possível excluir a passkey.');
      setPassword('');await refresh();setNotice('Passkey revogada.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível revogar a passkey.');}
    finally{setBusy(false);}
  }
  if(loading)return <section aria-label="Passkeys"><p role="status">Consultando passkeys…</p></section>;
  if(!enabled)return null;
  return <section aria-labelledby="passkeys-heading">
    <h2 id="passkeys-heading">Entrar com passkey</h2>
    <p className="description">Use a biometria, o PIN do dispositivo ou uma chave de segurança. A senha atual ainda é exigida para cadastrar ou remover uma passkey.</p>
    {keys.length>0 && <div aria-label="Passkeys cadastradas"><h3>Dispositivos confiáveis</h3>
      <ul>{keys.map(item=><li key={item.id}>
        <strong>{item.name||'Passkey cadastrada'}</strong>{' '}
        <Button type="button" disabled={busy||!password} onClick={()=>void remove(item.id)} variant="ghost">Revogar</Button>
      </li>)}</ul>
    </div>}
    <form onSubmit={add}>
      <Label htmlFor="passkey-name">Nome do dispositivo (opcional)</Label>
      <div className="input-wrap plain"><Input id="passkey-name" type="text" maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Meu celular"/></div>
      <Label htmlFor="passkey-password">Senha atual para autorizar alterações</Label>
      <div className="input-wrap plain"><Input id="passkey-password" type="password" autoComplete="current-password" maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></div>
      <Button className="action" type="submit" disabled={busy} variant="ghost">{busy?'Aguarde…':'Cadastrar nova passkey'}</Button>
    </form>
    {error && <p role="alert" className="feedback error">{error}</p>}
    {notice && <p role="status" className="feedback">{notice}</p>}
    <p className="hint">Para Superadmin, a passkey não substitui a confirmação TOTP obrigatória da plataforma.</p>
  </section>;
}
