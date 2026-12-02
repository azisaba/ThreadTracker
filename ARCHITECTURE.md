# ThreadTracker の実装構成

機能仕様は [SPEC.md](SPEC.md) を参照してください。

## リポジトリとプロセス

TypeScript のモノレポで Web と Discord Bot を管理します。Web は Cloudflare Workers、Bot は外部の Node.js プロセスで動かします。共通パッケージを使い、Web と Bot 専用 API は、同じ Worker の D1 バインディングを使います。Bot は共有シークレットで認証して API を呼び出します。

| パス | 役割 |
| --- | --- |
| `apps/web` | Next.js による Web アプリ。shadcn/ui と Tailwind CSS で画面を実装し、Discord ログインと外部連携用の HTTP API を提供する |
| `apps/discord-bot` | Discord Gateway に常時接続する。スラッシュコマンド、フォーラム投稿からの自動起票、内部メッセージの取り込み、Discord への通知送信を担当する |
| `packages/core` | チケット操作、プロジェクトごとの権限判定、チケットと連携先の 1 対 1 制約、外部への表示項目の判定を実装する |
| `packages/db` | D1 へのアクセスとトランザクションを管理する。スキーマのマイグレーションは `apps/web/migrations` に置く |

Web と Bot 専用 API は、どちらも `packages/core` を呼び出します。チケット操作の権限判定は共通処理で行います。Bot は Discord の通常メッセージを内部コメントとして取り込むために `MESSAGE_CONTENT` intent を使います。

## Discord への通知

Web と Bot のどちらから操作した場合も、通知が必要な変更は、チケットの更新・操作履歴・送信待ちレコードを同じ DB トランザクションで保存します。

Bot が送信待ちレコードを処理し、連携先が有効であることを送信時に確認してから投稿します。Bot 停止中に保存された通知は、再開後に処理します。外部向けの自動通知と `/summary` は、同じ公開範囲の判定を使います。
