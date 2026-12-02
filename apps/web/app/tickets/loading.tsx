import { LoadingPanel } from "../../components/page-loading";

export default function Loading() {
  return (
    <section aria-busy="true">
      <h1 className="mb-5 text-2xl font-bold">チケット</h1>
      <p role="status" className="sr-only">
        チケット一覧を読み込み中…
      </p>
      <div className="space-y-4">
        <LoadingPanel className="h-28" />
        <LoadingPanel className="h-56" />
      </div>
    </section>
  );
}
