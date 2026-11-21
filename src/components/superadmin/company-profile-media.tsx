import { Building2, Pencil } from "lucide-react"

type Props = {
  name: string
  logo?: string | null
  banner?: string | null
  compact?: boolean
  mobileDetails?: boolean
  onEditLogo?: () => void
  onEditBanner?: () => void
  imageBusy?: boolean
}

export function CompanyProfileMedia({
  name, logo, banner, compact = false, mobileDetails = false, onEditLogo, onEditBanner, imageBusy = false,
}: Props) {
  return <div data-company-profile-media className={"group/profile relative " + (mobileDetails ? "pb-8 sm:pb-10" : "pb-10")}>
    <div data-company-profile-banner
      className={"relative overflow-hidden rounded-t-2xl bg-gradient-to-br from-[#deefdf] via-[#eef7ef] to-[#c8e3cf] " +
        (compact ? "h-36 sm:h-44" : mobileDetails ? "h-32 sm:h-52" : "h-40 sm:h-52")}>
      {banner ? <img src={banner} alt={"Banner da empresa " + name}
        className="absolute inset-0 h-full w-full object-cover" /> :
        <div aria-hidden="true" className="absolute inset-0 opacity-70">
          <div className="absolute -right-12 -top-20 size-64 rounded-full bg-white/50 blur-3xl" />
          <div className="absolute -bottom-24 left-1/4 size-60 rounded-full bg-[#a8d8b5]/50 blur-3xl" />
        </div>}
      {onEditBanner && <button type="button" data-company-quick-banner
        aria-label="Alterar banner da empresa" title="Alterar banner" disabled={imageBusy}
        onClick={onEditBanner}
        className="absolute right-3 top-3 z-10 flex size-11 items-center justify-center rounded-full border border-white/80 bg-white/95 text-zinc-700 shadow-sm transition-all hover:scale-105 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#75b887] disabled:cursor-wait disabled:opacity-50 sm:right-4 sm:top-4 sm:size-9 sm:opacity-75 sm:group-hover/profile:opacity-100">
        <Pencil className="size-4" aria-hidden="true" />
      </button>}
    </div>
    <div data-company-profile-logo
      className={"absolute bottom-0 sm:left-7 " + (compact ? "left-5 size-20" : mobileDetails ? "left-4 size-[76px] sm:size-24" : "left-5 size-24")}>
      <div className="flex size-full items-center justify-center overflow-hidden rounded-full border-[5px] border-white bg-[#ecf5ee] text-[#568667] shadow-[0_5px_18px_rgba(30,68,40,.12)]">
        {logo ? <img src={logo} alt={"Logo da empresa " + name} className="size-full object-cover" /> :
          <Building2 className={compact ? "size-8" : "size-10"} aria-hidden="true" />}
      </div>
      {onEditLogo && <button type="button" data-company-quick-logo
        aria-label="Alterar logo da empresa" title="Alterar logo" disabled={imageBusy}
        onClick={onEditLogo}
        className="absolute -bottom-1 -right-1 z-10 flex size-10 items-center justify-center rounded-full border-[3px] border-white bg-[#e3f3e5] text-[#3b8452] shadow-sm transition-all hover:scale-105 hover:bg-[#d2ebd7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#75b887] disabled:cursor-wait disabled:opacity-50 sm:size-9">
        <Pencil className="size-3.5" aria-hidden="true" />
      </button>}
    </div>
  </div>
}
