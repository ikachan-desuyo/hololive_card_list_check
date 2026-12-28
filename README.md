# 📚 Hololive Card Web Tools v4.27.0
# 📚 ホロライブカードWebツール v4.27.0

[![Version](https://img.shields.io/badge/version-4.27.0-blue.svg)](https://github.com/ikachan-desuyo/hololive_card_list_check)
[![PWA](https://img.shields.io/badge/PWA-ready-green.svg)](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps)
[![Offline](https://img.shields.io/badge/offline-support-orange.svg)](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

[English](#english) | [日本語](#japanese)

---

# Japanese

## 🏠 メインページ (`index.html`)

すべてのツールへアクセスできるランディングページです（バージョン表示は `sw-version.js` の `APP_VERSION` で一元管理）：

- **🃏 カード一覧 (`card_list.html`)**: 高度な正規化検索・多軸フィルター付きのカードコレクション管理
- **📚 バインダーコレクション (`binder_collection.html` / `collection_binder.html`)**: カスタム表紙付きの複数バインダー管理とドラッグ&ドロップ仮想バインダー
- **🗂️ カード詳細検索 (`holoca_skill_page.html`)**: 詳細フィルターとスキル解析・ハイライトによる高度検索
- **⚔️ デッキ作成 (`deck_builder.html`)**: ドラッグ&ドロップ対応のデッキ構築・検証・入出力
- **🎮 バトルシミュレーター (`battle_simulator_v2.html`)**: 公式ルール準拠の3D盤面対戦・CPU AI・リプレイ・オンラインフレンド対戦（β）

---

## 🗂 ホロライブカード一覧 (`card_list.html`)

ホロライブカードの閲覧・フィルタリング・所持管理のためのレスポンシブカードリストツールです。

### ✅ 機能
- **強化された検索システム**: ひらがな⇔カタカナ・大文字⇔小文字を統一した正規化検索、名前/ID/タグ/スキル横断リアルタイムフィルタリング、オートコンプリート付き商品フィルター
- **表示モード**: テーブルビュー（詳細グリッド）とコンパクトビュー（画像重視）、スクロールベースの段階的読み込み（`renderLimit`）
- **チップスタイル高度フィルター**: 所有状況（`所有` / `未所有`）、レアリティ、色、Bloomレベル、動的カードタイプ（「・」分割タイプの個別選択対応）
- **統計ダッシュボード & 所有管理**: フィルター結果全体の表示数・所有数・所有率（%）をリアルタイム計算。`localStorage` によるページ間共有、CSVインポート（`id,ownedCount`）/ エクスポート対応

---

## 🔍 カード詳細検索 (`holoca_skill_page.html`)

カード能力や発動条件での高度な絞り込みに特化したスキルベース検索ツールです。

### ✅ 機能
- **詳細属性・スキル検索**: 名前 / ID / レアリティ / タイプに加え、スキルテキスト部分一致（正規化対応）、コスト・条件別の絞り込み、タグ・商品ドロップダウン
- **スキルキーワード強調**: バフ/デバフ・発動タイミング・条件などの視覚的ハイライト
- **結果グループ化 & モーダル表示**: 商品別・カードタイプ別のグループ表示、前後カード移動対応の詳細モーダル、所持枚数連携

---

## ⚔️ デッキビルダー (`deck_builder.html`)

検索・フィルタリング機能と連携してデッキを作成・管理するツールです。

### ✅ 機能
- **直感的なデッキ構築**: ドラッグ&ドロップによるカード追加・整理、枚数追跡とデッキルール検証
- **保存・入出力**: `localStorage` への保存（バトルシミュレーター v2 の「保存デッキ」と自動連携）および JSON / **デッキレシピ画像**からのインポート・エクスポート機能
- **デッキ画像読込 (`js/deck_image_recognizer.js` + `js/deck_image_modal.js`)**: ブシロード「デッキログ」形式の画像をブラウザ内のみで解析（ファイル選択・ドラッグ&ドロップ・`Ctrl+V` 貼付対応）。検出オーバーレイ確認、枚数 `±` 調整、上位5候補切替＆インクリメンタル検索、JSON保存が可能（`battle_simulator_v2.html` の P1/P2 デッキ選択からも利用可能）

---

## 📚 バインダーコレクション & 仮想バインダー (`binder_collection.html` / `collection_binder.html`)

お気に入りのカードをテーマ別に並べて鑑賞・整理できる仮想バインダー機能です。

### ✅ 機能
- **複数バインダー管理 (`binder_collection.html`)**: カスタム表紙画像・タイトル・説明・レイアウト設定を持つ複数バインダーの作成と切り替え
- **スロット編集・閲覧 (`collection_binder.html`)**: ドラッグ&ドロップでの配置、編集/閲覧モード切り替え、動的タイプフィルターと正規化検索

---

## 🎮 バトルシミュレーター v2 (`battle_simulator_v2.html`)

ES Modules で構築された、公式総合ルール（ver.1.10.1）準拠の対戦シミュレーターです。

### ✅ 機能
- **完全決定論ゲームエンジン (`battle_simulator_v2/core/`)**: DOM非依存の決定ポイント方式（`engine.actions()` → `engine.apply(id)`）とシード固定乱数により、同一シード・同一手順から盤面を100%再現。`core/rules/`（進行・アクション・コスト・パフォーマンス・チェックタイミング）と `core/effects/`（ランナー・共通操作・4層継続効果・置換調停・テキストコンパイラ）にモジュール分割
- **3D盤面UI & 操作 (`battle_simulator_v2/ui/`)**: CSS 3D Transform による立体盤面（`board.js`）、ポインタドラッグ&ドロップ（`pointer-dnd.js`）、カードインスペクタ（`inspector.js`）、演出オーバーレイ（`fx-overlay.js`）、リプレイ管理（`replays.js`）、オンラインUI（`online-ui.js`）、「↩ 1手戻す」、難易度選択UI
- **全1,529種100%カバレッジ（3層効果システム）**: 手書き効果定義（`cards/*.js` **1,230種**・`cards/index.js` 全登録）＋定型テキストを自動解釈するテキストコンパイラ（`core/effects/text-compiler.js` **63種**）＋ネイティブ処理（エクストラ能力のみ **47種**・純バニラ **189種**）＝ **未実装 0種**
- **CPU / AI (`core/ai/`)**: 公開観測からの相手デッキ予測（`belief.js`）＋完全フェア不完全情報決定化（`determinize.js`）＋勝率予測モンテカルロ先読み（`lookahead.js`: Sequential Halving・CRN）を搭載。**難易度4段階（`easy` / `normal` / `hard` / `master`）**、主役ライン・必要エール色自動導出（`gameplan.js`）、テーマ別デッキプロファイル21種（`deck-profiles.js`）に対応（ソロ専用）
- **生成AI同士の対戦検証**。デッキ選択画面の「生成AI連携（対戦検証用）」に Chat Completions 互換APIの完全なURL、必要に応じてAPIキー、両プレイヤーのモデルIDを入力して開始します。同じ接続先のモデルを左右で指定できます。APIからブラウザーの接続元を許可してください。ローカルAPIにも対応しています。生成AI連携は任意で、モデルIDを入力しなければ従来どおり「CPU（自動操作するプレイヤー）」の設定で対戦します。

  タイムアウトや不正な応答で既存CPUに切り替わった場合は、勝敗画面と保存リプレイに記録します。リプレイにはモデルIDと判断回数が入り、APIキーやURLは入りません。生成AIの応答は変わり得るため、同じ試合を見直すときは操作順が入ったリプレイを使ってください。
- **オンライン対戦・観戦（β）(`battle_simulator_v2/online/`)**: Firebase Realtime Database を中継ハブとして手順ID列を同期するフレンド1対1対戦および観戦機能（P2視点自動切替・途中入室追従対応。詳細は `battle_simulator_v2/online/README.md` 参照）

---

## 🛠️ 技術アーキテクチャ

- **ビルドレス静的構成**: フレームワーク・バンドラ不使用の純粋な HTML + CSS + JS。GitHub Pages 等のサブパス配信に対応するため全パスを相対パスで統一
- **モジュラー Service Worker & PWA**:
  - `sw.js` / `sw-version.js`（`APP_VERSION` 単一ソース）/ `sw-utils.js` / `sw-handlers.js`
  - アプリ資産キャッシュと外部カード画像キャッシュ（`IMAGE_CACHE`）を分離し、バージョンアップ時の画像再取得を防止（モバイル向け画像一括DL機能あり）
  - ※ `battle_simulator_v2/` 配下は活発な開発ラインのため、現在 Service Worker キャッシュを常時バイパスします

---

## 🚀 はじめ方

### Web配信版を利用する場合
公開されている GitHub Pages 等のURLにブラウザでアクセスし、`index.html` から各ツールを利用できます。

### ローカル環境で実行する場合
`fetch()`・ES Modules・Service Worker を使用しているため、**`file://` の直開きでは動作しません**。リポジトリルートで任意の静的HTTPサーバーを起動して開いてください：

```bash
python -m http.server 8000
# ブラウザで http://localhost:8000/index.html を開く
```

### PWAインストール
- **Chrome / Edge**: アドレスバーの「インストール」アイコンまたはメニューの「アプリをインストール」
- **iOS Safari**: 共有ボタン → 「ホーム画面に追加」
- **Android**: ブラウザメニュー → 「ホーム画面に追加」

---

## 🔧 開発・メンテナンス

### バージョン管理
バージョン番号は `sw-version.js` の `APP_VERSION` で一元管理されています。バージョンアップ時は `sw-version.js` と `sw.js` 先頭のバージョンコメント（＋`package.json`）を更新します。手順の詳細は `docs/VERSION_UPGRADE_GUIDE.md` を参照してください。

### ファイル構造
```
├── index.html                      # メインランディングページ
├── card_list.html                  # カード一覧・所持管理ツール
├── holoca_skill_page.html          # カード詳細・スキル検索ツール
├── deck_builder.html               # デッキ構築ツール
├── binder_collection.html          # 複数バインダー管理
├── collection_binder.html          # 仮想バインダー編集・閲覧
├── battle_simulator_v2.html        # バトルシミュレーター v2
├── css/                            # 各ツールのスタイルシート
├── js/                             # 各ツールのスクリプト & 共通ユーティリティ
├── battle_simulator_v2/            # バトルシミュレーター v2 (ES Modules)
│   ├── core/                       #   ゲームエンジン本体 (engine/cards/constants/deck-rules/knowledge/rng/zones)
│   │   ├── rules/                  #     進行・ターン・コスト・アクション・パフォーマンス・チェックタイミング
│   │   ├── effects/                #     効果ランナー・コンテキスト・4層継続効果・置換調停・テキストコンパイラ
│   │   ├── ai/                     #     不完全情報決定化・BeliefState・先読み・評価・デッキプロファイル
│   │   └── ai_frozen/              #     A/Bテスト用凍結ベースライン
│   ├── cards/                      #   カード別効果定義 (index.js + 全1,230ファイル)
│   ├── ui/                         #   3D盤面・DnD・インスペクタ・FX・リプレイ・オンラインUI・ビルド監視
│   ├── online/                     #   Firebase オンライン対戦・観戦 (β)
│   ├── tests/                      #   ルール/カード/UI/AIテスト・カバレッジ・A/B・自己対戦ハーネス
│   ├── test_deck/                  #   テスト用サンプルデッキ (21種) & manifest.json
│   └── docs/                       #   ルール仕様書 (ver.1.10.1)・効果実装状況・監査記録
├── json_file/
│   ├── card_data.json              # カードマスターデータ (3,304件 / 有効1,529番号)
│   ├── card_fingerprints.json      # デッキ画像認識用特徴量辞書 (3,304イラスト / 1.32MB)
│   ├── deck_rules.json             # 共通デッキ構築ルール定義
│   └── release_dates.json          # 商品リリース日情報
├── card_list_update/               # 公式サイトからのカード情報収集クローラー・特徴量辞書生成 (Python)
│   └── build_card_fingerprints.py  #   card_fingerprints.json 再生成スクリプト
├── scripts/                        # ヘッドレステスト・分析・保守スクリプト (PS1/Python)
├── docs/                           # バージョン更新ガイドライン
├── images/                         # アイコン・UIアセット画像
└── sw.js / sw-version.js / sw-*.js # Service Worker 群
```

### トラブルシューティング
- **更新が反映されない場合**: `index.html` の「🔄 更新確認」ボタン（モバイルでは「🗑️ キャッシュ削除」）を実行するか、ブラウザの DevTools > Application > Storage > Clear site data を実行してください。

---

## 📄 ライセンス・権利表記

### ソフトウェアライセンス
このプロジェクトは MIT ライセンスの下で公開されています（`LICENSE` 参照）。

### 商標・権利表記・免責事項
- 「ホロライブ」「hololive」はカバー株式会社の商標です。
- 「ホロライブオフィシャルカードゲーム」は株式会社ブシロードの商標です。
- このツールはカバー株式会社・株式会社ブシロードとは無関係の非公式ファンメイドツールです。カードデータ・画像の著作権は各権利者に帰属します。
- このツールの使用により生じた損害について、作成者は一切の責任を負いません。

---

# English

## 🏠 Main Page (`index.html`)

Unofficial fan-made Progressive Web App (PWA) suite and battle simulator for the **Hololive Official Card Game** (`v4.27.0`), built with pure static HTML, CSS, and JavaScript (no build step or framework required).

Available tools from the landing page:
- **🃏 Card List (`card_list.html`)**: Browse, filter, and track card ownership with hiragana/katakana & case-normalized search, chip filters, statistics dashboard, and CSV import/export.
- **📚 Binder Collection (`binder_collection.html` / `collection_binder.html`)**: Manage multiple virtual binders with custom covers, layouts, and drag-and-drop card arrangement.
- **🗂️ Card Detail Search (`holoca_skill_page.html`)**: Advanced skill-text and attribute filtering with keyword highlighting and grouped views.
- **⚔️ Deck Builder (`deck_builder.html`)**: Build and validate decks with official deck-building rules and drag-and-drop controls; saved decks automatically integrate with Battle Simulator v2.
- **🎮 Battle Simulator v2 (`battle_simulator_v2.html`)**: Rule-accurate 3D tabletop simulator (ver.1.10.1) featuring a modular deterministic engine (`core/rules/*`, `core/effects/*`), 100% coverage across all 1,529 valid unique cards (1,230 handwritten definitions + 63 compiled + 236 native), imperfect-information determinized Monte Carlo Lookahead AI with `BeliefState` opponent deck prediction and 4 difficulty presets (`easy`/`normal`/`hard`/`master`), 21 sample decks & profiles, replay export/import, undo support, and Firebase-backed online friend battles & spectating (beta).

---

## 🚀 Getting Started

### Running Locally
Because the tools use `fetch()`, ES Modules, and Service Workers, opening HTML files directly via `file://` is not supported. Serve the repository root over HTTP:

```bash
python -m http.server 8000
# Open http://localhost:8000/index.html in your browser
```

### Development & Version Management
- Application versioning is centralized in `sw-version.js` (`APP_VERSION`). When bumping versions, update `sw-version.js` and the header version comment in `sw.js` (plus `package.json`). See `docs/VERSION_UPGRADE_GUIDE.md` for details.
- Headless engine and rule tests (`battle_simulator_v2/tests/test.html`) can be executed via `scripts/tools/smoke-test-battle-sim.ps1` using Python + Microsoft Edge (no Node.js required).

---

## 📄 License & Legal Notice

- Licensed under the MIT License (`LICENSE`).
- "Hololive" / "hololive" are trademarks of Cover Corporation. "Hololive Official Card Game" is a trademark of Bushiroad Inc.
- This is an unofficial fan-made project unaffiliated with Cover Corporation or Bushiroad Inc. All card data and artwork copyrights belong to their respective owners.

---

**ホロライブコミュニティのために ❤️ で作られました**
