import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react"
import { ImagePlus, LoaderCircle, Save, Trash2, Building2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { adminClient, AuthApiError, type Company, type CompanyBranding } from "@/lib/auth-client"
import { prepareCompanyImage } from "@/lib/company-branding-image"
import { CompanyProfileMedia } from "./company-profile-media"

type Props = {
  company: Company | null
  onClose: () => void
  onUpdated: (company: Company) => void
  onAccessRevoked: () => void
}

const EMPTY_BRAND: CompanyBranding = { logo: null, banner: null, description: "", website: "" }

/** Profile editor never changes status, permissions, subscriptions or tenant data. */
export function EditCompanyDialog({ company, onClose, onUpdated, onAccessRevoked }: Props) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [logo, setLogo] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [description, setDescription] = useState("")
  const [website, setWebsite] = useState("")
  const [readyCompanyId, setReadyCompanyId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState<"logo" | "banner" | null>(null)
  const [error, setError] = useState("")
  const originalBrand = useRef<CompanyBranding>(EMPTY_BRAND)
  const logoInput = useRef<HTMLInputElement>(null)
  const bannerInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!company) return
    let alive = true
    setName(company.name)
    setPhone(company.phone)
    setLogo(null)
    setBanner(null)
    setDescription("")
    setWebsite("")
    setError("")
    setReadyCompanyId(null)
    originalBrand.current = EMPTY_BRAND
    adminClient.companyDetails(company.id).then(({ details }) => {
      if (!alive) return
      const branding = details.branding ?? EMPTY_BRAND
      setLogo(branding.logo)
      setBanner(branding.banner)
      setDescription(branding.description)
      setWebsite(branding.website)
      originalBrand.current = branding
      setReadyCompanyId(company.id)
    }).catch(reason => {
      if (!alive) return
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível carregar o perfil.")
      }
    })
    return () => { alive = false }
  }, [company?.id, onAccessRevoked])

  async function handleImage(event: ChangeEvent<HTMLInputElement>, kind: "logo" | "banner") {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || saving || processing) return
    setProcessing(kind)
    setError("")
    try {
      const data = await prepareCompanyImage(file, kind)
      if (kind === "logo") setLogo(data)
      else setBanner(data)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível processar a imagem.")
    } finally {
      setProcessing(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!company || saving || processing || readyCompanyId !== company.id) return
    const normalizedName = name.trim().replace(/\s+/g, " ")
    const normalizedPhone = phone.trim()
    const normalizedDescription = description.trim()
    const normalizedWebsite = website.trim()
    if (normalizedName.length < 3 || normalizedName.length > 100) {
      setError("O nome deve ter entre 3 e 100 caracteres.")
      return
    }
    if (normalizedPhone && (!/^[+\d()\s-]{8,25}$/.test(normalizedPhone) ||
      (normalizedPhone.replace(/\D/g, "").length < 8 || normalizedPhone.replace(/\D/g, "").length > 15))) {
      setError("Informe um telefone brasileiro com DDD ou deixe vazio.")
      return
    }
    if (normalizedDescription.length > 280 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(normalizedDescription) ||
        /<\/?[a-z!]/i.test(normalizedDescription)) {
      setError("A descrição deve ter até 280 caracteres e não pode conter HTML.")
      return
    }
    if (normalizedWebsite) {
      try {
        const url = new URL(normalizedWebsite)
        if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) {
          throw new Error()
        }
      } catch {
        setError("Informe um site HTTPS válido ou deixe o campo vazio.")
        return
      }
    }

    const changes: {name?: string;phone?: string;logo?: string | null;banner?: string | null;description?: string;website?: string} = {}
    if (normalizedName !== company.name) changes.name = normalizedName
    if (normalizedPhone !== company.phone) changes.phone = normalizedPhone
    if (logo !== originalBrand.current.logo) changes.logo = logo
    if (banner !== originalBrand.current.banner) changes.banner = banner
    if (normalizedDescription !== originalBrand.current.description) changes.description = normalizedDescription
    if (normalizedWebsite !== originalBrand.current.website) changes.website = normalizedWebsite
    if (Object.keys(changes).length === 0) { onClose(); return }

    setSaving(true)
    setError("")
    try {
      const result = await adminClient.updateCompany(company.id, changes)
      onUpdated(result.company)
      onClose()
    } catch (reason) {
      if (reason instanceof AuthApiError && ["UNAUTHENTICATED", "FORBIDDEN", "MFA_ENROLLMENT_REQUIRED"].includes(reason.code)) {
        onAccessRevoked()
      } else {
        setError(reason instanceof Error ? reason.message : "Não foi possível salvar o perfil.")
      }
    } finally {
      setSaving(false)
    }
  }

  const ready = Boolean(company && readyCompanyId === company.id)
  return (
    <Dialog open={company !== null} onOpenChange={open => { if (!open && !saving && !processing) onClose() }}>
      <DialogContent data-company-edit-profile showCloseButton={!saving && !processing}
        className="flex max-h-[min(92dvh,760px)] w-[calc(100vw-1.25rem)] max-w-[990px] flex-col gap-0 overflow-hidden rounded-[22px] border-zinc-200 bg-white p-0 shadow-2xl sm:w-[calc(100vw-2rem)] sm:rounded-[26px]">
        <header className="shrink-0 border-b border-zinc-100 px-5 pb-4 pt-5 pr-14 sm:px-7 sm:pt-6">
          <DialogTitle className="text-[21px] font-semibold tracking-tight text-zinc-900 sm:text-[23px]">
            Editar perfil da empresa
          </DialogTitle>
          <DialogDescription className="mt-1 text-[12px] text-zinc-500">
            Personalize a aparência e as informações do negócio.
          </DialogDescription>
        </header>
        <form onSubmit={event => void submit(event)} className="flex min-h-0 flex-1 flex-col">
          <div data-company-profile-editor-body
            className="grid min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:#d9e4db_transparent] lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)]">
            <section data-company-profile-preview aria-label="Prévia do perfil da empresa"
              className="min-w-0 border-b border-zinc-100 bg-[#fafcfb] px-5 py-5 sm:px-7 lg:border-b-0 lg:border-r">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-[13px] font-semibold text-zinc-800">Identidade visual</p>
                <span className="text-[11px] text-zinc-400">Prévia</span>
              </div>
              <div className="overflow-hidden rounded-[18px] border border-zinc-200 bg-white shadow-[0_4px_16px_rgba(29,56,35,.045)]">
                <CompanyProfileMedia name={name || company?.name || "Empresa"} logo={logo} banner={banner} compact />
                <div className="px-5 pb-4 pt-1 sm:px-6">
                  <p className="break-words text-[16px] font-semibold tracking-tight text-zinc-900">
                    {name || "Nome da empresa"}
                  </p>
                  <p className="mt-1 line-clamp-2 break-words text-[12px] leading-relaxed text-zinc-500">
                    {description || "A descrição do negócio aparecerá aqui."}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <Button type="button" variant="outline"
                  className="h-10 min-w-0 gap-2 rounded-xl border-zinc-200 bg-white px-2 text-[12px] font-medium shadow-none hover:bg-zinc-50"
                  disabled={!ready || saving || !!processing} onClick={() => logoInput.current?.click()}>
                  {processing === "logo" ? <LoaderCircle className="size-4 shrink-0 animate-spin"/> : <ImagePlus className="size-4 shrink-0"/>}
                  Alterar logo
                </Button>
                <Button type="button" variant="outline"
                  className="h-10 min-w-0 gap-2 rounded-xl border-zinc-200 bg-white px-2 text-[12px] font-medium shadow-none hover:bg-zinc-50"
                  disabled={!ready || saving || !!processing} onClick={() => bannerInput.current?.click()}>
                  {processing === "banner" ? <LoaderCircle className="size-4 shrink-0 animate-spin"/> : <ImagePlus className="size-4 shrink-0"/>}
                  Alterar banner
                </Button>
              </div>
              {(logo || banner) && <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {logo && <Button type="button" variant="ghost" size="sm"
                  className="h-8 gap-1 px-2 text-[11px] text-zinc-500 hover:text-red-600"
                  disabled={!ready || saving || !!processing} onClick={() => setLogo(null)}>
                  <Trash2 className="size-3.5"/> Remover logo
                </Button>}
                {banner && <Button type="button" variant="ghost" size="sm"
                  className="h-8 gap-1 px-2 text-[11px] text-zinc-500 hover:text-red-600"
                  disabled={!ready || saving || !!processing} onClick={() => setBanner(null)}>
                  <Trash2 className="size-3.5"/> Remover banner
                </Button>}
              </div>}
              <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                tabIndex={-1} aria-label="Selecionar logo" onChange={event => void handleImage(event, "logo")} />
              <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                tabIndex={-1} aria-label="Selecionar banner" onChange={event => void handleImage(event, "banner")} />
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
                PNG, JPG ou WebP. Recorte e otimização automáticos.
              </p>
            </section>
            <section aria-label="Dados do perfil"
              className="min-w-0 space-y-4 bg-white px-5 py-5 sm:px-7">
              <p className="text-[13px] font-semibold text-zinc-800">Dados da empresa</p>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="edit-company-name" className="text-[12px] font-medium text-zinc-700">Nome da empresa</label>
                  <Input id="edit-company-name" required minLength={3} maxLength={100} value={name}
                    onChange={event => setName(event.target.value)} disabled={!ready || saving}
                    className="h-10 rounded-xl border-zinc-200 shadow-none focus-visible:border-[#96caa3] focus-visible:ring-[#e1f1e5]"/>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="edit-company-phone" className="text-[12px] font-medium text-zinc-700">
                    Telefone <span className="font-normal text-zinc-400">(opcional)</span>
                  </label>
                  <Input id="edit-company-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={25}
                    placeholder="(17) 99999-9999" value={phone}
                    onChange={event => setPhone(event.target.value)} disabled={!ready || saving}
                    className="h-10 rounded-xl border-zinc-200 shadow-none focus-visible:border-[#96caa3] focus-visible:ring-[#e1f1e5]"/>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="edit-company-description" className="text-[12px] font-medium text-zinc-700">Sobre a empresa</label>
                    <span className="text-[11px] tabular-nums text-zinc-400">{description.length}/280</span>
                  </div>
                  <Textarea id="edit-company-description" rows={3} maxLength={280} value={description}
                    placeholder="Apresente seu negócio em poucas palavras..."
                    onChange={event => setDescription(event.target.value)} disabled={!ready || saving}
                    className="min-h-20 resize-y rounded-xl border-zinc-200 text-[13px] shadow-none focus-visible:border-[#96caa3] focus-visible:ring-[#e1f1e5]"/>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="edit-company-website" className="text-[12px] font-medium text-zinc-700">
                    Site <span className="font-normal text-zinc-400">(opcional)</span>
                  </label>
                  <Input id="edit-company-website" type="url" inputMode="url" maxLength={2048} autoComplete="url"
                    placeholder="https://suaempresa.com.br" value={website}
                    onChange={event => setWebsite(event.target.value)} disabled={!ready || saving}
                    className="h-10 rounded-xl border-zinc-200 shadow-none focus-visible:border-[#96caa3] focus-visible:ring-[#e1f1e5]"/>
                </div>
              </div>
              <p className="border-t border-zinc-100 pt-3 text-[11px] leading-relaxed text-zinc-500">
                Essas informações aparecem na página de detalhes da empresa.
              </p>
            </section>
          </div>
          {error && <p role="alert" className="mx-5 mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-[12px] text-destructive sm:mx-7">{error}</p>}
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-100 bg-white px-5 py-3 sm:px-7">
            <Button type="button" variant="ghost" disabled={saving || !!processing} onClick={onClose}
              className="h-10 rounded-xl px-4 text-[12px] text-zinc-600 hover:bg-zinc-100">Cancelar</Button>
            <Button type="submit" disabled={!ready || saving || !!processing}
              className="h-10 gap-2 rounded-xl bg-[#a7df91] px-5 text-[12px] font-semibold text-[#245336] hover:bg-[#96d581]">
              {saving ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {saving ? "Salvando..." : "Salvar alterações"}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  )
}
