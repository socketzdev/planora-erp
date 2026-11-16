import { ArrowUpRight, CheckCircle2, Download, FileSpreadsheet, KeyRound, MessageCircle, PlugZap, Webhook } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

export function IntegrationsPage({ onCompanies }: { onCompanies: () => void }) {
  return (
    <section className="space-y-5" aria-labelledby="integrations-heading" data-planora-integrations>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[.12em] text-[#13804c]">Ecossistema Planora</p>
        <h1 id="integrations-heading" className="mt-1 text-[22px] font-semibold tracking-tight">Integrações</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          Conecte seus fluxos de trabalho sem pagar por serviços extras. As ferramentas abaixo funcionam com os cadastros do Superadmin, sem acessar dados operacionais de empresas.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-0 overflow-hidden rounded-2xl border-border/80 bg-white py-0 shadow-none">
          <CardContent className="space-y-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-[#e8f7ec] text-[#16804f]">
                <MessageCircle className="size-5" aria-hidden="true" />
              </span>
              <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-800"><CheckCircle2 className="size-3" /> Disponível</Badge>
            </div>
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight">WhatsApp</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                Abra uma conversa com o contato de uma empresa cadastrada, sem precisar salvá-lo. Disponível apenas para números completos, com DDD.
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-[#fafdfb] px-3 py-2 text-[11px] text-muted-foreground">
              Integração por link oficial wa.me. Não envia mensagens automaticamente, não faz login e não usa a API Business.
            </div>
            <Button variant="outline" size="sm" onClick={onCompanies} className="w-full justify-center">
              Ver contatos das empresas <ArrowUpRight className="size-4" />
            </Button>
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-2xl border-border/80 bg-white py-0 shadow-none">
          <CardContent className="space-y-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-[#ebf5ed] text-[#16804f]">
                <FileSpreadsheet className="size-5" aria-hidden="true" />
              </span>
              <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-800"><CheckCircle2 className="size-3" /> Disponível</Badge>
            </div>
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight">Excel e Google Sheets</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                Exporte os cadastros de empresas em CSV UTF-8. Abra ou importe o arquivo no Excel, no Google Sheets ou em outra planilha compatível.
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-[#fafdfb] px-3 py-2 text-[11px] text-muted-foreground">
              Exportação manual sob permissão Superadmin. Não há sincronização automática com contas externas.
            </div>
            <Button asChild size="sm" className="w-full justify-center bg-[#177c51] text-white hover:bg-[#116642]">
              <a href="/api/admin/companies/export.csv" download="planora-empresas.csv">
                <Download className="size-4" /> Exportar empresas (CSV)
              </a>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3 pt-1">
        <div>
          <h2 className="text-[14px] font-semibold">Próximas integrações</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">Estas opções ainda não estão conectadas nem simulam operações reais.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { title: "WhatsApp Business API", description: "Mensagens e autenticação oficiais, após avaliar custos e requisitos.", Icon: KeyRound },
            { title: "Webhooks", description: "Eventos assinados e entregues a sistemas externos com segurança.", Icon: Webhook },
            { title: "Sincronização de dados", description: "Conexões por API e permissões de empresa após o multitenant.", Icon: PlugZap },
          ].map(({ title, description, Icon }) => (
            <Card key={title} className="gap-0 rounded-xl border-border/70 bg-white py-0 shadow-none">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <Badge variant="secondary" className="text-[10px] font-normal">Planejado</Badge>
                </div>
                <h3 className="text-[12px] font-semibold">{title}</h3>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  )
}
