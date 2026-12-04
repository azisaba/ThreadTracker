# ThreadTracker REST API v1

ヘッダー右端の歯車 → **個人用 API トークン**から発行します。有効期限は UTC で指定でき、発行から最長10年です。空欄の場合は90日で、失効は同じ画面から行えます。発行時の表示を安全な場所に保存してください。既定は読み取り専用です。「チケットの作成・編集・コメントを許可」を選ぶと書き込みもできます。

リクエストのたびに、発行者の内部 Discord サーバーでの所属とロールを確認します。プロジェクトの権限は Web と同じです。API を提供する Worker には、内部サーバーのメンバーを参照できる `DISCORD_BOT_TOKEN` が必要です。

## 認証

`Authorization: Bearer <トークン>` を付けます。書き込みでは `Content-Type: application/json` を指定してください。

```sh
export BASE_URL=https://tracker.example.com
read -r -s TT_TOKEN
curl -fsS -H "Authorization: Bearer $TT_TOKEN" "$BASE_URL/api/v1/projects"
```

| メソッド | パス                             | 内容                                                               |
| -------- | -------------------------------- | ------------------------------------------------------------------ |
| GET      | `/api/v1/projects`               | アクセスできるプロジェクト一覧                                     |
| GET      | `/api/v1/projects/{id}`          | ステータス、優先度、タグ、カスタムフィールド、マイルストーンの定義 |
| GET      | `/api/v1/tickets`                | チケット一覧。更新日時の降順                                       |
| POST     | `/api/v1/tickets`                | チケットを作成                                                     |
| GET      | `/api/v1/tickets/{ref}`          | チケットと履歴                                                     |
| PATCH    | `/api/v1/tickets/{ref}`          | チケットの項目を1つ更新                                            |
| POST     | `/api/v1/tickets/{ref}/comments` | 内部コメントを追加                                                 |

`{id}` はプロジェクトの内部 ID です。`{ref}` にはチケットの内部 ID または `DEV-123` のようなチケット番号を使えます。

## 一覧と詳細

プロジェクト一覧は `{"projects":[{"id":"…","name":"開発","prefix":"DEV","defaultType":null}]}` を返します。プロジェクト詳細には `options`、`fields`、`milestones` が含まれます。

チケット一覧は任意の `project`、`limit`、`offset` を受け付けます。`limit` は既定50、範囲1〜100です。`offset` は既定0です。`nextOffset` が `null` なら最終ページです。並び順は更新に伴って変わるため、取得中にチケットが更新されるとページの境界も動きます。

```sh
curl -fsS -H "Authorization: Bearer $TT_TOKEN" \
  "$BASE_URL/api/v1/tickets?project=PROJECT_ID&limit=25&offset=0"
```

一覧の返却形式は `{"tickets":[...],"nextOffset":null}`、詳細は `{"ticket":{...},"activity":[...]}` です。チケットの `status`、`priority`、`milestone` は設定項目の ID です。`tags` はタグ ID の配列、`assignees` は Discord ユーザー ID の配列、`fields` はフィールド ID をキーとするオブジェクトです。

## 作成と更新

```sh
curl -fsS -X POST "$BASE_URL/api/v1/tickets" \
  -H "Authorization: Bearer $TT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"project":"PROJECT_ID","title":"サンプル","description":"再現手順","type":"bug"}'

curl -fsS -X PATCH "$BASE_URL/api/v1/tickets/DEV-123" \
  -H "Authorization: Bearer $TT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"key":"status","value":"open"}'

curl -fsS -X POST "$BASE_URL/api/v1/tickets/DEV-123/comments" \
  -H "Authorization: Bearer $TT_TOKEN" -H 'Content-Type: application/json' \
  -d '{"body":"確認しました"}'
```

作成時は `project` と `title` が必須です。`type` は `bug`、`task`、`proposal` のいずれかで、省略時はプロジェクトの既定値を使います。作成・更新はチケットを直接返します。コメント作成は `{"ok":true}` を返します。

| 更新キー                       | 値                                                        |
| ------------------------------ | --------------------------------------------------------- |
| `title`, `description`, `type` | 文字列                                                    |
| `status`, `priority`           | 項目の ID または slug                                     |
| `due`                          | 日付、または UTC オフセット付き ISO 8601。解除は空文字    |
| `milestone`                    | マイルストーン ID。解除は空文字                           |
| `assignees`                    | カンマ区切りの Discord ユーザー ID。解除は空文字          |
| `tags`                         | タグ ID の配列                                            |
| `fields`                       | `field` にフィールド ID、`value` に文字列または文字列配列 |

コメントやチケットの変更は Web と同じ処理を使うため、連携設定に応じて Discord に反映されます。

## エラー

JSON の `error` フィールドを確認してください。`400` は入力不正、`401` は認証失敗、`403` は読み取り専用トークンでの書き込み、`404` はリソースがないか閲覧権限がない場合です。`503` は Discord の所属・ロールを確認できない場合です。`500` はサーバーエラーです。
