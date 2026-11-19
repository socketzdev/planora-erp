import { Component, type ErrorInfo, type ReactNode } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

type Props = { children: ReactNode }
type State = { hasError: boolean }

/**
 * Last-resort boundary for unexpected render failures.
 * No credentials, request payloads or raw React component stacks are shown to users.
 * Recovery is deliberately manual, never an automatic refresh loop.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    // Do not log stack traces, request bodies or MFA recovery values in production.
    console.error("Planora: a UI component failed to render", error.name)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="flex min-h-svh items-center justify-center bg-white px-5 py-10">
        <Card className="w-full max-w-md rounded-2xl border-border/70 bg-white py-6 shadow-sm">
          <CardHeader className="gap-2">
            <div className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <CardTitle className="text-lg">Não foi possível mostrar esta página</CardTitle>
            <CardDescription>
              Ocorreu um erro inesperado na interface. Seus dados não foram apagados.
              Você pode tentar recarregar manualmente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => window.location.reload()} className="w-full" type="button">
              <RefreshCw className="size-4" aria-hidden="true" />
              Recarregar página
            </Button>
            <p role="status" className="mt-3 text-center text-xs text-muted-foreground">
              Se o problema continuar, procure o suporte e informe o horário do erro.
            </p>
          </CardContent>
        </Card>
      </main>
    )
  }
}
