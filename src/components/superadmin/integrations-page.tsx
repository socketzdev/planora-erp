import { ArrowUpRight, CheckCircle2, Download, FileSpreadsheet, KeyRound, MessageCircle, PlugZap, Webhook } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

const planned = [
  { title: "WhatsApp Business API", description: "Envio e autenticação oficiais, após avaliação técnica e de custos.", icon: KeyRound },
  { title: "Webhooks", description: "Notificações de eventos para sistemas externos, com autenticação.", icon: Webhook },
  { title: "Sincronização de dados", description: "Conexões por API com controle de permissões por empresa.", icon: PlugZap },
]

export function IntegrationsPage({ onCompanies }: { onCompanies: () => void }) {
  return (
    <section className="space-y-5" aria-labelledby="integrations-heading" data-planora-integrations data-planora-ios-page="integrations">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="integrations-heading" className="text-[22px] font-semibold tracking-tight">Integrações</h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted-foreground">
            Ferramentas para os cadastros administrativos do Planora. Sem acesso aos dados operacionais das empresas.
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5 border-border bg-white px-2.5 py-1 font-normal text-muted-foreground">
          <CheckCircle2 className="size-3.5 text-[#207e4d]" aria-hidden="true" />
          2 recursos disponíveis
        </Badge>
      </header>

      <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="text-[14px] font-semibold">Recursos disponíveis</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">Ações que você pode usar agora, com seus dados administrativos.</p>
        </div>
        <CardContent className="grid gap-0 p-0 md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4 border-b border-border/70 p-5 md:border-b-0 md:border-r">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-[#edf7ef] text-[#207e4d]">
                <MessageCircle className="size-4" aria-hidden="true" />
              </span>
              <Badge variant="outline" className="border-[#d5e9d9] bg-white text-[11px] font-normal text-[#247849]">Disponível</Badge>
            </div>
            <div className="space-y-1">
              <h3 className="text-[14px] font-semibold">WhatsApp</h3>
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Abra uma conversa com o telefone cadastrado de uma empresa, sem salvar o contato.
              </p>
            </div>
            <div className="mt-auto space-y-3">
              <p className="border-t border-border/60 pt-3 text-[11px] leading-relaxed text-muted-foreground">
                Usa o link oficial wa.me. Não envia mensagens automaticamente nem utiliza a API Business.
              </p>
              <Button variant="outline" size="sm" onClick={onCompanies} className="w-full justify-between text-[12px]">
                Ver contatos das empresas <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-[#edf7ef] text-[#207e4d]">
                <FileSpreadsheet className="size-4" aria-hidden="true" />
              </span>
              <Badge variant="outline" className="border-[#d5e9d9] bg-white text-[11px] font-normal text-[#247849]">Disponível</Badge>
            </div>
            <div className="space-y-1">
              <h3 className="text-[14px] font-semibold">Planilhas</h3>
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Exporte a lista de empresas em CSV UTF-8 para abrir no Excel, Google Sheets ou outro editor.
              </p>
            </div>
            <div className="mt-auto space-y-3">
              <p className="border-t border-border/60 pt-3 text-[11px] leading-relaxed text-muted-foreground">
                Exportação manual autorizada pelo Superadmin. Não há sincronização automática com contas externas.
              </p>
              <Button asChild size="sm" className="w-full justify-between bg-[#137d4f] text-[12px] text-white hover:bg-[#0e6941]">
                <a href="/api/admin/companies/export.csv" download="planora-empresas.csv">
                  Exportar empresas (CSV) <Download className="size-3.5" aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-xl border-border/80 bg-white py-0 shadow-none">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="text-[14px] font-semibold">Em planejamento</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">Sem conexão ativa ou operações simuladas.</p>
        </div>
        <CardContent className="divide-y divide-border/60 p-0">
          {planned.map(({ title, description, icon: Icon }) => (
            <div key={title} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:flex-nowrap">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[12px] font-semibold">{title}</h3>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
              </div>
              <Badge variant="secondary" className="ml-11 shrink-0 text-[10px] font-normal sm:ml-0">Planejado</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </section>
  )
}
