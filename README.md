# ThreadTracker

機能仕様は [SPEC.md](SPEC.md)、Web と Bot の構成は [ARCHITECTURE.md](ARCHITECTURE.md) を参照してください。

## Web を Cloudflare Workers にデプロイ

Web 画面、Discord OAuth、HTTP API は OpenNext で Cloudflare Workers 上にデプロイします。D1 のバインディングは `apps/web/wrangler.jsonc` に設定済みです。

- データベース名は `threadtracker`、ID は `709cc976-84e8-4f4d-862d-0c35cfa385e1` です。
- Worker の環境変数に `APP_URL`（公開 HTTPS URL）、`DISCORD_CLIENT_ID`、`DISCORD_GUILD_ID`、`DISCORD_EXTERNAL_GUILD_IDS`、`PROJECT_CREATOR_ROLE_IDS` を設定します。
- `PROJECT_CREATOR_ROLE_IDS` に登録されたロールを持つ人は、プロジェクトを作成でき、全プロジェクトとそのチケットを閲覧・編集できます。
- Web の Discord 所属・ロール確認が成功した結果は、同じ Worker インスタンス内でデフォルト 600 秒キャッシュします。Worker の環境変数 `DISCORD_ACTOR_CACHE_TTL_SECONDS` に秒数を指定できます。未設定や無効な値では 600 秒、`0` では成功結果を再利用しません。Discord 側でロールを変更した場合、反映まで最長で設定した秒数かかります。
- Worker のシークレットに `DISCORD_CLIENT_SECRET`、`DISCORD_BOT_TOKEN`、`SESSION_SECRET`、`BOT_API_TOKEN` を設定します。セッションと Bot API に使う別々の秘密値は `openssl rand -hex 32` で生成できます。
- Discord アプリの OAuth2 リダイレクト URI に `<APP_URL>/api/auth/callback` を登録します。

Node.js 24 と npm を使います。初回に D1 へスキーマを適用します。既存 DB を引き継ぐ場合は、Worker と Bot を起動する前に次節のインポートも行います。

```sh
npm ci
cd apps/web
npx wrangler d1 migrations apply threadtracker --remote
npm run cf:build
npm run cf:deploy
```

ローカル開発では `apps/web` で `npx wrangler d1 migrations apply threadtracker --local` を実行し、Web 用環境変数を `apps/web/.env.local` に設定して `npm run dev` を実行します。

### 既存 SQLite から移行

旧 Web と Bot の書き込みを止め、SQLite のバックアップを取得します。採番済みのスキーマバージョン 5 のバックアップから、プロジェクト、チケット、履歴、通知キューを SQL に変換します。スキーマを適用した空の D1 に一度だけ取り込んでください。

```sh
sqlite3 /path/to/threadtracker.sqlite ".backup /tmp/threadtracker-backup.sqlite"
node scripts/export-d1.mjs /tmp/threadtracker-backup.sqlite > /tmp/threadtracker-data.sql
cd apps/web
npx wrangler d1 execute threadtracker --remote --file=/tmp/threadtracker-data.sql
```

### Discord Bot を起動

内部サーバーを複数使う場合は、Worker と Bot の双方に同じ `DISCORD_GUILD_ID` を設定します。例として `DISCORD_GUILD_ID=111111111111111111,222222222222222222` のようにカンマで区切ります。単一 ID もそのまま使えます。Bot は各サーバーに参加させてください。

各内部サーバーのロール ID をプロジェクトに登録すると、サーバーをまたいで同じプロジェクトを共有できます。管理者ロールはプロジェクト設定・マイルストーン・チケットを編集でき、運用ロールはチケットを起票・編集できます。既存プロジェクトのロールは管理者ロールとして引き継がれます。各内部サーバーの連携先は「内部用」で登録できます。

Bot は Cloudflare 外で 1 プロセス動かします。`.env.example` を参考に `.env` に `DISCORD_BOT_TOKEN`、`DISCORD_GUILD_ID`、必要に応じて `DISCORD_EXTERNAL_GUILD_IDS` を設定します。Worker の URL を `APP_URL` に指定し、Worker と同じ `BOT_API_TOKEN` を設定します。Bot はこのトークンで Worker の Bot 専用 API を呼び出します。

```sh
docker compose up -d --build bot
docker compose logs -f bot
```

Node.js で直接動かす場合は `node --env-file=.env apps/discord-bot/index.ts` を実行します。

Bot とアプリコマンドを対象サーバーにインストールし、連携先で閲覧・メッセージ履歴の取得・メッセージと Embed の送信に必要な権限を付けます。Developer Portal の Bot 設定で Message Content Intent を有効にします。操作権限と Web ログインは内部サーバーの所属・ロールで判定します。

## HTTP API

`/api/tracker` はセッションまたは Discord OAuth2 の `guilds.members.read` スコープを含むユーザーアクセストークンを受け付けます。外部クライアントは `Authorization: Bearer <token>` を使用します。Discord 側の現在のロールでプロジェクトへの権限を判定します。

- `GET /api/tracker` で閲覧可能なプロジェクトとチケット一覧を取得できます。
- `GET /api/tracker?project=<id>` でステータス・優先度などの設定を取得できます。
- `GET /api/tracker?ticket=<id>` でチケットと操作履歴を取得できます。
- `POST /api/tracker` に JSON の `{"action":"update","id":"<ticket ID>","key":"status","value":"in-progress"}` を渡すとステータスを変更できます。優先度も同様に slug または固定 ID を指定できます。

## 検証コマンド

```sh
npm run check
npm run build
```

## REST API

個人用 API トークンの発行とエンドポイントは [REST API ドキュメント](API.md) を参照してください。
