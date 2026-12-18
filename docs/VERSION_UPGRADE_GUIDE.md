# バージョンアップ手順

## 📋 バージョンアップ時に変更するファイル

### 1. `sw-version.js` - メインの変更ファイル（単一ソース）
```javascript
// 以下の値を更新してください：
const APP_VERSION = "4.24.0"; // 新しいバージョン番号
const VERSION_DESCRIPTION = "カードリスト アップデート"; // バージョンの説明（キャッシュ名にも利用）

// 必要に応じて UPDATE_DETAILS.changes の配列も更新してください
// ※ VERSIONED_PAGES から PAGE_VERSIONS は自動生成されるため編集不要です
// ※ 旧仕様の VERSION_HISTORY オブジェクトは廃止されました
```

### 2. `sw.js` - 先頭のバージョンコメント（必須）
```javascript
// Service Worker for offline caching with centralized version management
// Version: 4.24.0
```
- Service Worker の更新検知は `sw.js` 本体のバイト差分が最速・最確実なため、`sw-version.js` と同時にこのコメントを更新します。
- JS / CSS / 画像ファイルの追加・改名・削除がある場合は、同ファイル内の `urlsToCache` も更新してください。

### 3. `package.json` - メタデータのバージョン同期
- `"version"` フィールドを `APP_VERSION` と同じ値に更新します。

> **HTMLファイルについて**:
> `index.html` や `card_list.html` 等の各HTMLファイルは、実行時に `sw-version.js` の `APP_VERSION` を読み込んでバージョン番号を表示します。HTML内のバージョンコメントや表示テキストを個別に書き換える必要はありません。

## 🎯 単一ソース構造の利点

1. **変更箇所の最小化**: `sw-version.js` と `sw.js`（＋`package.json`）のみの更新で全ページに反映
2. **誤検知の解消**: HTML埋め込みマーカー解析を廃止し、`APP_VERSION` 同士の直接比較で確実に更新判定
3. **画像キャッシュの保護**: カード画像はバージョン非依存の `IMAGE_CACHE`（`hololive-card-images-v1`）に分離されており、バージョンアップ時も再ダウンロード不要

## 📝 次回バージョンアップ時のチェックリスト

- [ ] 新機能・データ更新・修正内容の確認
- [ ] アセット追加・改名がある場合、`sw.js` の `urlsToCache` を更新
- [ ] `sw-version.js` の `APP_VERSION` と `VERSION_DESCRIPTION`（および必要に応じて `UPDATE_DETAILS`）を更新
- [ ] `sw.js` 先頭の `// Version: X.Y.Z` コメントを更新
- [ ] `package.json` の `"version"` を更新
- [ ] ローカルHTTPサーバー（`python -m http.server` 等）で表示バージョンと動作を確認
