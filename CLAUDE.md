# CLAUDE.md

ホロライブカードゲーム（ホロライブOCG）の非公式ファンメイドWebツール集。
**ビルドシステムなし・フレームワークなしの静的 HTML + JS（PWA）**。npm install も不要（package.json はメタデータのみ）。

## 実行方法

静的サーバーでルートを配信して各HTMLを開く（例: `python -m http.server`）。
`fetch()` を使うため file:// 直開きでは動かない。GitHub Pages のサブパス配信を想定し、**パスは必ず相対パスで書く**（`/json_file/...` のような絶対パスは禁止）。

## 構成

- `index.html` — ランディング。各ツール（カード一覧 / スキル検索 / デッキビルダー / バインダー / バトルシミュレーター）へのリンク
- `js/` — 各ページのスクリプト。`utils.js`（チップ/ダークモード等の共通UI）、`offline-utils.js`（オフライン表示）、`deck_image_recognizer.js`（ES Module: デッキレシピ画像認識エンジン）、`deck_image_modal.js`（ES Module/`window.openDeckImageModal` 兼用: 共通デッキ画像読込＆確認モーダル）がページ間共有
- `json_file/card_data.json` — カードDB（カードID → カード情報）
- `json_file/card_fingerprints.json` — デッキ画像認識用の画像特徴量辞書（全3,304イラスト。再生成は `card_list_update/build_card_fingerprints.py`）
- `sw.js` + `sw-version.js` + `sw-utils.js` + `sw-handlers.js` — Service Worker。**JSファイルの追加・改名時は sw.js の urlsToCache と sw-version.js のバージョンを更新**しないとキャッシュで反映されない

### キャッシュ運用ルール（2026-06-13 整理）

- **バージョンアップ時は sw-version.js と sw.js 先頭のバージョンコメントの両方を更新する**（sw.js 本体のバイト差分が最速の更新検知）
- SW登録は全ページ `{ updateViaCache: 'none' }` 統一（無指定の register があると設定が戻るので追加時注意）
- 新バージョンのキャッシュ取得は `cache: 'reload'` でHTTPキャッシュを迂回している（sw.js install/activate）
- 外部カード画像は `IMAGE_CACHE`（バージョン非依存）に分離。activate の削除対象から除外されている
- **battle_simulator_v2/ 配下は開発中のためSWキャッシュを常時バイパス**（sw.js fetch handler 冒頭）。
  v2 を正式リリースしてオフライン対応する際は、このバイパスを外して urlsToCache に v2 ファイル一式を追加すること
- モジュールシステム不使用。各ファイルは class を定義して `window.XXX` に登録し、`<script>` タグの順序で依存を解決している

## バトルシミュレーター（v2 / 唯一の現行ライン）

- 入口: `battle_simulator_v2.html` / コード: `battle_simulator_v2/`（**ES modules使用**。window 登録はしない）
- 構成: `core/`（DOM非依存のゲームエンジン：`core/rules/*`・効果基盤：`core/effects/*`・AI：`core/ai/*`）+ `cards/`（全1,230種カード別効果定義＋`index.js`）+ `ui/`（分割済み3D盤面・DnD・インスペクタ・FX・リプレイ・オンラインUI・ビルド監視）+ `online/`（Firebase Realtime DB 経由のフレンド対戦・観戦β）+ `tests/`（ルール・カード・UI・AIテスト）+ `docs/`（仕様・監査記録）+ `test_deck/`（テスト用デッキ21種）+ `replay_data/`（保存リプレイ）
- ゲームルールの正本: `battle_simulator_v2/docs/RULES_SPEC.md`（公式 総合ルール ver.1.10.1 準拠の実装向け整理。原文PDF: https://hololive-official-cardgame.com/rules/ ）。実装根拠はこの条番号をコメントに書く
- カード効果の実装状況: `battle_simulator_v2/docs/CARD_EFFECT_STATUS.md` および `battle_simulator_v2/docs/CARD_EFFECT_CHECKLIST.md`
- 未実装のカード効果（今後のデータ更新で追加された新弾など）は実行時に `TODO(効果未実装)` ログを出してスキップする（2026-12-19 時点の全1,529有効ユニーク種は未実装 **0種**）
- テスト: `battle_simulator_v2/tests/test.html`（`scripts/tools/smoke-test-battle-sim.ps1` がヘッドレスEdgeで実行）ほか、`test-phase3a/3c`, `test-belief`, `test-ai-ismcts`, `test-ui-refactor`, `test-ui-difficulty`, `test-cards-eb-sd`, `test-cards-hbp09`, `test-cards-hbp10`, `test-refactor-b1..b4`, `online/online-test.html` など。`test_deck/` のデッキ追加・削除・改名時は `scripts/tools/regenerate-test-deck-manifest.py` で `test_deck/manifest.json` を再生成する
- 生成AI対戦のテストは `battle_simulator_v2/tests/test-generative.html` を静的サーバー経由で開く。模擬APIで実行でき、実サービスのAPIキーは不要。
- 開発用URLパラメータ: `?autostart=1&seed=42&autoplay=12` 等で自動開始・自動プレイ（他に `a`, `b`, `first`, `ai`, `difficulty`, `lookahead`, `showeval`, `replay`, `replayfile` 等）
- エンジンは「決定ポイント」方式: `engine.actions()` で選択肢取得 → `engine.apply(id)`。乱数はシード固定可（エンジン・AI内での Math.random 禁止）。ルール処理は `core/rules/`（`setup.js`, `turns.js`, `actions.js`, `costs.js`, `performance.js`, `check-timing.js`）、効果基盤は `core/effects/`（`runner.js`, `context.js`, `actions.js`, `matchers.js`, `layers.js`, `replacements.js`, `registry.js`, `system.js`, `text-compiler.js`）に分割済み
- CPU/AI: `core/ai/`（`belief.js`：公開観測に基づく相手残りデッキ・エール色予測、`determinize.js`：KnowledgeTracker既知固定＋BeliefStateサンプリングによる完全フェア決定化、`lookahead.js`：勝率予測モンテカルロ先読み＋Sequential Halving＋CRN＋難易度4段階プリセット `easy`/`normal`/`hard`/`master`、`rollout.js`、`heuristic.js`、`score.js`、`evaluate.js`、`gameplan.js`、`deck-profiles.js`：構成判別によるテーマ別プロファイル21種、`firepower.js`）。A/Bテスト用の凍結ベースラインは `core/ai_frozen/`。設定パネル「AI適用／難易度」または `?ai=1|2|both&difficulty=easy|normal|hard|master` で有効化。
  **情報アクセスの原則**: 既定の決定化AI（`determinize: true`）およびヒューリスティック層（score/evaluate）は原則公開情報＋既知観測（`KnowledgeTracker`）＋予測分布（`BeliefState`）のみを参照する（相手の非公開手札・山札・ホロパワー・ライフ・未来RNGは遮断）。`opts.determinize === false` 明示時のみ旧再生経路を利用可能。
  **AIと評価値表示はソロ専用**（オンラインでは app.js の isOnline ガードで強制無効。全情報AIを対人で動かさないこと）

### カード効果の実装方法（v2）

- **効果の実装は2層**: ①手書き定義 `battle_simulator_v2/cards/<カードナンバー>.js` + `cards/index.js` 登録、
  ②手書きが無いカードは **テキストコンパイラ**（`core/effects/text-compiler.js`）が効果テキストを
  自動実装（スキル枠単位で全文解釈できた場合のみ。安全側）。
  **新しい定型パターンは text-compiler.js に追加**（必ずユニットテストとセットで）。
  カバレッジはテスト「全カードでクラッシュせず～」のログで確認できる
- 定義の書式・フック一覧は `core/effects/registry.js` の冒頭コメントが正本
- 効果は**ジェネレータ関数** `*run(ctx)` で書く。プレイヤー選択は `yield ctx.chooseCard(...)` / `ctx.chooseHolomem(...)` / `ctx.confirm(...)`
- 共通処理は `core/effects/context.js` のプリミティブ（draw / searchDeck系 / rollDice / dealSpecialDamage / heal / attachCheer / addTurnModifier 等）を必ず使う。新しい共通処理が必要なら context.js に追加する
- **規模感**: `json_file/card_data.json` は 3,304件 / 有効ユニークカード番号 **1,529種**（説明用 `number: "null"` 2件を除外）。手書き実装 **1,230種**・自動コンパイル **63種**・ネイティブ処理 **236種**（エクストラ能力のみ **47種** ＋ 純バニラ **189種**）・**未実装 0種**（100%動作可能）。この規模が前提
- **カード固有の知識（効果・AI評価とも）は cards/<番号>.js に集約**。エンジン・`heuristic.js` / `score.js` にカード番号を直書きしない。カード別のAI評価は `ai.supportValue` / `ai.bloomValue` / `aiSkip` 等の任意ブロック（無ければテキストパターンの汎用評価にフォールバック）。デッキテーマ単位の薄い方向付け知識（主役ライン・キーカード・エール禁止対象・センター優先等）のみ `core/ai/deck-profiles.js` で管理する（未登録デッキは `gameplan.js` の自動導出へフォールバック）
- 装着カード（マスコット/ファン/ツール）の常時修正は `attached.artsPlus/hpPlus/specialDmgPlus`（毎回動的計算なので後始末不要）。ターン限定の修正は `ctx.addTurnModifier`（エンドステップで自動消滅）
- **カードがどの領域にも属さない瞬間を作らないこと**（テストの保存則が落ちる）。デッキを「見る」時は `ctx.lookTopDeck`（解決領域に置く）を使う
- **効果テキストは厳密に解釈する**。「1枚ずつを…1～3人に」=別々のホロメンへ各1枚、「まで」=0可、HP条件は「より大きい」等。
  曖昧・不明な場合は必ず 総合ルール（RULES_SPEC.md/原文PDF）と公式Q&A（https://hololive-official-cardgame.com/rules/question/ のキーワード検索）で裁定を確認してから実装する

> 旧版バトルシミュレーター（v1: `battle_simulator/` ＋ `js/battle_engine.js` ＋ `battle_simulator.html`）は 2026-06 に削除し、v2 に一本化した。使用していたテストデッキ・ルール仕様は `battle_simulator_v2/` 配下へ移設済み。

## 環境メモ

- この開発機に Node.js は入っていない（構文チェックやテストランナーは使えない前提）
- コメント・ログ・ドキュメントは日本語
