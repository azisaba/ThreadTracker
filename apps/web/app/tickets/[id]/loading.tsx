import { LoadingPanel } from "../../../components/page-loading";

export default function Loading() {
  return (
    <section aria-busy="true">
      <p role="status" className="sr-only">
        チケット詳細を読み込み中…
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <LoadingPanel className="h-48" />
        <LoadingPanel className="h-72" />
      </div>
    </section>
  );
}
