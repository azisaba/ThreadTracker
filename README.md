# ThreadTracker

機能仕様は [SPEC.md](SPEC.md)、Web と Bot の構成は [ARCHITECTURE.md](ARCHITECTURE.md) を参照してください。

## 起動

Node.js で直接起動する場合は Node.js 24 と npm が必要です。Web と Bot を同じホストで動かし、両方から書き込めるローカルディスク上の SQLite ファイルを `DATABASE_PATH` で指定します。親ディレクトリを用意すると、初回アクセス時に DB スキーマが適用されます。Bot は 1 プロセスで実行してください。

Discord アプリで `APP_URL/api/auth/callback` を実際の URL に置き換えて OAuth2 のリダイレクト URI に登録します。対象サーバーに Bot とアプリコマンドをインストールし、連携先の閲覧・メッセージ履歴の取得・メッセージと Embed の送信に必要な権限を設定します。Developer Portal の Bot 設定で Message Content Intent を有効にします。

`DISCORD_GUILD_ID` に内部サーバーの ID、`DISCORD_EXTERNAL_GUILD_IDS` に外部サーバーの ID をカンマ区切りで指定します。同じ Bot をすべての対象サーバーに招待してください。操作権限と Web ログインは内部サーバーの所属・ロールで判定します。プロジェクト設定で各サーバーのチャンネル ID を指定でき、外部サーバーのチャンネルは「外部用」として登録します。

`.env.example` を `.env` にコピーして値を埋めます。セッション用の秘密値は `openssl rand -hex 32` で生成でき、作成権限のロール ID はカンマ区切りで指定できます。Web のサーバー側も Discord のユーザー・ロール候補取得に Bot トークンを使います。

### Docker Compose

```sh
docker compose up -d --build
docker compose logs -f web bot
```

Web は既定でホストの 3000 番ポートに公開されます。`WEB_PORT` を設定する場合は、`APP_URL` と Discord の OAuth リダイレクト URI も実際にアクセスする URL に合わせてください。

Web と Bot は、永続ボリューム `threadtracker-data` 上の `/data/threadtracker.sqlite` を共有します。Compose では `.env` の `DATABASE_PATH` よりコンテナ内のパスが優先されます。既存データを引き継ぐ場合は、初回起動前に SQLite のバックアップをボリュームに取り込んでください。たとえば、既存の Web と Bot を停止し、リポジトリ直下の `threadtracker.sqlite` を移す場合は以下のようにします。

```sh
sqlite3 threadtracker.sqlite ".backup /tmp/threadtracker-backup.sqlite"
docker compose build bot
docker compose run --rm -T --no-deps bot sh -c 'set -C; cat > "$DATABASE_PATH"' < /tmp/threadtracker-backup.sqlite
```

### Node.js で直接起動

```sh
npm ci
set -a
. ./.env
set +a
npm run web
```

別の端末で同じ環境変数を読み込み、`npm run bot` を実行します。本番用の Web は `npm run build` の後に `npm run start -w apps/web` で起動します。公開環境の `APP_URL` には HTTPS の URL を指定してください。

Discord でプロジェクト作成権限のロールを取得し、Web の「プロジェクト」から運用ロール ID を指定して作成します。連携先のチャンネル ID を登録し、閲覧者に応じて外部用を設定します。フォーラムを登録すると新規投稿が自動で起票されます。手動連携は、登録したチャンネルまたはそのスレッドで `/link-ticket` を使います。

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
