import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/storage";

export function ProblemScreen({ title, description, detail, children }: { title: string; description: string; detail?: string; children?: ReactNode }) {
  return (
    <main className="full-screen">
      <section className="panel narrow" role="alert">
        <h1>{title}</h1>
        <p className="muted">{description}</p>
        {detail && <code className="detail">{detail}</code>}
        <div className="actions">
          {children ?? <Button onClick={() => window.location.reload()}>Muat ulang aplikasi</Button>}
        </div>
      </section>
    </main>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <ProblemScreen
        title="Tampilan aplikasi bermasalah"
        description="Data yang sudah tersimpan tetap aman di perangkat ini. Muat ulang aplikasi untuk melanjutkan."
        detail={errorMessage(this.state.error)}
      />
    );
  }
}
