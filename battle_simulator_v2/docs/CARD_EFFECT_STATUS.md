# カード効果 実装状況（v2）

バトルシミュレーター v2（`battle_simulator_v2/`）のカード効果実装状況を管理する。
**正本は実コード**（`cards/<番号>.js` と `core/effects/`）。本ファイルは俯瞰・進捗管理用のサマリ。

> 数値は `json_file/card_data.json` と実レジストリ（`tests/coverage-export.html`）から算出。再集計コマンドは末尾「更新ルール」を参照。
> ブラウザテスト・カバレッジ書き出しはヘッドレス Edge（`scripts/tools/smoke-test-battle-sim.ps1` 等）で実行可能（Node.js 不要）。

最終更新: 2026-12-19

> **現時点の全体ステータス（2026-12-19 実測・Phase 5-Final 完了後）**:
> - **カードデータ規模**: `json_file/card_data.json` 3,304件 / 有効ユニーク番号 **1,529種**（説明用 `number: "null"` エントリ 2件＝1番号分を除外）
> - **全収録セット（`hBP01`〜`hBP10`・`hEB01`・`hSD01`〜`hSD21`・`hBD24`・`hPR`・`hYS01`・`hY01`〜`hY06`）**: **全1,529有効ユニーク種 100%動作達成**（手書き **1,230種** ＋ 自動コンパイル **63種** ＋ エクストラ能力のみのエンジンネイティブ処理 **47種** ＋ 純バニラ **189種** ＝ **未実装（TODO）0種**）。`cards/index.js` に全1,230ファイル登録済み（`import-check.html` 1,230/1,230 OK）。一覧は [CARD_EFFECT_CHECKLIST.md](CARD_EFFECT_CHECKLIST.md) 参照。
> - **テスト**: 全15テストスイート **382/382 PASS**・コンソールエラー0（`test.html` 184 / `test-phase3a` 15 / `test-phase3c` 29 / `test-belief` 10 / `test-ai-ismcts` 8 / `test-ui-refactor` 7 / `test-ui-difficulty` 9 / `test-cards-eb-sd` 18 / `test-cards-hbp09` 30 / `test-cards-hbp10` 20 / `test-refactor-b1..b4` 11+10+10+13 / オンライン同期 `online-test.html` 8）。新弾4デッキ含む `Hard`/`Master` 自動対戦6戦完走・`abtest.html` 正常動作。

> **2026-06-15 時点の旧セット残件解消記録**: §0-B の最難関カード（hSD11-001 SP / hSD13-001 /
> hBP06-030 / hBP02-087 / hBP07-083）および再監査で見つかった機能的残件2件をすべて実装完了（当時のルールテスト 72/72 合格 → その後 Q&A・全数監査・AIテスト追加で現在 160/160 合格）。
>
> 全カードの「保留/未実装/未対応」マーカーを実コードと再照合した結果（マルチエージェント監査）:
> - **STALE（実装済みなのに保留表記が残っていた）= 11件 → 2026-06-15 にコメント修正済み**（index.js 10件＋hBP04-006 JSDoc）。コードは元から実装済み。
> - **機能が欠けていた残件 = 2件 → 2026-06-15 に実装完了**:
>   1. **hBP04-005**（ラプラス推しスキル「総帥のお仕事」）: サイコロ「1度に3回振る時」限定の目5固定を実装。`ctx.rollDiceMany(n)`（バッチ文脈 `_diceBatchSize`）を追加し、`diceFixed` に `batchOf:3` を付与。3個振りカード5枚（hBP01-043/hBP04-058/hBP04-059/hBP06-071/hBP07-072）を rollDiceMany に移行。単発・5個振りには作用しない。回帰テスト追加。
>   2. **hBP08-020**（響咲リオナ アーツ「挑戦のまなざし」）: 「このターンにデッキから3枚以上アーカイブで+40」を汎用カウンタで実装。`player.deckArchivedThisTurn`＋`ctx.recordDeckArchive(n)`/`ctx.deckArchivedCountThisTurn()` を追加し、デッキ→アーカイブを行うカード約31枚＋engine（hBP06-007）に**加算専用の計上**を追記（移動ロジックは不変＝挙動を変えずに数えるだけ）。回帰テスト追加。
> - その他、§0-A/§0-B 実装時の説明的コメント（hBP02-100 / hBP07-005 / hBP08-102）は残件ではない。

---

## 0. 残件サマリ（2026-06-14 全カード全数監査 → 2026-06-15 §0-B 完了）

`cards/*.js` のうち「保留/未実装/未対応/TODO」を含む **282ファイルを全数監査**（マルチエージェントで実コードと突き合わせ）。判定は**コメントの語ではなく実コードの有無**で行った。

- **DONE（全効果実装済み・記述も正常）**: 大多数。特に hBD24系（66枚）・hBP08系（78枚）は全て DONE。
- **STALE（実装済みなのに保留記述が残存＝コメント消し忘れ）**: **0枚**。
  発見分（前ターンの8枚＋hBP03-113）は全て修正済み。**今「保留」と書かれている箇所は全て本当に未実装**。
- **PARTIAL（主要効果は実装済み・一部能力のみ未実装）**: 約70枚。下表参照。
- **DEFERRED（主要効果が丸ごと未実装）**: **0枚**。全カードで主目的の効果（アーツ基本/サーチ/ドロー/常時修正/主要スキル）は動作する。

> つまり「残件」＝**PARTIALカードの“一部能力”だけ**。カードとして全く動かないものは無い。

### 0-A. 既存フックで実装可能だった分 → **2026-06-14 実装完了**

監査で「未実装」と出たが必要な機構が既にあった分を、実装前に1枚ずつ「本当に未実装か」「機構が実在し正しく動くか」をコードで検証してから実装した（13枚＋hBP03-004）。全て 65/65 テスト合格・回帰なし。

| 機構 | 実装したカード（完了） |
|---|---|
| `onDamageOshiSkill.reduce` | hBP01-002（#Promise被ダメ-50・通常推しスキル） |
| `onDamageReceivedReact`（ダイス条件） | hBP01-027（V.7・コラボ限定・ターン1回） |
| 装着 `triggers.onBloom` | hBP01-121（キアラ・Bloomレベル上昇時のみ）, hBP02-097（オリー・ドロー後アーカイブ） |
| 装着 `triggers.onOpponentDown` | hBP01-115（1st以上すいせい） |
| arts `extraTargetZones` | hBP01-081（輝く彗星・相手バック対象化） |
| `auraDamageDelta`（-100000で「受けない/変動しない」） | hBP02-093（フブキ・バック）, hBP03-095（Debut/Spot・特殊受けない）, hBP06-082（古代武器付き前衛・アーツ-30）, hBP06-097（Buzz・相手メイン中変動しない） |
| `auraSpecialDmgPlus` | hBP02-041（おかゆ・相手センターへ特殊+20） |
| `ctx.artTarget`（対象依存） | hBP03-066（対象2nd→重なり1stアーカイブで+50）, hBP06-076（対象2nd＋LIMITEDイベント使用で+70） |
| 新規ターン修正 `artTargetAnyBack`（小さなエンジン追加） | hBP03-004（BAU BAU!・選んだ#Adventのアーツが相手バックも対象化） |

> 検証で判明した訂正: hBP06-030 は当初 `cheerArchiveReplace` で対応可と見たが、実際は「装着〈ルーナイト〉のアーカイブを別ホロメンへ付け替える」別機構が必要 → §0-B へ移動（本当に未対応）。

### 0-B. かつてエンジン機構が無く保留だった分 → **2026-06-14〜15 で大半を実装**

§0-B のほとんどを機構ごとに検証→実装→テスト（常に全コアテスト合格）。追加した主な機構:
装着 onCollab／onAttach-to-host（`onAttached`）／onEnter／onHealed／onSpecialDamageDealt／
onPerformanceStepStart・onEndStepStart（`_dispatchStepStart`）／再Bloom（`ctx.reBloom`）／
アーツ再使用（既存`reArts`流用）／リセット「お休みしない」（`noRestOnReset`＋game継続修正）／
色→無色変換（`artsCostAllColorless`）／軽減無効化（`damageNotReduced`）／アーツcanUse・対象制限／
LIMITED可変（`_limitedCap`）／ライフ免疫（`reduceOpponentLife`）／異名装着（`hostAttachRule`）／
サポートのデッキ戻し（`markReturnSelfToDeck`）／ダウン履歴参照／攻撃側 減るライフ-1／
ステージ→デッキ復帰フラグ／推し限定サポート差し替え（game-once）／他コラボのアーツ使用時（`onAllyArtsUse`）／
onDamageDealt・onOpponentDown への attackInfo 付与 等。

#### さらに実装した分（2026-06-15 追記）
特殊ダメ付与時の推しスキル割り込み（`onSpecialDamageDealtOshiSkill`, hBP06-006）／エールアーカイブ時の推しスキル
（`onCheerArchivedOshiSkill`, hBP01-008）／攻撃時誘発SP（hSD03-001）／ダウン誘発の相手ライフ-1ターン付与
（`onSourceDown`にダウン対象配列を付与, hBP06-095）／サイコロ目の宣言（`diceFixed.once`, hSD01-002）。

#### さらに実装（2026-06-15 追記2）
デッキ復帰時の選択トリガー（`returnHolomemToDeck` を generator 化＋`triggers.onReturnedToDeck`, hBP07-039）／
特殊Bloom（重なりを別の〈オーロ・クロニー〉へ移してBloom, hBP07-056）。

#### さらに実装（2026-06-15 追記3）
追加ターン（`p._extraTurnPending` でターン終端に同プレイヤー再開, hBP07-005）／じゃんけん（サブゲーム＋
特攻ターン修正 `tokkouPlus`, hBP03-071）／アーツ枠借用（`artsBorrow`＋アクションに借用アーツ情報, hBP07-048）。

#### さらに実装（2026-06-15 追記4）
推しスキル使用回数のカウント化（`usedOshiSkillThisTurn` を回数に、上限 `_oshiSkillCap`＝装着 `oshiSkillCapBonus` で+1。hBP02-087「[ターン1回]→[ターン2回]」）。

#### さらに実装（2026-06-15 追記5）
**ダメージ受け手差し替え割り込み**（hSD13-001「秩序の先駆者」）。`onDamageOshiSkill.redirect`（generatorで選んだホロメンを返す）を追加。
`_offerDamageOshiSkill` の `after` に `redirectTo` を渡し、算出済みダメージ値をその受け手へ移す（特攻/軽減は元の対象基準で確定済みの「そのダメージ」を移し替える解釈）。
`redirect` は `kind==='arts'` のときのみ提示（特殊ダメージ経路には出さない）。回帰テスト1件追加（計67）。

#### さらに実装（2026-06-15 追記6）
**エールアーカイブ枚数集計型SP**（hSD11-001「ニコたんの名を呼ぶがいいさ！」）。新フック `onCheerArchivedBatchOshiSkill` を追加。
`ctx.archiveCheer`（能力起因）が捨てた枚数を効果実行(ctx)ごとに `_flowGlowArchiveCount` に集計し、`_runEffect` 完了時に
`_cheerArchiveBatchGen` で1回だけ提示（`info.count`=枚数, `info.source`=ctx.sourceHolomem）。#FLOW GLOW発生源判定はカードの canUse 側。回帰テスト1件追加（計68）。

#### さらに実装（2026-06-15 追記7）
**装着カードのアーカイブ差し替え割り込み**（hBP06-030 ギフト「みんなへ感謝の気持ち」）。新フック `attachArchiveReplace` を追加。
ダウン処理 `finish` のアーカイブ直前に `_replaceAttachArchiveGen` が自ステージのギフトを提示し、差し替えた装着カードは
アーカイブされず宛先ホロメンに付く。`finish` を `_stepEffect` 経由の generator 駆動に変更（差し替え無しなら従来どおり同期完了）。回帰テスト1件追加（計69）。

#### さらに実装（2026-06-15 追記8）
**ターンをまたぐ継続修正**（hBP07-083 ブルームエフェクト「みんなのエナジードリンク」）。既存の `mod.untilTurn`
（`expireTurnModifiers` が `state.turn>=untilTurn` のエンドステップで消滅）で表現できると判明。Bloomは自分のターン(T)なので
`untilTurn=T+1`（次の相手のターン終了で消滅）。アーツ+40は「お互いの全員」なので両プレイヤーぶんの `artsPlus` を付与、
+60は2nd〈桃鈴ねね〉に `match`。回帰テスト1件追加（計70）。
※当初「公式裁定待ち」としていたが、テキストは明確で `untilTurn` 機構も既存だったため**過剰な保留**だった（実コードで再確認して解消）。

#### 残件: **なし**（§0-B の最難関カードはすべて実装完了。2026-06-15）

これまで残件としていた hSD11-001(SP) / hSD13-001 / hBP06-030 / hBP02-087 / hBP07-083 を含む全カードを実装し、
ルールテストは 70/70 合格。新規追加した割り込み/集計機構は registry.js 冒頭コメントに記載済み。

> 監査方法は再現可能。`grep -rln "保留\|未実装\|未対応\|TODO" cards/*.js` の各ファイルを実コードと突き合わせ、DONE/STALE/PARTIAL/DEFERRED で判定する。

---

## 1. 規模と全体像（`card_data.json` 3,304件 / 有効1,529ユニーク番号）

| 区分 | 枚数 | 状態 |
|---|---:|---|
| 有効ユニークカード番号総数 | 1,529 | 説明用 `number: "null"` エントリ2件を除外 |
| └ 効果なし・特性のみ（エンジンネイティブ処理） | 236 | **常に動作**（`coverage-export.html` の `vanilla`） |
| 　　・純バニラ（ホロメン基本アーツのみ・エール全96種 等） | 189 | def・コンパイル不要 |
| 　　・エクストラ能力のみ（「デッキに何枚でも入れられる」46種・Bloom不可1種） | 47 | `core/cards.js` の `normalizeCard` が処理 |
| └ 効果実装済み | **1,293** | 手書き **1,230** ＋ テキストコンパイラ自動 **63** |
| └ 未実装（TODO） | **0** | **全1,529有効ユニーク種 100%動作可能** |

「エンジンネイティブ処理」の内訳：アーツ基本ダメージ／特攻(tokkou)／バトンタッチ／Bloom／コラボ（ホロパワー獲得）／エクストラ能力（同名枚数無制限・ダウン時ライフ減少数・Bloom不可・〈別名〉扱い）など。

## 2. 実装方式（3層）

1. **エンジンネイティブ** … 純バニラ（189種）＋エクストラ能力のみのホロメン（47種）。何もしなくても動く。
2. **手書き定義** `cards/<番号>.js` ＋ `cards/index.js` 登録（現在 **1,230種**）… 固有・複雑効果およびカード固有AI評価。
3. **テキストコンパイラ** `core/effects/text-compiler.js`（現在 **63種** に適用）… 手書きが無いカードの効果文を自動実装。
   **スキル枠単位で全文を解釈できた枠のみ**実装（1文でも未知パターンが混じれば、その枠は未実装のまま＝安全側）。

優先順位: 手書き ＞ コンパイラ自動 ＞ 未実装（`TODO(効果未実装)` ログ）。

## 3. 製品別 進捗サマリ

**カード単位の完全な一覧と商品別内訳の正本は [CARD_EFFECT_CHECKLIST.md](CARD_EFFECT_CHECKLIST.md)**（`tests/coverage-export.html` ＋ `scripts/tools/build-effect-checklist.py` で自動生成）。

| 製品群 | ユニーク | ✅手書き | 🔧自動 | ネイティブ(エクストラ/純バニラ) | ❌実質未実装 | 状態 |
|---|---:|---:|---:|---:|---:|---|
| `hBD24` PRカード | 67 | 67 | 0 | 0 / 0 | 0 | **完了** |
| `hBP01` ブルーミングレディアンス | 126 | 101 | 0 | 9 / 16 | 0 | **完了** |
| `hBP02` クインテットスペクトラム | 102 | 83 | 0 | 8 / 11 | 0 | **完了** |
| `hBP03` エリートスパーク | 113 | 91 | 0 | 10 / 12 | 0 | **完了** |
| `hBP04` キュリアスユニバース | 106 | 73 | 10 | 9 / 14 | 0 | **完了** |
| `hBP05` エンチャントレガリア | 87 | 84 | 2 | 0 / 1 | 0 | **完了** |
| `hBP06` アヤカシヴァーミリオン | 104 | 99 | 0 | 1 / 4 | 0 | **完了** |
| `hBP07` ディーヴァフィーバー | 110 | 110 | 0 | 0 / 0 | 0 | **完了** |
| `hBP08` バウンサーバウンド | 110 | 104 | 6 | 0 / 0 | 0 | **完了** |
| `hBP09` ボリュームヴォルテックス | 111 | 98 | 12 | 0 / 1 | 0 | **完了** |
| `hBP10` グローリー・エコー | 102 | 87 | 14 | 0 / 1 | 0 | **完了** |
| `hEB01` サマー・ホログラム | 34 | 23 | 11 | 0 / 0 | 0 | **完了** |
| `hSD01`〜`hSD19` スタートデッキ各種 | 233 | 187 | 4 | 10 / 32 | 0 | **完了** |
| `hSD20`・`hSD21` アソビ★まわり隊！ | 22 | 17 | 4 | 0 / 1 | 0 | **完了** |
| `hPR` / `hYS01` / `hY01`〜`hY06` | 102 | 6 | 0 | 0 / 96 | 0 | **完了** |

> ※ 公式データは半角コロン「:」を使うため、`core/cards.js` の `fwColon` でスキルテキストのコロンを全角「：」に正規化している（パーサ／コンパイラは全角前提）。

### バトンタッチコストのデータ修正（2026-06-14）
card_data.json の `baton_touch` は個数を失い**全ホロメンが無色1**だった（2nd/Buzz 等は本来 ◇◇=無色2、一部 ◇◇◇）。
**根本原因はカード収集ツール** `card_list_update/cron_jobs/card_collector` の `parsers/card_parser.py` `parse_detail_info`：
バトン欄を `find('img')`（先頭1個のみ）で読み、◇→無色の単一文字列にしていた（全アイコン収集の `_parse_baton_touch` は定義のみで未使用）。
- 修正: `parse_detail_info` のバトンを `find_all('img')` で全アイコン収集し**色配列**（例 ["無色","無色"]）で保存。ついでにデバッグ print を除去。
- 収集ツールを再実行し `data/card_data.json` を再生成 → `json_file/card_data.json` に反映（**差分は baton_touch のみ**・件数2314不変・他フィールド差分0）。
- `core/cards.js` の `batonTouch` は配列形式を解釈（旧文字列とも後方互換）。バトンコスト参照カード（hBP08-052/047/004, hBP05-075, hBP03-111 等。既に `_effectiveBatonCost` 経由）が自動的に正しく動作。
- 併せて相手側コストアウラ `oppBatonCostDelta`／`oppArtsCostDelta` を追加し、**hBP08-053/104** を解消（保留16→15）。
- 回帰テスト追加（2nd=無色2 / Debut=無色1）。43/43 PASS。

### 保留対応（2026-06-14 第6ラウンド）— 残り保留 3枚
8つの汎用機構を追加し、保留13枚のうち10枚を解消（**13→3**）。追加した機構とテスト（コアテスト 43→52）:

- **全色扱いの色上書き**（消費側）: `engine._isTreatedAllColors(holomem)` を特攻判定に追加。ターン修正
  `kind:'treatedAllColors'`/`'colorOverrideAll'`（match でホロメン限定）が乗った対象はどの特攻色とも一致する。
  → **hBP08-068/073/074** が機能（既存 hBP08-006 の色上書き部分も同時に有効化）。
- **推しスキル使用時アクティブ化の追跡**: 推しスキル「無限の体力」(hBP03-006) がアクティブ化時に
  `kind:'activatedByOshiSkill'`（skillName 付き・ホロメン限定）を積む。→ **hBP06-069** アーツ+50。
- **推しスキルのホロパワーコスト書き換え**: `engine._effectiveOshiCost(skill, ownerIdx)` が自ステージ全ホロメンの
  `oshiSkillCostMod(skill, holomem, zone, engine, ownerIdx)` を合算。→ **hBP08-060** ギフト（コラボでモコちゃん！を-3→-2）。
- **ブルームエフェクトの発動経路マーカー**: `ctx.bloomSourceSkill`＋`bloomFromArchiveFlow({bloomSourceSkill})`。
  → **hBP04-061** ブルームエフェクト（SP推しスキル「蘇るオリー」経由のBloム時のみ回復）。
- **サイコロ出目の倍化＋共通ダイス回数カウンタ**: `ctx.rollDice()` が `kind:'diceDouble'`（発生源カードを match）で出目を倍化し、
  毎ロールを `kind:'abilityDiceRoll'` で計上。`ctx.abilityDiceCountThisTurn()`。→ **hBP08-045** コラボ（倍化）/ **hBP04-059**（全カードのダイス回数を合算）。
- **ターン終了時の遅延効果・起動型推しスキル**: `ctx.scheduleEndOfTurn(run,label)`＋`engine._runEndOfTurnEffects`／
  `onEndOfTurnOshiSkill`＋`engine._offerEndOfTurnOshiSkill`（7.7.3）。`player.centerArtsUsedNamesThisTurn` を追加。
  → **hBP08-007**（推しスキル「奏でるメロディー」＝ターン終了時の交代／SP後半のエール3枚アーカイブ遅延）。
- **アーカイブ起点の起動型能力**: `archiveActivatedAbilities[]` をコントローラーのアーカイブから走査・提示（kind:'archiveActivatedAbility'）。
  → **hBP08-044** ギフト「光、再び灯りて」（アーカイブのホロメン10枚以上で、このカードを使ってBloム）。
- **X コスト推しスキル**: engine の oshiSkill 実行で支払うホロパワー枚数を1枚ずつ選ばせ、その枚数を `ctx.payX` で run に渡す。
  → **hBP08-006**「Ina'nisの色彩」が完動（色上書き機構と合わせて）。

> **残り保留 3枚**（いずれもダメージ割り込みパイプライン／手札アーカイブ属性付けという中核の broad 機構が必要・継続保留）:
> - **hBP05-002** 推しスキル「IOFORIA~!」… 被ダメージ割り込み中にプレイヤー選択（エール付け替え）を挟む generator 版割り込みが必要（SP側は実装済み）。
> - **hBP01-005** 推しスキル「女幹部の采配」… 赤ホロメンの能力による手札アーカイブをコスト扱いで肩代わりする置換フックが必要（X コスト自体は対応済み・SP側も実装済み）。
> - **hBP05-083** ツール追加能力… 「付いているホロメンの能力で手札をアーカイブした時」の発生源属性付きトリガーが必要（アーツ+10は実装済み）。

### 保留対応（2026-06-14）— 残り保留 15枚（旧16枚時点の記録）
（第5ラウンド）**oppBatonCostDelta**（相手側アウラで相手のバトン必要エールを増減）を追加し hBP08-104 を解消（17→16）。当初38枚 → **16枚**（22枚解消）。
（第4ラウンド）さらに **onAllyArtsUse**（味方アーツ使用監視）/ **artTargetExtraTargets**（受動の条件付きアーツ対象拡張）/
**once 付き被ダメージ修正**（「最初に受けるダメージだけ」`consumeOnceDamageReceivedMods`）を追加し、hBP05-066/hBP08-059/hBP08-094 を解消（20→17）。
残り17枚は: 全色扱いの色上書き(hBP08-068/073/074) / ダイスの振り回数文脈・出目倍化(hBP04-005/059,hBP08-045) / 手札アーカイブのコスト置換＋Xコスト推し(hBP01-005) / 被ダメージ割り込み中の選択(hBP05-002) / 手札被アーカイブ誘発(hBP05-083) / ターン終了時の起動型推しスキル・遅延効果(hBP08-007) / デッキアーカイブ枚数カウント(hBP08-020) / アーカイブ起点の起動型ギフト(hBP08-044) / 推しコスト書き換え(hBP08-060) / バトン増コストの装着オーラ(hBP08-104) / 特定推しスキルでのアクティブ化追跡(hBP06-069) / Bloom経路マーカー(hBP04-061) / バトンコスト無色5以上の判定(hBP08-053 ※v2のバトンコストモデル上は成立しないため事実上対象外)。

#### （前ラウンド記録）残り20枚時点
さらに以下の機構を追加し hBP05-038/050, hBP08-018/031/049, hBP05-010, hBP07-108 を解消（25→20）:
- **推しスキル使用時誘発** `triggers.onOshiSkillUsed`（`ctx.oshiSkillInfo={text,sp}`）/ **アーツ対象拡張** `kind:'artTargetSecondBack'`（相手2ndバック）
- **ホロメン個別のターン内アーツ使用履歴** `player.artsUsedNamesThisTurn` / **相手のアーツ対象制限アウラ** `def.oppArtsTargetRestrict`（自分コラボ限定 等）
- **強制被ダメージトリガー** `attached.onDamageReceivedForced`（相手ターンに受けた時・選択なし）/ **エール被アーカイブ誘発** `def.onSelfCheerArchived`（archiveCheer 経由）
> 以下は旧「残り25枚」時点の記録。最新の残りは **20枚**（broad/個別機構依存）。

### （参考）保留対応 第1〜2パス記録 — 元の38枚から
旧セッションで「当時未対応の機構」を理由に保留したカードを2パスで再対応（保留 38→25）。追加した機構:
- 擬似エール供給 `attached.cheerSupply` / エール付与時 `attached.onCheerAttached` / ターン内エールアーカイブ記録 `player.cheerArchivedThisTurn`
- 装着カードへの `onArtsUse`・`onOpponentDown`・`onBloom` 通知（ホストのアーツ使用/相手ダウン/Bloom時に発火）
- **推しスキル使用時誘発** `triggers.onOshiSkillUsed`（自ステージのホロメンギフトに発火。`ctx.oshiSkillInfo={text,sp}` で種別判定。`_dispatchOshiSkillUsed`）
- **アーツ対象拡張** `kind:'artTargetSecondBack'`（相手2ndバックも対象。`effects.hasArtTargetMod` で `_performanceActions` が消費）
- 相手の決定ポイントを使った任意効果（onDown中に相手へ confirm 系の決定を提示）/ 追加Bloom（`def.specialBloom`）/ 攻撃時誘発推しスキル（既存 onDamageDealtOshiSkills）

解消（計13枚）: hBP01-118/126, hBP03-110/113/107(部分), hBP01-119, hBP02-095/096/001, hBP07-088, hBP05-084/038/050(ギフト部分), hBP08-018/102, hSD10-004。
> 残る **25枚**は、影響範囲が広い／個別機構が必要なものとして保留継続（各JSDocの「保留:」参照）。主な未対応機構: 全色扱いの色上書き / ダイスの振り回数文脈・出目倍化 / 手札アーカイブのコスト置換＋Xコスト推し / 被ダメージ割り込み中の選択 / 相手のアーツ対象制限 / デッキからのアーカイブ枚数カウント / エール被アーカイブ誘発 / 強制被ダメージトリガー / ホロメン個別のターン内アーツ使用履歴 / ターン終了時の起動型推しスキル・遅延効果 / Bloom経路マーカー / 推しスキルのコスト書き換え 等。

## 4. エンジン機構ステータス

### 実装済み
- アーツ解決パイプライン（基本値→テキスト効果`run`→特攻→装着/継続修正→受けダメージ修正→適用）
- 効果フック: `bloomEffect` / `collabEffect` / `arts.<名>.{dmgBonus,run}` / `support.{canUse,run}`
- 推しスキル `oshiSkill` / `spOshiSkill`（ホロパワーコスト）、**ダウン時推しスキル** `onDownOshiSkill`
- **ダウン時トリガー** `triggers.onDown`（`_processDown` でアーカイブ前に発火）
- **装着時トリガー** `triggers.onAttach`（手動の装着アクション／`ctx.attachSupportWithTrigger` で発火）
- 装着の常時修正 `attached.{artsPlus,hpPlus,specialDmgPlus,damageDelta}` ＋ `attachRule`
- ターン継続修正 `addTurnModifier`（**`amount` に関数を許可＝可変値を解決時に再評価**）
- **「ターンに1回」ヘルパー** `ctx.oncePerTurnUsed/markOncePerTurn`
- **起動型能力** `activatedAbilities[]`（メインステップの「[コスト]：[効果]」。ホロメン自身/装着カード）
- **相手をダウンさせた時** `triggers.onOpponentDown`（カード共通）＋ **アーツ固有 `arts.<名>.onDownDealt`**（「このアーツで〜時」）。アーツ解決時に順次発火・選択可
- **アーツ必要エール軽減** `artsCostReduceAura(src,target,engine)` ＋ ターン修正 `kind:'artCostReduce'`（`_effectiveArtCost`）
- **バトンタッチ必要エール軽減** ターン修正 `kind:'batonCostReduce'` ＋ 装着 `batonCostReduceAttached`（`_effectiveBatonCost`）
- **装着カードによるアーツ必要エール軽減** `artsCostReduceAttached(host,engine)`（◆Buzzで無色-1 等）
- **エールデッキscry** `ctx.lookTopCheerDeck(n)/cheerDeckToBottom/sendRevealedCheer`
- **アーツで与ダメージ時** `arts.<名>.onDamageDealt(ctx,dealt)`（ライフスティール等）
- **アーツ使用条件** `arts.<名>.canUse(ctx)`（条件未達なら選択肢に出ない）
- **Bloomした時** `triggers.onBloom`（装着カード等。ホストのBloomで発火）
- **ダウン時の減るライフ-N** `h.lifeReductionOnDown`（onDownで設定→ライフ計上時に反映）
- **コラボした時の傍観** `triggers.onCollab`（他ホロメンが反応。ctx.player.collab がコラボしたホロメン）
- **バトンタッチ移動時** `triggers.onBatonMove`（バックへ移動した時）
- **複数ターン継続修正** `mod.untilTurn`（「次の相手のターン終了まで」等）／コスト修正は負値で必要エール増加も可
- 特殊ダメージ `dealSpecialDamage`（特攻・装着の特殊ダメージ＋・受けダメージ軽減を加味）
- **常時アウラ** `auraArtsPlus/auraHpPlus/auraDamageDelta/auraSpecialDmgPlus`（別ホロメンを恒常強化/保護。「#0期生全員+30」「コラボが受けるダメージ-10」「受けない＝-100000」「〈X〉の特殊+20」等。`_auraSum` で味方ステージを走査）
- **アーツを使った時** `triggers.onArtsUse`（アーツ解決後に発火・選択可。ホロパワー操作/特殊ダメージ/エール送り等）
- **リアクティブ被ダメージ割り込み（汎用）** `_collectDamageResponders(target,kind,defIdx)` が①推しスキル `oshi.onDamageOshiSkill` ②対象の装着カード `onDamageReceivedReact` ③防御側ステージのホロメンギフト `onDamageReceivedReact` を集約し、防御側へ順に決定ポイントを提示する。**アーツダメージ（`_offerDamageOshiSkill`、同期）と特殊ダメージ（`ctx.dealSpecialDamage`、ジェネレータ内 yield）の両経路で発火**（hBP03-105 ファン-30 / hSD13-012 特殊シールド）
- **被ダメージのターン修正** `damageReceivedDelta` がターン修正 `kind:'damageReceivedDelta'`（ownerIdx/matchKind/match/amount）も合算。「このターン自分のバックは特殊ダメージを受けない」等（hSD13-012）
- **ダイス割り込み** `ctx.rollDice()` はジェネレータ。振った後に自分の装着カードの `onDiceRollReact` をコントローラーへ提示（「目を4として扱う」hBP06-103／「振り直す」hBP01-123）。`ctx.dealSpecialDamage` も同様にジェネレータ化済み（呼び出しは `yield* ctx.xxx(...)`）
- **ダメージ種別の伝播** `arts`/`special` をダメージパイプライン全体に通す。`damageReceivedDelta(h,zone,kind)`・`auraDamageDelta(src,target,zone,engine,kind)` が種別を受け取り、「特殊ダメージのみ無効」等を表現可能（hBP07-088）
- **相手パフォ終了時** `triggers.onOpponentPerformanceEnd`（相手のパフォーマンスステップ終了時に防御側へ発火。`ctx.lifeDecreasedThisPerf` でそのステップ中のライフ減少を判定。hBP03-083）
- **効果Bloom（手札から）** `ctx.runBloomEffect(def,card,holomem)`＋手札からのstack.unshift。通常のターン制限を迂回する効果Bloom（コラボ等）に使用（hBP07-050）
- **攻撃元条件つき被ダメージ修正** ダメージパイプラインに攻撃元ホロメン(attacker)を伝播。`auraDamageDelta(src,target,zone,engine,kind,attacker)`／`attached.damageDelta(...,attacker)` で「相手の1stから受けるアーツ-30」等を表現（hBP06-072。`src===target` の自己ギフトもこの経路）
- **アーツ対象拡張** `_targetHolomem(playerObj,{zone,index})` で center/collab/back を統一解決。ターン修正 `kind:'artTargetDamagedBack'`（match でホロメン限定）を持つホロメンのアーツは相手のHP減バックも対象にできる（hBP07-086）
- **お休み移動／リセット非アクティブ** `ctx.moveToBackRestedSkipReset(holomem)`（持ち主自動判定でバックへ移動＋rested＋`skipNextReset`）。リセットステップで `skipNextReset` 付きはアクティブにせずフラグ消費（hBP06-088）
- **相手の決定ポイント** `ctx.opponentChoosesHolomem({filter,title})` は request.player を相手にして相手に選ばせる。`ctx.moveToCollabOwner(holomem)`（コラボ扱いでない位置移動）と併用（hBP03-088 / hBP07-081コラボ）
- **アーツダメージのリダイレクト（複数対象）** `arts.<name>.redirectTargets(ctx)` が対象ホロメン配列を返すと、指定対象のかわりにそれらへ与える（特攻・被ダメージ修正・推しスキル割り込み・ダウン処理を対象ごとに実行）（hBP07-081アーツ：ギラファ付きで相手センター＋コラボ）
- **特殊Bloom（レベル無視）** `def.specialBloom(h,handCard,engine,ownerIdx)` が true ならメインのBloom候補に追加（レベル遷移条件のみ迂回）（hBP01-045：ライフ3以下でDebut→2nd）
- **再アーツ** ターン修正 `kind:'reArts'`（match・`used`フラグ）を持つホロメンは、使ったアーツ（`h.lastArtUsedIndex`）をもう1回だけ使える（`_performanceActions` が再提示、使用で消費）（hBP07-008）
- **タイミング誘発の推しスキル** `onDiceRollOshiSkill`（ダイス時。`_offerDiceReact` 内）／`onArtsUseOshiSkills`・`onDamageDealtOshiSkills`（攻撃時。`_offerTimingOshiSkills` がダメージ解決後に提示。配列で通常＋SP併記可。`ctx.attackInfo` 参照）（hBP02-005 / hBP01-007）
- **前衛移動ロック** `spOshiSkill` でターン修正 `kind:'cannotMoveFrontline'`（相手側・`untilTurn`で次相手ターン終了まで）を積み、バトンタッチ生成時に参照（hBP01-005 SP）
- **エールアーカイブのコスト置換** `ctx.archiveCheer(h,cheer,{ability})` をジェネレータ化。`opts.ability!==false` のとき装着カードの `cheerArchiveReplace`（「エール1枚のかわりにこのファンをアーカイブ」）を提示。バトンタッチ等のシステムコストは `ability:false` で対象外（hBP03-106）
- **全色扱いの色上書き** `engine._isTreatedAllColors(holomem)`（ターン修正 `treatedAllColors`/`colorOverrideAll` を特攻判定で読む。hBP08-006/068/073/074）
- **推しスキルのアクティブ化追跡** ターン修正 `activatedByOshiSkill`（skillName・ホロメン限定。hBP03-006→hBP06-069）
- **推しスキルのホロパワーコスト書き換え** `engine._effectiveOshiCost`＋カード def `oshiSkillCostMod`（hBP08-060 がコラボでモコちゃん！を-1）
- **ブルームエフェクトの発動経路マーカー** `ctx.bloomSourceSkill`＋`bloomFromArchiveFlow({bloomSourceSkill})`（hBP04-061：蘇るオリー経由のみ）
- **サイコロ出目の倍化＋共通ダイス回数カウンタ** `ctx.rollDice()` が `diceDouble`（発生源 match）で倍化・毎ロールを `abilityDiceRoll` で計上、`ctx.abilityDiceCountThisTurn()`（hBP08-045 / hBP04-059）
- **ターン終了時の遅延効果・起動型推しスキル** `ctx.scheduleEndOfTurn`＋`engine._runEndOfTurnEffects`／`onEndOfTurnOshiSkill`＋`engine._offerEndOfTurnOshiSkill`、`player.centerArtsUsedNamesThisTurn`（7.7.3。hBP08-007）
- **アーカイブ起点の起動型能力** カード def `archiveActivatedAbilities[]`（コントローラーのアーカイブを走査・提示。kind:'archiveActivatedAbility'。hBP08-044）
- **X コスト推しスキル** engine の oshiSkill 実行で支払うホロパワー枚数を1枚ずつ選ばせ、その枚数を `ctx.payX` で run に渡す（hBP08-006）
- **Q&A適合・全数監査（2026-06〜07）で追加した機構**:
  - 同時誘発・複数装備の解決順選択 `_runOrderedTriggers`（2件以上のときのみ所有プレイヤーが順序選択）
  - 同一プレイヤーの複数同時ダウン処理順選択（11.3.2）および不正カード処理（11.4：ツール/マスコット上限超過時の残す1枚選択）
  - 全色扱い常時アウラ `auraTreatedAllColors`（hBP08-110 Takodachi）と `_hasColor` / `_nameIs` による多色・別名・全色統一判定
  - SP推しスキル使用情報の厳密追跡 `_markSpOshiSkillUsed`（`p.spOshiSkillUsedInfo = {turn, oshiNumber, text}`）
  - 推しホロメン発の特殊ダメージ誘発＆専用アウラ `auraOshiSpecialDmgPlus`
  - エールステップ・ライフ処理を含む全経路での `attached.onCheerAttached` 発火（`_dispatchCheerAttached`）
  - 指定色コスト判定のバックトラック全探索（`_canPayArtCost`）と `aiSkip` による空振り宣言許容＆AI抑制の両立

### 未対応（継続課題）
既実装セット（`hBP01`〜`08`、`hSD01`〜`19`、`hBD24` 等）の手書き対象カードはすべて実装済み。細部のエッジケースとして残っているエンジン機構課題は [CARD_IMPL_AUDIT_2026-07.md](CARD_IMPL_AUDIT_2026-07.md) の「⚠ 未対応」節で管理している。

> 解消済み（2026-06-14〜15）の broad 機構と対応カード:
> - **被ダメージ割り込み中のプレイヤー選択（generator版）**: `onDamageOshiSkill` に `run`（generator・ダメージ非変更の副作用）を追加。アーツ経路（`_offerDamageOshiSkill`）と特殊経路（`dealSpecialDamage`）の両方が `run` を駆動。→ **hBP05-002「IOFORIA~!」**（被ダメージ時にエール付け替え）。
> - **手札アーカイブのコスト置換 / 発生源属性トリガー**: `ctx.archiveHandCard(card)` プリミティブ（推し `handArchiveCostReplace` でホロパワー置換／装着 `onHostHandArchived` 誘発）。→ **hBP01-005「女幹部の采配」**／**hBP05-083 ネリッサの杖**。
> - **デッキ戻り誘発**: `ctx.returnHolomemToDeck` ＋ `onReturnedToDeck`。→ **hBP07-004 はあと「はあちゃまなう」** / **hBP07-039**。

## 5. 手書き実装カード一覧

手書き定義は現在 **1,230枚**（`battle_simulator_v2/cards/*.js`）に達しているため、本ファイル内での抜粋列挙は廃止し、以下の2箇所を正本とする：

- **コード上の登録一覧（コメント付き）**: `battle_simulator_v2/cards/index.js`（`IMPLEMENTED` マップ・全1,230ファイル登録済み）
- **全カード番号別の分類リスト（✅手書き / 🔧自動 / ❌未実装）**: [CARD_EFFECT_CHECKLIST.md](CARD_EFFECT_CHECKLIST.md)

## 6. カバレッジ計測

- `battle_simulator_v2/tests/import-check.html` … `IMPLEMENTED` 全件の動的 import() 検証
- `battle_simulator_v2/tests/coverage.html` … ブラウザ上での製品別カバレッジ表示（`?missing=<製品名>` で未実装一覧を console 出力）
- `battle_simulator_v2/tests/coverage-export.html` ＋ `scripts/tools/build-effect-checklist.py` … ヘッドレス Edge のコンソール出力（`COVERAGE_JSON=`）から [CARD_EFFECT_CHECKLIST.md](CARD_EFFECT_CHECKLIST.md) を再生成
- `battle_simulator_v2/tests/test.html` … コアエンジン・ルール・カードロード・AIテスト

直近の実測値（2026-12-19・Phase 5-Final）: **手書き 1,230 / 自動コンパイル 63 / バニラ 236（純バニラ 189 ＋ エクストラ能力のみ 47） / 未実装(TODO) 0 / 合計 1,529種**。

## 7. テスト状況・現在の課題

- **全テストスイート（2026-12-19 Phase 5-Final 実測）**: ポート `18799` のヘッドレスEdgeで **全15テストスイート 382/382 PASS・コンソールエラー0**、`import-check.html` **1,230/1,230 OK**。
  - `test.html`: **184/184 PASS** / `test-phase3a.html`: **15/15 PASS** / `test-phase3c.html`: **29/29 PASS**
  - `test-belief.html`: **10/10 PASS** / `test-ai-ismcts.html`: **8/8 PASS**
  - `test-ui-refactor.html`: **7/7 PASS** / `test-ui-difficulty.html`: **9/9 PASS**
  - `test-cards-eb-sd.html`: **18/18 PASS** / `test-cards-hbp09.html`: **30/30 PASS** / `test-cards-hbp10.html`: **20/20 PASS**
  - `test-refactor-b1..b4.html`: **11 / 10 / 10 / 13 PASS**
  - `online/online-test.html`: **8/8 PASS**
- **自動対戦・A/Bテスト**: 新弾4デッキ（`百灯キョーコ` / `熱千めら` / `轟はじめ` / `獅白ぼたん`）は `buildGameDeck` エラー0・プロファイル一致100%。新弾同士および既存デッキとの `Hard`/`Master` 対戦6戦が全戦完走・勝敗決着・終局70/70保存則維持・エラー0。`abtest.html?seeds=1-1&turns=2` も4戦完走（`draw=0`, NEW 3-1 75.0%）。
- **今後の継続課題**:
  - [CARD_IMPL_AUDIT_2026-07.md](CARD_IMPL_AUDIT_2026-07.md) 等で抽出された細部エッジケースの継続確認および新弾発売時の追加対応

## 8. このファイルの更新ルール

- 新弾のカードデータ更新や手書きカードの追加/削除を行ったら、`coverage-export.html` ＋ `scripts/tools/build-effect-checklist.py` で [CARD_EFFECT_CHECKLIST.md](CARD_EFFECT_CHECKLIST.md) を再生成し、本ファイルの §1・§3・§6 の数値を同期する。
- 新しいエンジン機構やフックを追加したら、`core/effects/registry.js` 冒頭コメント（正本）を更新した上で本ファイルの §4 に追記する。
