# バージョン更新ガイドライン

## 🚀 現行アーキテクチャ：単一ソース方式（`sw-version.js`）

アプリのバージョン番号は `sw-version.js` の `APP_VERSION` に一本化されています。

- **各ページの表示バージョン**: 各HTMLが `sw-version.js` を読み込み、実行時に `self.APP_VERSION` から `[vX.Y.Z]` を描画します（HTML内の `<!-- Version: ... -->` コメントは固定説明文であり、更新不要です）。
- **`PAGE_VERSIONS` の自動生成**: `VERSIONED_PAGES` 配列から `APP_VERSION` を使って自動生成されるため、手書き更新は不要です。
- **更新検知の仕組み**: `sw-utils.js` の `getLiveAppVersion()` がネットワーク最新の `./sw-version.js` を `cache: 'no-cache'` で取得し、稼働中 Service Worker の `APP_VERSION` と比較します。
- **Service Worker の即時検知**: ブラウザのSW更新チェックは `sw.js` 本体のバイト差分で最も速く発火するため、**`sw-version.js` と合わせて `sw.js` 先頭の `// Version: X.Y.Z` コメントも必ず更新**します。

---

## 📋 更新対象ファイル

1. **`sw-version.js`**（必須）
   - `APP_VERSION`: 新しいバージョン番号（`"x.y.z"` 形式）
   - `VERSION_DESCRIPTION`: 更新内容の短い説明（`CACHE_NAME` の生成にも使用されます）
   - `UPDATE_DETAILS.changes`: 更新ダイアログに表示する変更点リスト（必要に応じて）
2. **`sw.js`**（必須）
   - 2行目の `// Version: x.y.z` コメントを `APP_VERSION` と同じ値に更新
   - ※ 新規アセット（JS / CSS / 画像 / HTML）を追加・改名した場合は `urlsToCache` 配列も合わせて更新（`battle_simulator_v2/` 配下は開発中のためSWキャッシュバイパス対象）
3. **`package.json`**（推奨・メタデータ同期）
   - `"version": "x.y.z"` を同じ値に更新

> **レガシースクリプトに関する注意**:
> `scripts/maintenance/update-version.js` は単一ソース化以前（各HTMLのコメント・表示文字列およびオブジェクトリテラル版 `PAGE_VERSIONS` をNode.jsで一括置換していた時代）の旧スクリプトです。現在はHTML側の書き換え自体が廃止されており、Node.js も不要な構成となっているため実行しないでください。

---

## 🔧 編集時の注意事項

### 1. 文字エンコーディングとパス
- ファイルは必ず **UTF-8** で保存してください。
- GitHub Pages のサブパス配信を前提としているため、`sw.js` の `urlsToCache` 等にパスを追加する際は必ず `./` 始まりの**相対パス**で記述してください（`/json_file/...` のような絶対パスは禁止）。

### 2. Service Worker 登録オプション
- ページ側で `navigator.serviceWorker.register` を呼ぶ箇所を追加・変更する場合は、必ず `{ updateViaCache: 'none' }` を指定してください（無指定の登録が混ざるとブラウザのHTTPキャッシュ設定が戻ってしまいます）。

### 3. `sw-version.js` の標準構造テンプレート
```javascript
const APP_VERSION = "4.24.0";
const VERSION_DESCRIPTION = "更新内容の説明";

const VERSIONED_PAGES = [
  "index.html",
  "binder_collection.html",
  "collection_binder.html",
  "card_list.html",
  "holoca_skill_page.html",
  "deck_builder.html"
];
const PAGE_VERSIONS = Object.fromEntries(VERSIONED_PAGES.map((p) => [p, APP_VERSION]));

const UPDATE_DETAILS = {
  title: `v${APP_VERSION}`,
  description: VERSION_DESCRIPTION,
  changes: [
    "変更点1",
    "変更点2"
  ]
};

if (typeof self !== "undefined") {
  self.APP_VERSION = APP_VERSION;
  self.VERSION_DESCRIPTION = VERSION_DESCRIPTION;
  self.PAGE_VERSIONS = PAGE_VERSIONS;
  self.UPDATE_DETAILS = UPDATE_DETAILS;
}
```
