import { Building2, CalendarDays, Layers3, MessageCircle, Pencil, Phone, Power } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Company } from "@/lib/auth-client"
import { whatsappChatUrl } from "@/lib/integration-links"

const formatDate = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
})

type Props = {
  companies: Company[]
  readOnly: boolean
  saving: boolean
  onOpenDetails: (companyId: string) => void
  onEdit: (company: Company) => void
  onInspect: (company: Company) => void
  onStatusChange: (company: Company) => void
}

export function CompanyDirectory({
  companies, readOnly, saving, onOpenDetails, onEdit, onInspect, onStatusChange,
}: Props) {
  return (
    <>
      {/* iOS grouped cards: all values and actions are backed by real company data. */}
      <div className="space-y-3 md:hidden" data-planora-company-mobile-list="true">
        {companies.map(company => (
          <article key={company.id} data-company-mobile-row="true"
            onClick={event => {
              if (!(event.target as HTMLElement).closest("button,a,input,select,textarea")) onOpenDetails(company.id)
            }}
            className="group relative min-w-0 overflow-hidden rounded-[19px] border border-[#e5ebe5] bg-white shadow-[0_4px_16px_rgba(20,35,25,.045)] transition-colors hover:border-[#bedec5] hover:bg-[#fbfefb]">
            <button type="button" onClick={() => onOpenDetails(company.id)}
              aria-label={"Abrir detalhes de " + company.name}
              data-company-card-open className="absolute inset-0 z-0 cursor-pointer rounded-[19px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#16814e]"/>
            <div className="flex w-full min-w-0 items-center gap-3 px-3.5 py-3.5 text-left">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[13px] bg-[#e4f7e9] text-[#16814e]">
                <Building2 className="size-[21px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[14px] font-semibold leading-5 text-[#1b2b20]">
                  {company.name}
                </span>
                <span className="mt-0.5 block break-words text-[11px] text-[#839087]">
                  {company.phone || "Telefone não informado"}
                </span>
              </span>
              <Badge variant="outline" className={company.status === "active"
                ? "shrink-0 rounded-full border-[#c9f0d6] bg-[#e9faef] text-[11px] font-semibold text-[#13804b]"
                : "shrink-0 rounded-full border-[#e4e6e4] bg-[#f2f3f3] text-[11px] text-[#657069]"}>
                <span aria-hidden="true" className={company.status === "active"
                  ? "size-1.5 rounded-full bg-[#13a259]" : "size-1.5 rounded-full bg-[#9aa39c]"} />
                {company.status === "active" ? "Ativa" : "Inativa"}
              </Badge>
            </div>
            <div data-planora-company-metadata="true"
              className="space-y-2.5 border-t border-[#f0f3ef] px-3.5 py-3 text-[12px] text-[#617166]">
              <div className="flex min-w-0 items-center gap-2.5">
                <CalendarDays className="size-4 shrink-0 text-[#7f8f83]" aria-hidden="true" />
                <span className="min-w-0">Cadastro: {formatDate.format(company.createdAt)} (UTC)</span>
              </div>
              <div className="flex min-w-0 items-center gap-2.5">
                <Layers3 className="size-4 shrink-0 text-[#7f8f83]" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                </span>
              </div>
            </div>
            <div data-planora-company-mobile-actions="true"
              className={"relative z-10 grid grid-cols-2 gap-2 border-t border-[#eff2ee] px-3 py-3 min-[390px]:grid-cols-3 " +
                (whatsappChatUrl(company.phone) ? "min-[390px]:grid-cols-2" : "")}>
              {whatsappChatUrl(company.phone) && (
                <Button asChild variant="outline" size="sm"
                  className="h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none">
                  <a href={whatsappChatUrl(company.phone) ?? undefined} target="_blank" rel="noopener noreferrer"
                    aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                    <MessageCircle className="size-3.5" aria-hidden="true" /> WhatsApp
                  </a>
                </Button>
              )}
              {!readOnly && (
                <Button type="button" variant="outline" size="sm"
                  className="h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none"
                  onClick={() => onEdit(company)} aria-label={"Editar " + company.name}>
                  <Pencil className="size-3.5" aria-hidden="true" /> Editar
                </Button>
              )}
              <Button type="button" variant="outline" size="sm"
                className={"h-11 w-full min-w-0 gap-1.5 rounded-xl border-[#e0e8e1] bg-white text-[11px] font-medium shadow-none " +
                  (readOnly && !whatsappChatUrl(company.phone) ? "col-span-2 min-[390px]:col-span-3" : "")}
                onClick={() => onInspect(company)} aria-label={"Ver estrutura de " + company.name}>
                <Layers3 className="size-3.5" aria-hidden="true" /> Estrutura
              </Button>
              {!readOnly && (
                <Button type="button" variant="outline" size="sm"
                  className={"h-11 w-full min-w-0 gap-1.5 rounded-xl text-[11px] font-medium shadow-none " +
                    (company.status === "active"
                      ? "border-[#eddfdf] bg-[#fffafa] text-[#aa4c4c] hover:bg-[#fff3f3] "
                      : "border-[#d4ecda] bg-[#f4fbf5] text-[#167a49] hover:bg-[#e9f7ed] ") +
                    (!whatsappChatUrl(company.phone) ? "col-span-2 min-[390px]:col-span-1" : "")}
                  data-planora-company-status-action="true"
                  data-company-action={company.status === "active" ? "deactivate" : "activate"}
                  disabled={saving} onClick={() => onStatusChange(company)}
                  aria-label={(company.status === "active" ? "Desativar " : "Ativar ") + company.name}>
                  <Power className="size-3.5" aria-hidden="true" />
                  {company.status === "active" ? "Desativar" : "Ativar"}
                </Button>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-[15px] border border-[#e8eee9] md:block"
        data-planora-company-desktop-table="true">
        <Table className="min-w-[740px]">
          <TableHeader className="bg-[#f7f9f7]">
            <TableRow className="border-[#e7eee8] hover:bg-transparent">
              <TableHead className="w-[25%] pl-4 text-[11px] font-semibold text-[#6b7c6e]">Empresa</TableHead>
              <TableHead className="w-[17%] text-[11px] font-semibold text-[#6b7c6e]">Contato</TableHead>
              <TableHead className="w-[16%] text-[11px] font-semibold text-[#6b7c6e]">Cadastro (UTC)</TableHead>
              <TableHead className="w-[11%] text-[11px] font-semibold text-[#6b7c6e]">Status</TableHead>
              <TableHead className="w-[15%] text-[11px] font-semibold text-[#6b7c6e]">Ambiente</TableHead>
              <TableHead className="w-[16%] pr-4 text-right text-[11px] font-semibold text-[#6b7c6e]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.map(company => (
              <TableRow key={company.id}
                onClick={event => {
                  if (!(event.target as HTMLElement).closest("button,a,input,select,textarea")) onOpenDetails(company.id)
                }}
                className="group relative cursor-pointer border-[#edf1ed] hover:bg-[#f5faf6]">
                <TableCell className="py-3.5 pl-4 pr-2">
                  <button type="button" onClick={() => onOpenDetails(company.id)}
                    aria-label={"Abrir detalhes de " + company.name} data-company-row-open
                    className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#16814e]"/>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-[#e5f7e9] text-[#14814c]">
                      <Building2 className="size-4" aria-hidden="true" />
                    </span>
                    <span className="pointer-events-none relative max-w-[220px] truncate text-[12px] font-semibold text-[#23362a] group-hover:text-[#13804e]">
                      {company.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-[12px] text-[#718076]">
                  {company.phone ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="size-3.5 text-[#95a198]" aria-hidden="true" /> {company.phone}
                    </span>
                  ) : "Não informado"}
                </TableCell>
                <TableCell className="text-[12px] tabular-nums text-[#718076]">
                  {formatDate.format(company.createdAt)}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={company.status === "active"
                    ? "gap-1.5 rounded-full border-[#ccefd7] bg-[#e9faee] text-[11px] font-semibold text-[#167a49]"
                    : "gap-1.5 rounded-full border-[#e4e7e5] bg-[#f2f4f2] text-[11px] text-[#657168]"}>
                    <span aria-hidden="true" className={company.status === "active"
                      ? "size-1.5 rounded-full bg-[#169f59]" : "size-1.5 rounded-full bg-[#97a298]"} />
                    {company.status === "active" ? "Ativa" : "Inativa"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className={company.setupStatus === "ready"
                    ? "inline-flex items-center gap-1.5 rounded-full bg-[#eff8f1] px-2 py-1 text-[11px] font-medium text-[#4a7656]"
                    : "inline-flex items-center gap-1.5 rounded-full bg-[#f2f3f3] px-2 py-1 text-[11px] text-[#6f7871]"}>
                    {company.setupStatus === "ready" ? "Estrutura preparada" : "Não configurado"}
                  </span>
                </TableCell>
                <TableCell className="relative z-10 pr-4 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {whatsappChatUrl(company.phone) && (
                      <Button asChild variant="outline" size="icon-sm"
                        className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#55725e] shadow-none hover:bg-[#f1f8f2]">
                        <a href={whatsappChatUrl(company.phone) ?? undefined}
                          target="_blank" rel="noopener noreferrer"
                          title="Abrir WhatsApp"
                          aria-label={"Conversar com " + company.name + " no WhatsApp"}>
                          <MessageCircle className="size-4" aria-hidden="true" />
                        </a>
                      </Button>
                    )}
                    {!readOnly && (
                      <Button type="button" variant="outline" size="icon-sm"
                        className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#485f4f] shadow-none hover:bg-[#f1f8f2]"
                        onClick={() => onEdit(company)} title="Editar empresa"
                        aria-label={"Editar " + company.name}>
                        <Pencil className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                    <Button type="button" variant="outline" size="icon-sm"
                      className="size-9 rounded-[10px] border-[#e1e9e2] bg-white text-[#16804d] shadow-none hover:bg-[#f1f8f2]"
                      onClick={() => onInspect(company)} title="Ver estrutura"
                      aria-label={"Ver estrutura de " + company.name}>
                      <Layers3 className="size-4" aria-hidden="true" />
                    </Button>
                    {!readOnly && (
                      <Button type="button" variant="outline" size="icon-sm"
                        className={"size-9 rounded-[10px] shadow-none " + (company.status === "active"
                          ? "border-[#f3e4e4] bg-[#fff7f7] text-[#b24b4b] hover:bg-[#ffeded]"
                          : "border-[#d4ecda] bg-[#f4fbf5] text-[#16804d] hover:bg-[#e9f7ed]")}
                        disabled={saving} onClick={() => onStatusChange(company)}
                        title={company.status === "active" ? "Desativar" : "Ativar"}
                        aria-label={(company.status === "active" ? "Desativar " : "Ativar ") + company.name}>
                        <Power className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
