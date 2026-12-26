import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  where?: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, errorInfo);
    // Onde quebrou (componente e tela): aparece na mensagem para o suporte achar o erro pela foto da tela
    const comp = errorInfo.componentStack?.match(/at (\w+)/)?.[1];
    this.setState({ where: [comp, window.location.pathname].filter(Boolean).join(" · ") });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[400px] p-8 text-center">
          <div className="h-16 w-16 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
            <AlertTriangle className="h-8 w-8 text-destructive" />
          </div>
          <h2 className="text-xl font-semibold mb-2">
            {this.props.fallbackTitle || "Algo deu errado"}
          </h2>
          <p className="text-muted-foreground mb-4 max-w-md">
            Ocorreu um erro ao carregar esta página. Tente recarregar ou volte para o início.
          </p>
          {this.state.error && (
            <p className="text-xs text-muted-foreground mb-4 font-mono bg-muted p-2 rounded max-w-lg truncate">
              {this.state.error.message}
              {this.state.where && <span className="block opacity-70">{this.state.where}</span>}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => this.setState({ hasError: false, error: null, where: undefined })}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Tentar novamente
            </Button>
            <Button onClick={() => window.location.href = "/dashboard"}>
              Ir para Dashboard
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
