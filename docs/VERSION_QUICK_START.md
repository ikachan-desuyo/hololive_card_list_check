# 🚀 バージョン更新 Quick Start

現行のバージョン管理は **`sw-version.js` の `APP_VERSION` を単一ソース**としています。
各HTMLページの表示バージョン（`[vX.Y.Z]`）は実行時に `APP_VERSION` から自動描画され、ページ個別バージョン（`PAGE_VERSIONS`）も `VERSIONED_PAGES` から自動生成されるため、**6つのHTMLファイルを手動・スクリプトで書き換える必要はありません**。

## すぐに使える方法（現行手順）

以下の2ファイル（＋メタデータとして `package.json`）を更新します：

1. **`sw-version.js`** — `APP_VERSION` と `VERSION_DESCRIPTION`（必要に応じて `UPDATE_DETAILS.changes`）を更新
2. **`sw.js`** — 先頭2行目の `// Version: X.Y.Z` コメントを同じバージョンに更新（Service Worker 本体のバイト差分による最速更新検知のため必須）
3. **`package.json`**（任意・メタデータ） — `"version": "X.Y.Z"` を合わせて更新

> [!NOTE]
> `scripts/maintenance/update-version.js`（および `package.json` の `version-update` スクリプト）は、単一ソース化以前（ルート直下配置・全HTML直書き方式）の旧スクリプトです。現行の単一ソース構成および Node.js 非依存の開発環境では使用しません。

## 📋 チェックリスト

更新前：
- [ ] 新しいバージョン番号を決定（例: `4.24.0`）
- [ ] 変更内容の簡潔な説明を準備
- [ ] JS/CSS/画像ファイルを追加・改名した場合は `sw.js` の `urlsToCache` も更新したか確認

更新実行：
- [ ] `sw-version.js` の `APP_VERSION` と `VERSION_DESCRIPTION` を更新
- [ ] `sw.js` 先頭の `// Version: X.Y.Z` コメントを更新
- [ ] `package.json` の `"version"` を更新

更新後：
- [ ] ブラウザで `index.html` の「🔄 更新確認」ボタンやバージョン表示 `[vX.Y.Z]` を確認
- [ ] コミット & プッシュ
