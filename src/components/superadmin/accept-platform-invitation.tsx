import { useEffect, useState, type FormEvent } from "react"
import { ArrowLeft, CheckCircle2, Clock3, KeyRound, Loader2, LockKeyhole, MessageCircle, ShieldCheck, UserRoundCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { LoginForm } from "@/components/login-form"
import {
  platformInvitationClient, type AuthUser, type PlatformAdminRole, type PlatformInvitePreview,
} from "@/lib/auth-client"

const label:Record<PlatformAdminRole,string>={owner:"Proprietário",admin:"Administrador",viewer:"Leitura"}
const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"full",timeStyle:"short"})

export function AcceptPlatformInvitation({token,user,onAuthenticated,onComplete,onLogout}:{
  token:string
  user:AuthUser|null
  onAuthenticated:(value:AuthUser)=>void
  onComplete:()=>void
  onLogout:()=>Promise<void>
}) {
  const [details,setDetails]=useState<PlatformInvitePreview|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState("")
  const [busy,setBusy]=useState(false)
  const [sent,setSent]=useState(false)
  const [password,setPassword]=useState("")
  const [confirm,setConfirm]=useState("")
  const [code,setCode]=useState("")
  const [sentNotice,setSentNotice]=useState("")

  useEffect(()=>{
    let live=true
    setDetails(null)
    setLoading(true)
    setError("")
    setSent(false)
    platformInvitationClient.preview(token)
      .then(result=>{if(live)setDetails(result.invitation)})
      .catch(reason=>{if(live)setError(reason instanceof Error?reason.message:"Convite indisponível.")})
      .finally(()=>{if(live)setLoading(false)})
    return ()=>{live=false}
  },[token])

  async function sendOtp(){
    if(busy)return
    setBusy(true)
    setError("")
    setSentNotice("")
    try{
      const result=await platformInvitationClient.startOtp(token)
      setSent(true)
      setSentNotice(result.message+" Confira o WhatsApp indicado no convite.")
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível enviar o código.")}
    finally{setBusy(false)}
  }

  async function accept(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy||!details)return
    if(!details.existingAccount){
      if(password!==confirm){setError("As senhas não coincidem.");return}
      if(password.length<12||password.length>128){setError("A senha deve conter entre 12 e 128 caracteres.");return}
      if(!sent || !/^\d{6}$/.test(code)){setError("Confirme o código de seis dígitos do WhatsApp.");return}
    }
    setBusy(true)
    setError("")
    try{
      const result=await platformInvitationClient.accept(token,password,code.trim()||undefined)
      setPassword("")
      setConfirm("")
      setCode("")
      onAuthenticated(result.user)
      onComplete()
    }catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível aceitar o convite.")}
    finally{setBusy(false)}
  }

  const wrongUser=Boolean(user && details && user.email.toLowerCase()!==details.email.toLowerCase())
  const newAccount=Boolean(details && !details.existingAccount)

  return <main data-planora-ios-invite="true" className="flex min-h-svh items-center justify-center bg-white px-4 py-8 sm:px-6" aria-label="Aceitar convite administrativo">
    <div className="w-full max-w-[520px] space-y-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[18px] font-bold tracking-[-.065em]">
          <span className="flex size-9 items-center justify-center rounded-xl bg-[#14784c] text-white">
            <ShieldCheck className="size-5"/>
          </span>
          Planora<span className="-ml-2 text-[#168451]">.</span>
        </div>
        <span className="rounded-full border border-[#dbe9df] bg-[#f8fcf9] px-3 py-1.5 text-[11px] font-medium text-[#2d754f]">
          Convite seguro
        </span>
      </header>
      <Card className="gap-0 overflow-hidden rounded-[24px] border-[#e3eae5] bg-white py-0 shadow-[0_14px_60px_-35px_rgba(25,88,51,.2)]">
        <CardHeader className="space-y-3 border-b border-[#e6eee8] bg-gradient-to-br from-[#f1faf3] via-white to-white px-6 py-7 sm:px-8">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-[#d2e9da] bg-white text-[#137e4c]">
            <UserRoundCheck className="size-5"/>
          </div>
          <h1 className="text-[23px] font-semibold tracking-[-.055em]">Convite para administrar o Planora</h1>
          <p className="max-w-sm text-[12px] leading-relaxed text-muted-foreground">
            Você foi convidado a integrar a administração da plataforma. Confirme sua identidade para receber o acesso.
          </p>
        </CardHeader>
        <CardContent className="space-y-5 px-6 py-6 sm:px-8">
          {loading && <p role="status" className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin"/> Verificando validade do convite...
          </p>}
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{error}</p>}

          {details && !loading && <>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[#e6eee8] bg-[#fcfdfc] p-3">
                <p className="text-[10px] text-muted-foreground">Cargo convidado</p>
                <p className="mt-1 text-[13px] font-semibold">{label[details.role]}</p>
              </div>
              <div className="rounded-xl border border-[#e6eee8] bg-[#fcfdfc] p-3">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 className="size-3"/> Prazo de aceitação</p>
                <p className="mt-1 text-[11px] font-medium">{date.format(new Date(details.expiresAt))}</p>
              </div>
            </div>
            <p className="break-all rounded-lg border border-[#edf0ee] bg-[#fafbfa] px-3 py-2 text-[12px]">
              <span className="mr-2 text-muted-foreground">Conta:</span>{details.email}
            </p>

            {wrongUser ? <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-[12px] font-semibold text-amber-900">Você está conectado a outra conta</p>
              <p className="text-[11px] text-amber-800">Saia da conta atual e entre com o e-mail do convite para continuar.</p>
              <Button type="button" variant="outline" size="sm" onClick={()=>void onLogout()}>Trocar de conta</Button>
            </div> : details.existingAccount && !user ? <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12px] font-medium"><KeyRound className="size-4 text-[#16804f]"/> Entre na sua conta existente</div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                O convite não altera sua senha. Entre com este e-mail e seu autenticador, se configurado.
              </p>
              <LoginForm onAuthenticated={onAuthenticated}/>
            </div> : newAccount && !user && !details.signupAllowed ?
              <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="flex items-center gap-2 text-[12px] font-semibold text-amber-900">
                  <LockKeyhole className="size-4"/> Cadastro aguardando verificação
                </p>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  A integração Meta WhatsApp precisa estar habilitada para cadastrar novos administradores.
                  Peça ao proprietário para confirmar a configuração ou reemitir o convite.
                  Por segurança, um link sozinho não cria uma conta administrativa.
                </p>
              </div> : <form className="space-y-4" onSubmit={event=>void accept(event)}>
              {newAccount ? <>
                <div className="space-y-2 rounded-xl border border-[#dcebe1] bg-[#f8fcf9] p-4">
                  <p className="flex items-center gap-2 text-[12px] font-semibold">
                    <MessageCircle className="size-4 text-[#17804f]"/> Verifique seu WhatsApp
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Enviaremos um código de seis dígitos ao número que termina em {details.phoneHint ?? "••••"}.
                    O código expira em cinco minutos e não substitui o autenticador.
                  </p>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void sendOtp()}>
                    {busy?<Loader2 className="size-3.5 animate-spin"/>:<MessageCircle className="size-3.5"/>}
                    {sent?"Solicitar novo código":"Enviar código de verificação"}
                  </Button>
                  {sentNotice && <p role="status" className="flex gap-2 text-[11px] text-[#167849]">
                    <CheckCircle2 className="size-4 shrink-0"/>{sentNotice}
                  </p>}
                  {sent && <>
                    <label htmlFor="platform-accept-otp" className="block text-[11px] font-semibold">Código recebido</label>
                    <Input id="platform-accept-otp" inputMode="numeric" autoComplete="one-time-code" required
                      placeholder="000000" minLength={6} maxLength={6} pattern="[0-9]{6}"
                      disabled={busy} value={code} onChange={e=>setCode(e.target.value)}/>
                  </>}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="platform-accept-password" className="text-[11px] font-semibold">Crie sua senha</label>
                  <Input id="platform-accept-password" type="password" required minLength={12} maxLength={128}
                    autoComplete="new-password" disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}
                    placeholder="12 a 128 caracteres"/>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="platform-accept-confirm" className="text-[11px] font-semibold">Repita a senha</label>
                  <Input id="platform-accept-confirm" type="password" required autoComplete="new-password" disabled={busy}
                    value={confirm} onChange={e=>setConfirm(e.target.value)}/>
                </div>
              </> : <>
                <div className="space-y-1.5">
                  <label htmlFor="platform-accept-password" className="text-[11px] font-semibold">Confirme sua senha atual</label>
                  <Input id="platform-accept-password" type="password" required autoComplete="current-password"
                    disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/>
                </div>
                {user?.mfaEnabled && <div className="space-y-1.5">
                  <label htmlFor="platform-accept-mfa" className="text-[11px] font-semibold">Código do autenticador</label>
                  <Input id="platform-accept-mfa" required autoComplete="one-time-code" disabled={busy}
                    value={code} onChange={e=>setCode(e.target.value)} placeholder="MFA ou recuperação"/>
                </div>}
              </>}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Após aceitar, a configuração de MFA será obrigatória antes de acessar o Superadmin em produção.
              </p>
              <Button type="submit" disabled={busy||(newAccount&&!sent)||!password||(newAccount&&!code)||(Boolean(user?.mfaEnabled)&&!code)}
                className="w-full bg-[#15794b] text-white hover:bg-[#11633e]">
                {busy?<Loader2 className="size-4 animate-spin"/>:<ShieldCheck className="size-4"/>}
                {newAccount?"Criar conta e aceitar convite":"Aceitar convite administrativo"}
              </Button>
            </form>}
          </>}
          <Button type="button" size="sm" variant="ghost" className="w-full text-[11px] text-muted-foreground" onClick={onComplete}>
            <ArrowLeft className="size-3.5"/> Voltar ao Planora
          </Button>
        </CardContent>
      </Card>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        Link de uso único. Não compartilhe códigos, senhas ou este convite publicamente.
      </p>
    </div>
  </main>
}
