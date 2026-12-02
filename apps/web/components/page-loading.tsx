import { Card } from "./ui/card";

export function LoadingPanel({ className }: { className: string }) {
  return (
    <Card
      aria-hidden="true"
      className={`bg-muted/30 shadow-none ${className}`}
    />
  );
}

export function SectionLoading({ title }: { title: string }) {
  return (
    <section aria-busy="true">
      <h1 className="mb-5 text-2xl font-bold">{title}</h1>
      <p role="status" className="sr-only">
        読み込み中…
      </p>
      <LoadingPanel className="h-36" />
    </section>
  );
}
