import { Building2 } from "lucide-react"

type Props = {
  name: string
  logo?: string | null
  banner?: string | null
  compact?: boolean
}

export function CompanyProfileMedia({ name, logo, banner, compact = false }: Props) {
  return <div data-company-profile-media className="relative pb-10">
    <div data-company-profile-banner
      className={"relative overflow-hidden rounded-t-2xl bg-gradient-to-br from-[#deefdf] via-[#eef7ef] to-[#c8e3cf] " +
        (compact ? "h-36 sm:h-44" : "h-40 sm:h-52")}>
      {banner ? <img src={banner} alt={"Banner da empresa " + name}
        className="absolute inset-0 h-full w-full object-cover" /> :
        <div aria-hidden="true" className="absolute inset-0 opacity-70">
          <div className="absolute -right-12 -top-20 size-64 rounded-full bg-white/50 blur-3xl" />
          <div className="absolute -bottom-24 left-1/4 size-60 rounded-full bg-[#a8d8b5]/50 blur-3xl" />
        </div>}
    </div>
    <div data-company-profile-logo
      className={"absolute bottom-0 left-5 flex items-center justify-center overflow-hidden rounded-full border-[5px] border-white bg-[#ecf5ee] text-[#568667] shadow-[0_5px_18px_rgba(30,68,40,.12)] sm:left-7 " +
        (compact ? "size-20" : "size-24")}>
      {logo ? <img src={logo} alt={"Logo da empresa " + name} className="size-full object-cover" /> :
        <Building2 className={compact ? "size-8" : "size-10"} aria-hidden="true" />}
    </div>
  </div>
}
