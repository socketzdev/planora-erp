import { useState } from "react"
import { Download, RotateCcw, ShieldCheck, SlidersHorizontal } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { PageHeading } from "@/components/shared/page-heading"
import { useDemoStore } from "@/lib/demo-store"

export function SettingsPage() {
  const [resetOpen, setResetOpen] = useState(false)
  const reset = useDemoStore((state) => state.reset)
  const companies = useDemoStore((state) => state.companies)
  const orders = useDemoStore((state) => state.orders)

  function exportData() {
    const payload = JSON.stringify({
      format: "planora-local-demo",
      exportedAt: new Date().toISOString(),
      companies,
      orders,
    }, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }))
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "planora-demonstracao.json"
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <PageHeading
        eyebrow="Preferências / Ambiente"
        title="Configurações"
        description="Controles da demonstração local. Preferências de usuários reais serão adicionadas com o serviço de identidade."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="planora-surface rounded-[22px] p-6">
          <div className="mb-5 flex size-11 items-center justify-center rounded-2xl bg-[#f3f7f2] text-[#74a174]">
            <SlidersHorizontal className="size-5" />
          </div>
          <h2 className="text-[14px] font-semibold">Dados de demonstração</h2>
          <p className="mt-2 text-[12px] leading-6 text-[#8d968d]">
            Os cadastros e pedidos ficam apenas neste navegador, usando armazenamento local.
            Você pode exportá-los para um arquivo JSON ou restaurar os exemplos originais.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="rounded-xl" onClick={exportData}>
              <Download className="size-4" />
              Exportar JSON
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl" onClick={() => setResetOpen(true)}>
              <RotateCcw className="size-4" />
              Restaurar exemplos
            </Button>
          </div>
        </section>

        <section className="planora-surface rounded-[22px] p-6">
          <div className="mb-5 flex size-11 items-center justify-center rounded-2xl bg-[#f3f7f2] text-[#74a174]">
            <ShieldCheck className="size-5" />
          </div>
          <h2 className="text-[14px] font-semibold">Segurança e acesso</h2>
          <p className="mt-2 text-[12px] leading-6 text-[#8d968d]">
            A nova base ainda não permite autenticação, autorização de empresas ou transações reais.
            Login por telefone, MFA opcional e permissões serão implementados e testados exclusivamente
            no backend antes da publicação.
          </p>
          <p className="mt-5 rounded-xl border border-[#eaf0e8] bg-[#fafcf9] p-3 text-[11px] leading-5 text-[#758575]">
            Não armazene dados confidenciais neste ambiente.
          </p>
        </section>
      </div>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Restaurar dados de exemplo?</DialogTitle>
            <DialogDescription>
              Seus cadastros e comandas feitos neste navegador serão substituídos pelos registros de demonstração iniciais.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setResetOpen(false)}>Cancelar</Button>
            <Button onClick={() => { reset(); setResetOpen(false) }}>Restaurar exemplos</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
