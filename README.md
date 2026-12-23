# oki-port（オキポート）

自作Webアプリのランチャー。スマホのホーム画面に置いて、ここから各アプリを開きます。

## アプリの追加（自動）
GitHub Pages を公開した自分のリポジトリは、**何もしなくても自動で一覧に出ます**（ページを開いた時にGitHubから取得。最大30分は前回の結果を使います）。

- 名前＝リポジトリ名、説明＝リポジトリの説明文
- アイコン＝**説明文に合わせて自動で作ります**（録音→マイク、タイマー→ストップウォッチ、音楽→音符、ゲーム→コントローラー、家計簿→コイン など約25種類）。説明文が空、または当てはまる言葉がない時は、名前の頭文字のアイコンになります。絵柄の追加・調整は `js/icons.js`
- フォーク・アーカイブ済み・Pages未公開のリポジトリ、および `oki-port` 自身は出ません

### 名前・説明・アイコンを手動で決めたい時
`apps.json` の `apps` に1件書くと、同じ名前の自動分を上書きします（`id` はリポジトリ名の小文字）。

```json
{ "id": "my-app", "name": "my-app", "desc": "一言説明",
  "url": "https://kimu22734121-byte.github.io/my-app/", "icon": "icons/my-app.svg" }
```
`"comingSoon": true` を付けると「準備中」表示でタップしても開きません。

## 自宅PCのアプリの状態と起動
`apps.json` の `manager`（自宅PCの管理プログラム server-manager のアドレス）と、アプリごとの `server`（管理プログラムでのid）を書くと、名前の下に「起動中」「起動している途中」「停止中」が出ます。

- 停止中のアプリには「起動」ボタンが出ます。押すと起動して、使えるようになったら知らせます
- 株の自動売買は状態を見るだけです（起動・停止はできません）
- スマホの Tailscale がオフの時など、自宅PCにつながらない時は何も出ません。ランチャーはそのまま使えます
- 15秒ごとに調べ直します（画面を見ている時だけ）。中身は `js/server.js`

## 隠す・戻す
- **画面から（この端末だけ）**：一覧の下の「整理する」→ 各行の「隠す」。隠したものは同じ画面の下に残り、「戻す」でいつでも復活します
- **全端末で隠す**：`apps.json` の `hidden` にリポジトリ名（小文字）を書く。戻す時は消すだけ
- `ignore` は「候補にも出さない」設定（初期値は `oki-port`）

## 公開（GitHub Pages）
リポジトリの **Settings → Pages → Build and deployment** で
Source: `Deploy from a branch` / Branch: `main` / `/ (root)` を選んで保存。
公開URL: https://kimu22734121-byte.github.io/oki-port/

## ホーム画面に追加
- iPhone（Safari）: 共有ボタン → 「ホーム画面に追加」
- Android（Chrome）: メニュー → 「ホーム画面に追加」

## 仕様メモ
- 行（アイコン・名前）のタップは同じタブで開く → ブラウザの戻るで oki-port に戻れます
- ★ お気に入りは一番上に固定、再タップで元の位置へ（`localStorage` に保存）
- 共有ボタンを押すと共有シートが開き、**QRコードの表示**、**URLを送る**（Web Share API、非対応のブラウザではURLをコピー）、**QR画像を送る**（アプリ名入りのPNG。ファイル共有に対応していない環境では画像として保存）、**URLをコピー**ができます
- QRコードは端末内で作ります（`js/share.js`）。生成ライブラリ `js/qrcode.js` は [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4（MIT License, © Kazuhiko Arase）をそのまま同梱しています
- ビルド不要の静的サイト（HTML / CSS / JS のみ）

公開URL: https://kimu22734121-byte.github.io/oki-port/
