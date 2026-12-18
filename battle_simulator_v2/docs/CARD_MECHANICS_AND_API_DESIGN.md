# カード機構全量分析・汎用API・エンジン基盤・不完全情報AI 設計仕様書

> **位置付け**: 本書は **Phase 3（エンジン分割・汎用処理・AI基盤実装）** および **Phase 4（新弾実装＋既存999枚のコード削減リファクタリング）** の**設計正本**である。
> - **実施日 / 基準日**: 2026-12-19
> - **準拠ルール**: [RULES_SPEC.md](RULES_SPEC.md)（総合ルール ver.1.10.1 / Q1〜Q819）
> - **先行監査**: [RULES_GAP_AUDIT.md](RULES_GAP_AUDIT.md)
> - **対象データ実測**:
>   - `json_file/card_data.json`: 生レコード **3,304件** / 有効ユニークカード番号 **1,529種**（除外ティーチング説明用カード 2件: `selehGS26_teaching`, `sele09_teaching`）
>   - `battle_simulator_v2/cards/*.js`: 手書き実装 **999ファイル**（総行数 **46,377行** / 非空 **44,453行** / コメント除コード **29,592行** / 平均 **46.4行**・コード **29.6行**）
>   - `battle_simulator_v2/core/engine.js`: **3,105行** / `core/effects/context.js`: **1,246行** / `core/effects/text-compiler.js`: **1,434行** / `core/effects/system.js`: **280行** / `core/effects/registry.js`: **159行**

> [!IMPORTANT]
> **設計の基本原則（ユーザーの設計方針）**
> 1. **共通化・宣言化**: デッキサーチ、トップN枚閲覧、アーカイブ回収、エール送付/付け替え、コスト支払い等の汎用処理は `ctx.*` 高レベルアクションAPIに集約し、カード定義は「条件（`CardMatch` / `HolomemMatch`）と枚数・オプション」を渡すだけにする。
> 2. **バグ根絶の単一ソース**: 多色・全色扱い（`_hasColor`）、別名エクストラ（`_nameIs`）、マルチBloomレベル（`hBP09-022`）、領域限定（13.5）、非公開領域「見つからなかったことにする」（4.1.2.3）、前段不発時強制シャッフル（Q751）、ステージ上限6ガード、領域保存則を共通層で自動保証し、カード個別実装での再発明・生比較を禁止する。
> 3. **フェアな不完全情報AI**: カンニングをせず、対戦中に対戦者が合法的に知り得る情報のみを `KnowledgeTracker` で追跡し、`engine.clone()` 決定化＋推し/観測札からの `BeliefState` 相手デッキ予測を用いて数ターン先の勝率最大化を図る。

---

## 第1章：未実装カード全数棚卸しと要求ギミック分類

### 1.1 全1,529有効ユニーク種の実装ステータス総覧

`normalizeCard()` と現行 `compileCard()`（`battle_simulator_v2/core/effects/text-compiler.js`）を全1,529有効ユニーク種に適用した実測結果は以下の通り。

| 区分 | カード種数 | 内訳 / 備考 |
|------|-----------:|-------------|
| エールカード（効果なし・データ完結） | **96** | `CardKind.CHEER` |
| 手書き実装済み（`cards/*.js`） | **999** | `hBP01–08`, `hSD01–19` 等（孤児ファイル 0 件） |
| バニラ（効果テキスト・エクストラ無し） | **93** | うち新弾5セットは 3種（`hBP09-053`, `hBP10-059`, `hSD20-004`） |
| 自動コンパイル完全実装（`autoFull`） | **31** | 新弾5セット 16種 + 旧弾 15種（※§1.4A に検証注意点） |
| エクストラ能力のみ（`cards.js` で完結済み） | **47** | **すべて旧弾**（`unlimitedInDeck` 46種 + `cannotBloom` 1種: `hSD01-014`） |
| **実質実装が必要な未実装効果カード** | **263** | **新弾5セット 250種（`autoNone` 231 + `autoPartial` 19）＋ 旧弾 `autoPartial` 13種** |
| **合計** | **1,529** | `96 + 999 + 93 + 31 + 47 + 263 = 1,529`（一致） |

> [!NOTE]
> **`RULES_GAP_AUDIT.md` 時点からの事実整理（旧弾未実装の正体）**
> 全1,529種を1枚残らず照合した結果、旧弾（`hBP01–08`, `hSD01–19`）の `autoNone` **47種は100%「エクストラ能力のみ」**（デッキ無制限 46種＋Bloom不可 1種 `hSD01-014`）であり、`cards.js` のエクストラ解析で完結済み（手書きファイル不要）である。旧弾で実際に未実装の効果枠が残っているのは **`autoPartial` の13種・13枠のみ** である。

#### セット別内訳（未実装・自動実装が存在する全セット）

| セット | 総数 | 手書き | バニラ | `autoFull` | `autoPartial` | `autoNone`（実効果） | `autoNone`（Extraのみ） | 要実装計 |
|--------|-----:|-------:|-------:|-----------:|--------------:|---------------------:|------------------------:|---------:|
| `hBP09`（ボリュームヴォルテックス） | 111 | 0 | 1 | 5 | 7 | 98 | 0 | **105** |
| `hBP10`（グローリー・エコー） | 102 | 0 | 1 | 4 | 8 | 89 | 0 | **97** |
| `hEB01`（サマー・ホログラム） | 34 | 0 | 0 | 6 | 2 | 26 | 0 | **28** |
| `hSD20`（推し 百灯キョーコ） | 14 | 0 | 1 | 1 | 2 | 10 | 0 | **12** |
| `hSD21`（推し 熱千めら） | 8 | 0 | 0 | 0 | 0 | 8 | 0 | **8** |
| **新弾5セット小計** | **269** | **0** | **3** | **16** | **19** | **231** | **0** | **250** |
| 旧弾 `hBP04` | 106 | 71 | 14 | 8 | 4 | 0 | 9 | **4** |
| 旧弾 `hBP05` | 87 | 82 | 1 | 1 | 3 | 0 | 0 | **3** |
| 旧弾 `hBP08` | 110 | 102 | 0 | 4 | 4 | 0 | 0 | **4** |
| 旧弾 `hSD14` / `hSD19` | 21 | 14 | 5 | 0 | 2 | 0 | 0 | **2** |
| その他旧弾（`hBP01–03,06`, `hSD01–13,17`） | — | — | — | 2（hSD17） | 0 | 0 | 38 | **0** |
| **旧弾要実装小計** | — | — | — | **15** | **13** | **0** | **47** | **13** |
| **要実装合計** | — | — | — | **31** | **32** | **231** | **47** | **263** |

※ 旧弾 `autoPartial` 13種（全件）:
- `hBP08`: `hBP08-017`（アーツ）, `hBP08-055`（アーツ）, `hBP08-070`（アーツ）, `hBP08-089`（ブルーム）
- `hBP05`: `hBP05-017`（アーツ2）, `hBP05-033`（アーツ1）, `hBP05-071`（アーツ）
- `hBP04`: `hBP04-012`（アーツ）, `hBP04-014`（ブルーム）, `hBP04-036`（アーツ）, `hBP04-053`（アーツ）
- `hSD14`: `hSD14-008`（アーツ） / `hSD19`: `hSD19-007`（アーツ）

---

### 1.2 未コンパイル全スキル枠の内訳とブロッカー頻度

要実装 **263種** 上に存在する未コンパイルスキル枠は合計 **378枠**（うち `エクストラ` 20枠は `cards.js` で解析済みのため実質 **358枠**）。これに加え、推しホロメンの **`oshiStageSkill` 未実装 15枠**（全22種中7種実装済み）を加えた **計 373枠** が Phase 4 実装対象である。

| スキル枠種別 | 未実装枠数 | 備考 |
|--------------|-----------:|------|
| アーツ（`art`） | **129** | 最多数。条件付き+N・再アーツ・回数参照・エール付け替え等 |
| ギフト（`ギフト`） | **58** | `text-compiler.js` 非対応枠。常時軽減・ダウン時・被弾時・コスト減・新機構 |
| コラボエフェクト | **55** | 後攻1T限定（18枠）・複数名サーチ・ホロパワー・条件分岐が主要ブロッカー |
| ブルームエフェクト | **44** | 推し条件・アーカイブ参照・ターン1回・下スタック・ホロパワーが主要ブロッカー |
| サポート（イベント） | **35** | 前段使用条件（23枠）・両者効果・相手操作・時限誘発・モード選択・じゃんけん |
| 推しスキル（`oshiSkill`） | **18** | Xコスト・タイミング系（`〜時に使える：`）・相手操作・複数条件 |
| 装着サポート（ツール） | **13** | 全9件の `能力追加` ツール（`hEB01-034`, `hBP09-108..110`, `hSD20-014`, `hSD21-008`, `hBP10-100..102`）等 |
| サポート（アイテム） | **3** | `hBP09-090`, `hBP10-085`, `hEB01-025` |
| SP推しスキル（`spOshiSkill`） | **3** | `hBP09-006`, `hBP10-003`, `hBP10-006` |
| （参考）エクストラ（`cards.js` 対応済） | *(20)* | `extraLifeLossOnDown` 等（新規パターン 0 種） |
| **実質小計（`oshiStageSkill` 除く）** | **358** | `129+58+55+44+35+18+13+3+3 = 358` |
| **推しステージスキル（未実装）** | **15** | §1.3 全一覧（全22種中 7種既実装・15種未実装） |
| **Phase 4 対象総枠数** | **373** | 全1,529種中、漏れ 0 |

#### ブロッカーパターン出現頻度（実質 358枠・重複カウント）

| 上位ブロッカー（出現枠数） | 主な影響 |
|---------------------------:|----------|
| 単純な構文差（`なら` vs `時` / 語順 / 複数文） (**63**) | `text-compiler.js` 拡張だけで即解消可能 |
| `[領域限定]` キーワード (**34**) | 13.5 共通ガード追加で解消（全1,529種中127種・未手書き31種） |
| ホロパワー参照/操作 (**29**) | LIFOヘルパー＋`lookHoloPowerAndPick` / `millToHoloPower` |
| 推しスキル `[ターンに1回]` 等未対応構文 (**29**) | Xコスト / タイミング型 / 新アクション |
| `自分の推しホロメンが〈X〉なら` (**25**) | `ifOshiName` を `なら`・サポート・アーツへ拡大 |
| ステージの〈X〉数/存在条件 (**23**) | `ifStageName` / `perStageName` 拡大 |
| サポート前段使用条件 `このカードは、〜` (**23**) | `compileSupport` 前置条件パーサ拡大 |
| `デッキの下に戻す` / `上に戻す` (**20 / 3**) | `returnCardsToDeck` / `drawThenReturn` |
| アーツ必要エール増減/全無色化 (**18**) | 継続効果フック統一（§3.4） |
| `自分が後攻で最初のターンなら` (**18**) | `ifFirstTurnGoingSecond` 追加だけで大量自動化 |
| アーカイブ枚数参照 (**18**) | `archiveCount` 条件/スケール |
| `ダウンさせた時` / `ダウンした時` (**13 / 10**) | `triggers.onOpponentDown` / `onDown` / `attached.onHostDown` |
| 相手領域操作（エール/デッキ/ホロパワー/手札） (**12**) | `side: 'opp'` 対応の汎用アクション |
| エール付け替え / 自エールコスト (**10 / 10**) | `moveCheers` / `payCost` |
| `能力追加` ツール (**9**) | 未手書き9種全件（`hEB01-034`, `hBP09-108..110`, `hSD20-014`, `hSD21-008`, `hBP10-100..102`） |
| 割り振り（`割り振って`） (**9**) | `distribute: true` モードを汎用APIに組み込み |
| `[ターンに1回]` 名前指定制限 (**9**) | `oncePerTurn` をコンパイラ生成物に統合 |
| 複数条件 `1枚ずつ` サーチ (**8**) | `searchDeckToHand({ specs: [...], each: true })` |
| `ギフトを持つ` フィルタ (**7**) | `CardMatch.hasGift: true` |

> [!NOTE]
> `json_file/card_data.json` 全1,529種のエクストラ能力（計172件）は以下の4類型7文面のみであり、**新弾による新規エクストラ種別は存在しない**（`cards.js` で解析済み）。
> - デッキに何枚でも入れられる (72) / ダウン時ライフ-2 (68) / Bloomできない (27) / 別名「としても扱う」 (5: `FUWAMOCO`×2, `ラムダック`, `miComet`, `SorAZ`)
>
> また、**領域限定（13.5）** は全1,529種中 **127種**（未手書き **31種**）に出現し、4パターンのみである：
> `[センターポジション限定]`(68) / `[コラボポジション限定]`(39) / `[センターポジション・コラボポジション限定]`(17) / `[バックポジション限定]`(7)。

---

### 1.3 推しステージスキル全22種の完全マトリクス

| カード番号 | 推し名 | 実装状況 | 能力概要 | 必須フック / 備考 |
|-----------|--------|----------|----------|-------------------|
| `hBP07-001` | 角巻わため | ✅ 既実装 | 自〈わため〉がアーツ使用時：デッキ上1をホロパワー | 既存 `onArtsUse` |
| `hBP07-004` | 赤井はあと | ✅ 既実装 | [ターン1]自〈はあと〉が自能力でデッキ戻り時：2ドロー | 既存 `onReturnedToDeck` |
| `hBP07-006` | AZKi | ✅ 既実装 | ホロパワー1枚につきセンター〈AZKi〉アーツ+20 | 既存 `artsPlus` |
| `hBP08-002` | セシリア | ✅ 既実装 | 自〈セシリア〉全員はリセットでアクティブにならない | 既存 `skipResetActive` |
| `hBP08-003` | FUWAMOCO | ✅ 既実装 | 〈フワワ/モココ〉の赤エールを青としても扱う | 既存 `cheerColorAlias` |
| `hBP08-005` | 鷹嶺ルイ | ✅ 既実装 | ターン終了時、センター〈ルイ〉＆コラボ在なら手札4まで引く | 既存 `onTurnEnd` |
| `hBP08-006` | 一伊那尓栖 | ✅ 既実装 | 相手全員が相手推しと異色なら〈イナ〉アーツのエール不要 | 既存 `artsCostFree` |
| **`hBP09-001`** | 大空スバル | ⬜ 未実装 | 自〈スバル〉全員のアーツに必要な白-1 | **`oshiStageSkill.artsCostReduce`** |
| **`hBP09-002`** | 轟はじめ | ⬜ 未実装 | [ターン1]自〈はじめ〉がバトンタッチ時：デッキ上1→HP | **`oshiStageSkill.onBatonTouch`** |
| **`hBP09-003`** | 白銀ノエル | ⬜ 未実装 | [ターン1]〈牛丼〉使用時：エール上1→〈ノエル〉、2nd在なら1引 | **`oshiStageSkill.onSupportPlayed`** |
| **`hBP09-004`** | カエラ | ⬜ 未実装 | [ターン1]`#カエラ'sアームズ`ツールを〈カエラ〉装着時：2引 | **`oshiStageSkill.onAttached`** |
| **`hBP09-005`** | 常闇トワ | ⬜ 未実装 | [ターン1]センター〈トワ〉アーツ後、**異なるアーツ名**をもう1回 | **`oshiStageSkill.reArtsDifferentName`**（Q709） |
| **`hBP09-007`** | 雪花ラミィ | ⬜ 未実装 | 自〈ラミィ〉全員+20（アーカイブ`#ラミィのお酒`5+なら+50） | 既存 `artsPlus`（動的） |
| **`hBP10-001`** | 獅白ぼたん | ⬜ 未実装 | このターン3回目アーツ時1引／4回目アーツ+30 | **`oshiStageSkill.onArtsNth` / `artsPlus`（`artsUsedCountThisTurn`）** |
| **`hBP10-002`** | アユンダ・リス | ⬜ 未実装 | [ターン1]センター〈リス〉ならエールステップ後にもう1回 | **`oshiStageSkill.extraCheerStep`** |
| **`hBP10-004`** | 儒烏風亭らでん | ⬜ 未実装 | **ゲーム開始前**にデッキ上10枚をホロパワー（1枚ずつ） | `onGameStart`（Phase 2-Aで枠追加済・カード定義実装のみ） |
| **`hBP10-005`** | 一条莉々華 | ⬜ 未実装 | ターン終了時ライフ上1→エールデッキ下（ライフ3↓＆コラボ〈莉々華〉なら免除） | 既存 `onTurnEnd`＋**LIFO `popLife`** |
| **`hEB01-001`** | ときのそら | ⬜ 未実装 | ターン終了時センター＆コラボ〈そら〉ならHP+1、2nd在なら1引 | 既存 `onTurnEnd` |
| **`hEB01-002`** | 宝鐘マリン | ⬜ 未実装 | **パフォーマンス開始時**、コラボ在なら今ターンBloom済センター〈マリン〉を青ホロメンで再Bloom | **`oshiStageSkill.onPerformanceStepStart`**＋`reBloom` |
| **`hEB01-003`** | 博衣こより | ⬜ 未実装 | 自〈こよりの助手くん〉1枚につき推し/黄〈こより〉のデッキ上公開枚数+1 | **`oshiStageSkill.revealCountBonus`** |
| **`hSD20-001`** | 百灯キョーコ | ⬜ 未実装 | コラボ時＆センター〈キョーコ〉ならエール上1→コラボ | **`oshiStageSkill.onCollab`**（Q753–754 同時誘発任意順） |
| **`hSD21-001`** | 熱千めら | ⬜ 未実装 | コラボ時＆センター〈めら〉なら1ドロー＆手札1アーカイブ | **`oshiStageSkill.onCollab`**（Q753–754 同時誘発任意順） |

※ `hBP09-006`（ヴィヴィ）、`hBP10-003`（アキ）、`hBP10-006`（つづり）は推しステージスキルを持たない。

---

### 1.4 4段階実装分類と新エンジンフック必須カード全リスト

#### A. 既存 `text-compiler.js` で既に自動実装済み（`autoFull`: 31種）
- 新弾（16種）:
  - `hBP09`: `hBP09-013`, `hBP09-028`, `hBP09-040`, `hBP09-080`, `hBP09-111`
  - `hBP10`: `hBP10-015`, `hBP10-024`, `hBP10-041`, `hBP10-063`
  - `hEB01`: `hEB01-004`, `hEB01-008`, `hEB01-011`, `hEB01-013`, `hEB01-014`, `hEB01-031`
  - `hSD20`: `hSD20-012`
- 旧弾（15種）:
  - `hBP08`: `hBP08-010`, `hBP08-036`, `hBP08-063`, `hBP08-075`
  - `hSD17`: `hSD17-005`, `hSD17-009`
  - `hBP05`: `hBP05-060`
  - `hBP04`: `hBP04-026`, `hBP04-027`, `hBP04-035`, `hBP04-041`, `hBP04-052`, `hBP04-071`, `hBP04-076`, `hBP04-081`
- **検証注意点**: Phase 3 の `text-compiler.js` 改修（§3.5: 多色・全色・`_nameIs`・`10.7.2.3.7` 空振りチェック・`KnowledgeTracker` 連携）後、上記31種を回帰テストで全件再確認する。

#### B. `text-compiler.js` 拡張で自動実装可能になる枠（推定 **約115〜135枠**）
§3.5 の拡張（`if` の `なら`/`時` 揺れ吸収、領域限定 `[...限定]`、後攻1T限定、`ifOshiName` 拡大、`oncePerTurn`、`returnToDeckBottom/Top`、`archiveCount`、`stageNameCount`、`selfCheerCost`、`moveCheer`、`distribute`、複数条件 `1枚ずつ` サーチ、`hasGift`/`nameContains`、`support.canUse` 前置条件、`drawThenArchive` 汎用化）を入れることで、以下の**純定型カード群が手書きゼロで完全自動化**される：
- 旧弾 `autoPartial` のうち **10枠**（`hBP08-017`, `hBP08-055`, `hBP08-070`, `hBP08-089`, `hSD19-007`, `hSD14-008`, `hBP05-033`, `hBP05-071`, `hBP04-012`, `hBP04-014`）
- 新弾の定型コラボ（後攻1Tサーチ、複数名1枚ずつサーチ、エール送付、ドロー＆ボトム戻し）約 **35〜40枠**
- 新弾の定型ブルーム（推し条件付きエール/ドロー/トップ閲覧/アーカイブ回収/ターン1回）約 **25〜30枠**
- 新弾の定型アーツ（`+N` 条件、`なら` 語尾、ステージ名/アーカイブ数スケール、エール付け替え、特殊ダメ、対象レベル条件）約 **40〜50枠**
- 新弾の定型イベント（推し条件前置＋ドロー/バフ/エール/アーカイブ回収）約 **10〜15枠**

#### C. 既存エンジン＋第2章の高レベル汎用APIで簡潔に手書きできる枠（推定 **約135〜155枠**）
新フック追加なしで実装可能だが、条件分岐・相手選択・`ギフト`・複合コスト等のため個別定義ファイルで記述した方が安全・明瞭なもの（各ファイル **10〜30行** 程度に収まる）：
- 例: `hBP09-006`（ヴィヴィ推し/SP: 双方ドロー・全手札+アーカイブ戻し）, `hBP09-023`（ゼータ Buzz）, `hBP09-045`（はあと2nd）, `hBP09-050`（ベールズ2nd）, `hBP09-091..093`, `hBP09-098..100`, `hBP09-103..107`, `hBP10-003`（アキ推し/SP）, `hBP10-006`（つづり推し/SP）, `hBP10-020..023`, `hBP10-025`, `hBP10-035`, `hBP10-038`, `hBP10-040`, `hBP10-042..043`, `hBP10-045..046`, `hBP10-048..051`, `hBP10-053..055`, `hBP10-066`（既存 `specialBloom`）, `hBP10-067`（既存 `artTargetSecondBack`）, `hBP10-068`, `hBP10-070..078`, `hBP10-080`, `hBP10-085`, `hBP10-087..091`, `hBP10-093..094`, `hBP10-097..098`, `hEB01-005..007`, `hEB01-009`, `hEB01-012`, `hEB01-015..021`, `hEB01-023..030`, `hSD20-002..011`, `hSD21-002..007`, `hBP04-036`（アーツ対象チェック）, `hBP04-053`（ホロパワー上公開＆下戻し） 等。

#### D. 新エンジンフック / 新状態変数 / パイプライン改修が必須なカード（**全件リスト**）

| カテゴリ | 対象カード番号（カード名） | スキル枠 | 必須仕様・新フック / 新状態変数 | 根拠 / Q |
|----------|---------------------------|----------|----------------------------------|----------|
| **ゲーム開始前** | `hBP10-004`（儒烏風亭らでん） | 推しステージ | `6.2.1.12` ゲーム開始前にデッキ上10→ホロパワー（1枚ずつ） | Q777（※Phase 2-Aで枠追加済） |
| **初期ライフ10 & 差分参照** | `hBP10-005`（一条莉々華） / `hBP10-061` / `hBP10-065` / `hBP10-098` | 推しステージ / アーツ / ブルーム / イベント | **`player.initialLife`** フィールド保持（「初期ライフからN以上減っている」判定） | `hBP10-005` ライフ10 |
| **推しステージ新フック** | `hBP09-001`（スバル） | 推しステージ | **`oshiStageSkill.artsCostReduce`** | 12.2 |
| | `hBP09-002`（はじめ） | 推しステージ | **`oshiStageSkill.onBatonTouch`** | 12.2 |
| | `hBP09-003`（ノエル） | 推しステージ | **`oshiStageSkill.onSupportPlayed`** | 12.2 |
| | `hBP09-004`（カエラ） | 推しステージ | **`oshiStageSkill.onAttached`** | 12.2 |
| | `hBP09-005`（トワ） | 推しステージ | **`oshiStageSkill.reArtsDifferentName`** | Q709 |
| | `hBP10-001`（ぼたん） | 推しステージ | **`oshiStageSkill.onArtsNth`** + `artsUsedCountThisTurn` | 12.2 |
| | `hBP10-002`（リス） | 推しステージ | **`oshiStageSkill.extraCheerStep`**（追加エールステップ遷移） | 7.4 / 12.2 |
| | `hEB01-002`（マリン） | 推しステージ | **`oshiStageSkill.onPerformanceStepStart`** | 7.6.2 / 12.2 |
| | `hEB01-003`（こより） | 推しステージ | **`oshiStageSkill.revealCountBonus`**（公開枚数+N） | 12.2 |
| | `hSD20-001`（キョーコ） / `hSD21-001`（めら） | 推しステージ | **`oshiStageSkill.onCollab`**（コラボエフェクトと同時誘発・任意順） | Q753–Q754 |
| **マルチBloomレベル** | `hBP09-022`（角巻わため） | ブルーム | **`bloomLevelAliases`** 継続修正（元レベル＋`2nd` 両方扱い）。※全 `cards/*.js` の `bloomLevel === '2nd'` 43ファイルへの波及要対応 | 2.3 / Q705–706, Q766 |
| **再アーツ拡張・回数** | `hBP09-005`, `hBP10-007`, `hBP10-011`, `hBP10-012`, `hBP10-013`, `hEB01-010`, `hBP09-055..057`, `hBP10-001`, `hBP10-009`, `hBP10-013`, `hBP09-101` | 推しステージ / アーツ / イベント | **`reArts` の別名アーツ可**（`diffName: true`）、時限自動能力化（`5.25.1`）、コスト付き再アーツ（`hEB01-010`）、**`player.artsUsedCountThisTurn`**（Q712–713）、**N回目アーツ時対象拡張**（`hBP09-101`） | 5.25 / Q695, Q709–713, Q780–788 |
| **エール価値倍率** | `hBP10-084`（虎金妃笑虎） | ギフト | **`cheerCountMultiplier`**（非重複、コスト・枚数カウント双方へ波及） | Q799–802 |
| **ツール上限2枚** | `hBP09-044`（カエラ） | ギフト | `hostAttachRule.tool`（※Phase 2-Aで枠追加済。Bloom超過アーカイブ `hBP09-044→043` 含む） | 5.17.3.3 / Q722–723 |
| **ツール色エイリアス** | `hBP09-108`（常闇トワのブレイクマイク） | ツール（能力追加） | **`attached.cheerColorAlias`**（`context.cheerEffectiveColors` とコスト判定で装着側も走査） | 2.4 |
| **ツール由来トリガー** | `hBP09-109`（メイクアップ）, `hBP09-110`（雪夜月）, `hEB01-034`（なんでも爆解！） | ツール（能力追加） | **`onPerformanceStepEnd`**（ターンプレイヤー側＋装着カード＋7.6.5–6再ループ） | 7.6.5–6 |
| | `hEB01-033`（ビーチボール）, `hBP10-102`（つづりのライフル） | ツール（能力追加） | **`attached.onHostArtsUse`**（ホスト発生源 Q776） | 5.19 / Q776 |
| | `hBP10-099`（アケコン）, `hBP10-101`（プテラノドン） | ツール（能力追加） | **`attached.onHostDown`**, **`attached.onHostCollab`** | 5.19 / 11.3.1 |
| | `hBP10-100`（ティラノサウルス） | ツール（能力追加） | **`attached.canUseArts`**（コラボ不在時アーツ不可）＋ **`attached.downLifeAdd`**（加算+2、Q812–813で撤去回避） | Q812–813 |
| | `hSD20-014`（拡声器）, `hSD21-008`（拍子木） | ツール（能力追加） | `attached.onOpponentDown`（11.3.1.1 統合） | 11.3.1.1 |
| **ダウン前交代割り込み** | `hBP10-092`（獅白杯） | イベント（付与） | **ダウン処理前**の交代割り込みフック（`onBeforeDownProcess` / 位置条件ギフトを交代後判定） | Q718, Q767, Q771, Q818–819 |
| **開始時時限誘発 / 強制突入** | `hBP10-095`（チキン温め会場）, `hBP10-096`（貯金箱籠城ASMR） | イベント | **`state.delayedTriggers`**（「次の自分/相手のパフォーマンスステップ開始時」＋対象スナップショット＋**`forcePerformanceStep`**） | 10.8.5 / Q807–811 |
| **被ダメ単発閾値 / 選択型被弾** | `hBP09-008`, `hBP09-011`, `hBP09-014`, `hBP09-088`, `hBP10-010`, `hBP10-044`, `hBP10-069` | ギフト | **`onArtsDamageReceived`**（選択可・ジェネレータ・単発ダメージ量渡し Q714–717）、**単発閾値ガード**（`200以上受けない` / `30〜50受けない`） | Q714–717 |
| **条件付きダメージ免疫 / 軽減不可** | `hBP10-039`（Buzzからアーツ無効）, `hBP10-026`（エール山0で軽減不可） | ギフト | **`damageImmune`**（`-100000` ハック廃止）、**`noReduce`** の汎用化（特殊ダメ含む） | 5.22.3–4 |
| **ダウン時ライフ減数** | `hBP10-033`（アキ） | ギフト | **`downLifeDelta`**（ダウン処理時ライフダメージ-1、下限0） | 11.3.1.2 |
| **領域移動誘発** | `hBP10-052`（らでん2nd） | ギフト | **`triggers.onArchivedFromHoloPower`**（ホロパワーからアーカイブに置かれた時） | 10.8.4.1 |
| | `hBP09-079`（ラミィ1st）, `hBP10-079`（ラミィ1st） | ギフト | **`triggers.onSupportArchived`**（自ターンのサポートアーカイブ時） | 10.8.4.1 |
| **回復量修正** | `hBP09-031`（ノエル2nd） | ギフト | **`healAmountDelta`**（〈牛丼〉等の発生源指定回復量+100） | 5.23 |
| **アーツ必要エール全無色化・自己/相手増減** | `hBP09-024`, `hBP09-020`, `hBP09-041`, `hBP09-049`, `hBP09-070`, `hBP09-075`, `hBP09-081`, `hBP09-083`, `hBP10-014`, `hBP10-057`, `hEB01-024`, `hSD21-001`, `hBP05-017` | ギフト / アーツ / 推し | **`artsCostDelta`**（ターン修正・自己ギフト・増加含む）＋ **`artsCostAllColorless`**（`hBP09-024`）を `_effectiveArtCost` へ統合 | 10.5.2 |
| **バトンタッチ関連** | `hBP09-015`, `hBP09-019`, `hBP09-021`, `hBP09-096`, `hBP10-019` | ギフト / ブルーム / イベント / アーツ | `batonCostDelta`（ターン修正＋常時自己/他）、**`player.usedBatonTouchThisTurn`** 参照 | 8.7 |
| **リセットステップ制御** | `hBP09-020`（はじめ2nd）, `hBP09-094`（大空警察）, `hBP10-010`, `hBP10-095` | ギフト / イベント / アーツ | **`skipResetRest`**（リセット時お休みしない）、`skipNextReset`（`hBP09-094` 既存再利用） | 7.2.2–3 / Q738–739, Q760 |
| **LIMITED 先攻1T許可** | `hEB01-032`（STAR STAR☆T） | イベント | **`support.allowFirstTurn(ctx)`**（8.6.2 先攻1T禁止の例外） | 8.6.2 / 1.3.1 |
| **SP推しスキルコスト変更** | `hBP10-017`（兎田ぺこら2nd） | コラボ | **`spOshiCostOverride`**（`幸運兎` `-3 → -1` ターン修正） | 10.10.1.4 / 12.1.3 |
| **デッキ直接Bloom / 履歴フラグ** | `hEB01-001`（ときのそら推し）, `hBP09-072`（オリー1st） | 推し / ブルーム / アーツ | **`bloomFromDeckFlow`**（5.14.1準拠 Q762）、**`player.bloomedFromArchiveThisTurn`** | 5.14.1 / Q762 |
| **下から引く / ホロパワー閲覧** | `hBP09-063`（クロニー）, `hBP09-102`（ばんちょーダンス）, `hBP10-018`（IRyS）, `hBP10-047`（らでん）, `hBP04-053`（シオリ） | ブルーム / イベント / コラボ / アーツ | **`drawFromBottom(n)`**（5.7.4 / Q730）、**`lookHoloPowerAndPick`** / `shuffleHoloPower`（Q789）、`revealTopHoloPower` | 5.7.4 / Q730, Q789 |
| **ライフ免疫期限** | `hBP10-037`（アキ Buzz） | ギフト | 継続効果期限 **`duration: 'oppPerformance'`**（相手のパフォーマンスステップ終了で消滅） | 7.6.5 / 10.10 |
| **ミニゲームRNG** | `hSD20-013`（ぐるぐるTIME！） | イベント | **`ctx.playJanken()`**（シード付き決定RNGで決着まで反復＋最大試行ガード14.1） | 14.1 |
| **アーカイブ済みカードと誘発** | `hBP10-004`（らでん推しスキル） | 推しスキル | `archiveHoloPowerTop(n)` の**戻り値配列**から1枚手札回収（`hBP10-052` 領域移動誘発と整合） | 4.15 / Q777 |
| **既存残課題（参考）** | `hBP01-005` SP（前衛移動禁止）, `hBP01-007`（推し発特殊ダメ攻撃誘発）, `hBP08-029`（傍観被弾強制）, `hBP01-095`（Debut戻し Q775） | 各種 | `cannotMoveFrontline` 全移動適用、`onDamageReceivedForced` 傍観、`returnToDebut` 共通化 | `RULES_GAP_AUDIT` §3.10 |

> [!WARNING]
> **マルチBloomレベル（`hBP09-022`）の既存999枚への波及**
> 現行 `battle_simulator_v2/cards/*.js` では **112ファイル・164箇所** が `.bloomLevel === '...'` を生比較しており、うち **43ファイル** が `'2nd'` を生比較している（`hBP02-036`, `hBP05-001`, `hBP07-005`, `hBP07-014`, `hBP08-028`, `hSD13-001` 等）。Phase 4 で `ctx.isBloomLevel(h, '2nd')` / `HolomemMatch.level` へ一括移行しないと、`hBP09-022` の対象にした相手ホロメンに対して既存カードの「2ndホロメン」判定が誤動作する。

### 1.5 その他データ分類（バリアント差異・除外カード）
- **バリアントテキスト差異**: `card_data.json` 内で同一カード番号にテキスト/表記差があるのは **12種**（`hSD14-010`, `hBP01-104`, `hBP01-088`, `hBP05-074`, `hBP04-091`, `hBP03-023`, `hPR-002`, `hSD03-013`, `hSD02-012`, `hBP02-085`, `hBP01-115`, `hBP02-080`）。`CardLibrary` は先頭レコードを代表として使うため、エラッタ反映後テキストが代表レコードになるよう定期更新時に検証する。
- **説明用カード（2件）**: `selehGS26_teaching`, `sele09_teaching`（`number: "null"`）。Phase 2-A で `cards.js` / `deck-rules.js` 除外済み。
- **新弾バニラ（3種）**: `hBP09-053`（常闇トワ）, `hBP10-059`（一条莉々華）, `hSD20-004`（百灯キョーコ）。実装不要。

---

## 第2章：共通条件マッチャーと高レベル汎用アクションAPI設計

### 2.1 既存 `cards/*.js` 全999枚の定量ボイラープレート分析

全999ファイル（総行数 **46,377行** / 非空 **44,453行** / コメント除くコード **29,592行**）のファイルサイズ分布：

| 行数帯 | ファイル数 | 割合 |
|--------|-----------:|-----:|
| 1–30行 | 222 | 22.2% |
| 31–60行 | 530 | 53.1% |
| 61–100行 | 240 | 24.0% |
| 101–150行 | 7 | 0.7% |
| 151行以上 | 0 | 0.0% |

最大ファイルTOP5: `hBP05-082` (123行), `hBP08-003` (119行), `hBP08-099` (117行), `hBP05-002` (116行), `hBP05-007` (107行)。

#### ボイラープレート出現頻度・実測行数

| パターン | 出現ファイル数 | `*run` 実測数 | 平均コード行数/箇所 | 累計コード行数 | 主な手書き反復内容 |
|----------|---------------:|--------------:|--------------------:|---------------:|--------------------|
| デッキサーチ → 手札 | 124（`deckCards`全体197） | 160 | **18.6行** | **2,975行** | `deckCards` → `chooseCard` → `removeFromDeck` → `addToHand` → `shuffleDeck` |
| トップN枚閲覧＆戻し/廃棄 | 78 | 79 | **19.8行** | **1,563行** | `lookTopDeck` → `pool` → `chooseCard` → `splice` → `orderCardsFlow` → `deckToBottom` |
| アーカイブ回収 → 手札 | 47（`archive.filter`全体165） | 47 | **19.8行** | **932行** | `archive.filter` → `chooseCard` → `removeFromArchive` → `hand.push` |
| エールデッキサーチ → 送付 | — | 16 | **26.9行** | **431行** | `cheerDeck.filter` → `chooseCard` → `chooseHolomem` → `removeFromCheerDeck` → `flashReveal` → `attachCheer` → `shuffleCheerDeck` |
| `chooseHolomem` 選択 | 442 | 503 calls | — | — | `filter` 内で `pos.zone ===`（205ファイル/367箇所）や生比較を手書き |
| `addTurnModifier` 付与 | 219 | 229 calls | — | — | 解決時スナップショット・`description`・`match` の定型記述 |
| `dealSpecialDamage` | 146 | 170 calls | — | — | 対象選択＋`if (target) yield* ...` |
| `confirm` 任意ゲート | 169 | 178 calls | — | — | コスト有無チェック＋確認＋分岐 |
| `moveCheer` / `archiveCheer` | 44 / 41 | 88 calls | — | — | `{cheer, from}` ペア配列構築・ループ・同一対象ガード |
| `removeFromHand` / 戻し | 67 | 69 calls | — | — | 手札選択・配列除去・`archive.push` / `deck.push` |
| `rollDice` / `rollDiceMany` | 63+ | 66+ calls | — | — | 任意確認＋出目分岐 |
| `oncePerTurn` | 37 | 69 calls | — | — | キー文字列生成・`canUse`/`markOncePerTurn` 二重書き |
| `ai: { ... }` 定義 | **36** | 36 | — | — | `supportValue` 35件、`bloomValue` 1件（**96.4% のカードが AI ヒント未定義**） |

#### 既存999枚に残存する生比較・潜在バグ実測

| 危険パターン | ファイル数 | 箇所数 | リスク |
|--------------|-----------:|-------:|--------|
| `card.name === '...'`（art/supportPlayed/oshi除く） | **193** | ~235+ | 別名エクストラ（`SorAZ`/`FUWAMOCO`/`ラムダック`/`miComet`）取りこぼし（2.11.2.3） |
| `card.bloomLevel === '...'` | **112** | 164（Debut:63, 1st:43, 2nd:51, Spot:7） | **うち `'2nd'` 43ファイルが `hBP09-022` で直接誤動作** |
| `card.color === '...'`（エール除くカード色） | **31** | — | 多色（`白緑`/`青赤`）・全色扱い取りこぼし（2.4.3 / 2.4.2.3） |
| `holoPower` / `life` の `shift()`/`splice(0)` | **0** | 0 | ✅ Phase 2-A で `core/zones.js` LIFO 統一済み |
| `damageDelta` の `-100000` 免疫ハック | **11** | — | Phase 3 で `damageImmune: true` へ正式移行 |
| `optional: true` 漏れ（例: `hBP08-092`） | 複数 | — | 非公開サーチで「見つからなかったことにする」（4.1.2.3）違反 |
| `player.deck.shift/splice` 直接操作 | **35** | 37 | Knowledge Tracker 記録漏れの原因 |
| `player.archive.push` 直接操作 | **117** | 131 | `onSupportArchived` / `deckArchivedThisTurn` 発火漏れの原因 |

---

### 2.2 宣言的条件マッチャー仕様（`core/effects/matchers.js`）

カード条件・ホロメン条件・エール条件を**オブジェクト（宣言的DSL）または関数**で受け取り、全ルール判定を1箇所に集約する。

#### A. `CardMatch`（カード属性条件）

```ts
type CardColor = '白' | '緑' | '赤' | '青' | '紫' | '黄';
type BloomLevel = 'Debut' | '1st' | '2nd' | 'Spot';
type CardKindStr = 'holomen' | 'support' | 'cheer' | 'oshi';
type SupportType = 'ツール' | 'マスコット' | 'ファン' | 'アイテム' | 'イベント' | 'スタッフ';

interface CardMatchSpec {
  // 基本種別・補助タイプ
  kind?: CardKindStr | CardKindStr[];          // 例: 'holomen', ['holomen', 'support']
  supportType?: SupportType | SupportType[];   // 指定時は自動的に kind='support' も強制
  limited?: boolean;                           // LIMITED のみ / 非LIMITED のみ
  buzz?: boolean;                              // Buzz のみ / Buzz以外(false)

  // 色（_hasColor / 多色 / 全色6色 / 無色除外 2.4 を自動解決）
  color?: CardColor | CardColor[];             // いずれかの色を持つ（OR）。多色 '白緑' は白にも緑にも一致
  allColors?: CardColor[];                     // 指定色をすべて持つ（AND）
  sameColorAs?: 'oshi' | Card | Holomem | Holomem[]; // 2.4.4 共通色1つ以上（無色は常に false）
  diffColorFrom?: 'oshi' | Card | Holomem;     // Q643/Q666 相手の色以外を1色以上持つ

  // 名前（_nameIs / nameAliases 別名 2.11.2.3 を自動解決）
  name?: string | string[];                    // 完全一致（別名含む）
  nameIncludes?: string | string[];            // 部分一致（例: 'パソコン' — hBP10-028..030）
  sameNameAs?: 'oshi' | Card | Holomem;        // 自分の推しと同名 等（hBP09-090, hBP10-042）
  excludeName?: string | string[];             // 「〈X〉以外」

  // タグ・Bloomレベル・キーワード・エクストラ
  tag?: string | string[];                     // '#' 有無を自動正規化（OR）
  allTags?: string[];                          // AND
  level?: BloomLevel | BloomLevel[];           // hBP09-022 マルチBloomレベル対応（holomem評価時）
  minLevel?: '1st' | '2nd';                    // 「1st以上」等（Spot は含まない）
  hasExtra?: boolean;                          // エクストラ能力を持つ（hBP10-085, hEB01-005）
  hasGift?: boolean;                           // ギフトを持つ（hBP10-070/071, hSD21-*）
  hasCollabEffect?: boolean;                   // コラボエフェクトを持つ（hBP09-090）
  hasBloomEffect?: boolean;                    // ブルームエフェクトを持つ（hEB01-012）

  // バトンタッチコスト（実効値参照）
  batonColorlessCount?: { gte?: number; lte?: number; eq?: number }; // hBP09-016, hBP10-056..058

  // 論理合成・カスタム述語
  allOf?: CardMatch[];
  anyOf?: CardMatch[];
  not?: CardMatch;
  where?: (card: Card, ctx: EffectContext) => boolean;
}
type CardMatch = CardMatchSpec | ((card: Card, ctx: EffectContext) => boolean);
```

- **解決関数**: `matchCard(ctx, card, spec, opts?) -> boolean`
- **保証**:
  - `card.color` 生比較ゼロ。必ず `ctx.engine._hasColorCard(card, color)`（多色・無色除外）およびステージ個体なら `ctx.engine._hasColor(holomem, color)`（全色6色扱い `2.4.2.3` 込み）を使用。
  - `card.name` 生比較ゼロ。必ず `ctx.engine._nameIs(card, name)`（`nameAliases` 別名込み）を使用。
  - `level` 判定は必ず `ctx.engine._hasBloomLevel(cardOrHolomem, lv)`（`hBP09-022` マルチレベル込み）を使用。
  - エール色判定は必ず `ctx.cheerEffectiveColors(holomem, cheer)`（推しステージ＋装着ツールの `cheerColorAlias` 込み）を使用。

#### B. `HolomemMatch`（ステージホロメン個体条件）

```ts
type StageZone = 'center' | 'collab' | 'back';

interface HolomemMatchSpec extends CardMatchSpec {
  // ポジション（13.5 領域限定も共通利用）
  zone?: StageZone | StageZone[];              // 例: ['center', 'collab']

  // 個体同一性
  self?: boolean;                              // ctx.sourceHolomem のみ
  excludeSelf?: boolean;                       // 「自分の他のホロメン」
  only?: Holomem | Holomem[];                  // 解決時スナップショット固定用（2026-03-13裁定）

  // 状態・ダメージ・HP
  rested?: boolean;                            // true=お休み / false=アクティブ
  damaged?: boolean;                           // damage > 0
  damageTaken?: { gte?: number; lte?: number; eq?: number }; // hBP10-058 HP100以上減っている
  remainHp?: { gte?: number; lte?: number };   // hBP09-031 残りHP200以上
  maxBy?: 'remainHp' | 'cheers' | 'damage';    // hBP09-104「残りHPが最も高い全員」

  // 装着カード・エール
  hasAttachment?: CardMatch;                   // 例: { supportType: 'ツール', tag: "カエラ'sアームズ" }
  attachmentCount?: { match?: CardMatch; gte?: number; lte?: number };
  hasCheer?: { color?: CardColor | CardColor[]; gte?: number; lte?: number };
  allCheerColors?: CardColor[];                // 例: ['緑', '青', '黄']（実効色＋エイリアス）
  cheerCount?: { gte?: number; lte?: number }; // cheerCountMultiplier 適用後！

  // ターン履歴フラグ
  placedThisTurn?: boolean;
  bloomedThisTurn?: boolean;
  artsUsedThisTurn?: boolean;
  minStackedLower?: number;                    // stack.length - 1 >= n（4.4.8）
  canBloomWith?: Card;                         // _canBloom(h, card) 判定（5.14.1）
}
type HolomemMatch = HolomemMatchSpec | ((entry: StageEntry, ctx: EffectContext) => boolean);
```

- **解決関数**: `matchHolomem(ctx, entry, spec) -> boolean` / `ctx.findHolomems(side, spec) -> StageEntry[]`
- **`maxBy` 仕様**: まず他条件で絞り、残った集合の中で評価値が最大の個体**全員**を返す（`hBP09-104` の同率全員適用を1行で保証）。

#### C. `AreaGuard`（13.5 領域限定共通ヘルパー）

```js
// カード定義で宣言的に記述可能にする（13.5）
bloomEffect: {
  name: 'はじめのジャケット',
  zone: ['center'],             // [センターポジション限定] を自動検査
  *run(ctx) { ctx.draw(2); },
}
// 任意チェック用: ctx.inSourceZone('center', 'collab') -> boolean
```

エンジンおよび `EffectContext` の全実行入口（`bloomEffect`, `collabEffect`, `arts`, `activatedAbilities`, `attached`, `triggers`, `aura*`）が `def.zone` を共通チェックする。

---

### 2.3 高レベル汎用アクションAPI群（`ctx.*`）完全リファレンス

新設する `battle_simulator_v2/core/effects/actions.js` に実装し、`EffectContext` から透過的に呼び出せるようにする。

#### 全アクションが内部で自動保証する 7 大不変条件

| # | 不変条件 | 根拠 |
|---|----------|------|
| 1 | **非公開領域サーチの「見つからなかったことにする」**（`optional: true`＋`displayCards` でデッキ全体確認枠を既定ON） | 4.1.2.3 |
| 2 | **前段不発・候補0件・非選択でも強制シャッフル**（`shuffle: true` 既定ON、`finally` 相当で必ず1回実行・二重防止） | 5.6.1.1 / Q751 |
| 3 | **ステージ上限6ガード**（`toStage` 系は空き枠分までのみ移動し、上限超過時は静かに終了） | 4.6.2.1 / 4.4.6.1 |
| 4 | **領域保存則＆`_unreveal`**（カードがいかなる瞬間も複数領域に重複／宙に浮かない。解決領域の未処理残は自動戻し/アーカイブ） | 4.1.4 / 4.16 / 5.17.3.4.2 |
| 5 | **公開ログ＆UIフラッシュ自動実行**（`reveal: true` 時は `flashReveal`＋標準フォーマットログ出力） | 5.11 |
| 6 | **Knowledge Tracker 自動イベント通知**（公開サーチ・トップ閲覧・ボトム/トップ戻し順・シャッフル等を第4章トラッカーへ自動記録） | 第4章 |
| 7 | **同一対象付け替え無処理 & 装着ルール検査**（`moveCheer` 同一対象は何もしない 5.17.4.1。装着は `_canAttachSupport` 経由） | 5.17.3–4 |

> [!TIP]
> すべての選択伴い関数はジェネレータ（`yield* ctx.xxx(...)`）として統一する。同期で終わる `draw` / `shuffleDeck` 等のみ通常メソッドのまま維持する（既存互換性100%）。

#### グループ1：デッキサーチ・閲覧・ドロー系

| シグネチャ（主要オプション） | 戻り値 | 挙動・自動保証 |
|------------------------------|--------|----------------|
| `*searchDeckToHand(opts)`<br>`{ match, count=1, min, max, upTo=false, distinctBy, reveal=true, shuffle=true, title, skipLabel='見つからなかったことにする' }` | `Card[]` | `deckCards` + `distinctBy: 'name'`（`hBP10-003` 異なるカード名）+ 4.1.2.3 + `addToHand` + Q751 強制シャッフル + Knowledge記録（相手にも公開札通知） |
| `*searchDeckToHandEach(opts)`<br>`{ specs: [{ match, count=1, title? }], shuffle=true, reveal=true }` | `Card[]` | 「`[AとB]` 1枚ずつを公開し手札へ」（`hBP08-092`, `hBP09-026`, `hBP09-048`, `hBP10-008`, `hBP10-034`, `hBP10-060`, `hEB01-019`, `hSD20-003`）。各枠ごとに 4.1.2.3＋最後に1回シャッフル |
| `*searchDeckToStage(opts)`<br>`{ match, count=1, min, max, upTo=false, maxStageCount=6, reveal=true, shuffle=true, triggerEnter=false }` | `Holomem[]` | 空き枠チェック自動、`putToBack`（`triggerEnter: true` で Q575 `onEnter` 発火）、強制シャッフル |
| `*searchDeckToAttach(opts)`<br>`{ match, target, count=1, reveal=true, shuffle=true, triggerAttach=true }` | `{ card, holomem }[]` | 付け先条件・上限 `_canAttachSupport` 自動チェック。付けられなければ不発＋シャッフル |
| `*searchDeckToArchive(opts)`<br>`{ match, count=1, min, max, reveal=true, shuffle=true }` | `Card[]` | `hBP10-070`（ギフトを持つホロメン1〜3枚をアーカイブ）。`recordDeckArchive`・`onSupportArchived` 自動通知 |
| `*lookTopDeckAndPick(opts)`<br>`{ count, useRevealBonus=true, pick=1, min, max, upTo=true, match, dest='hand', rest='bottom'|'top'|'archive'|'shuffle', orderRest=true, revealPicked=true, title }` | `{ looked, picked, rest }` | **`oshiStageSkill.revealCountBonus`（`hEB01-003`）自動加算！** 閲覧中は `revealed` 保管→選択→残りを `orderCardsFlow`（`rest:'bottom'|'top'`）またはアーカイブ/シャッフル。Knowledge記録（自分=全順序、相手=公開ピック札のみ） |
| `*revealTopDeckAndProcess(opts)`<br>`{ count, useRevealBonus=true, match, dest='hand'|'archive'|'holoPower', rest='archive'|'shuffle'|'bottom' }` | `{ revealed, matched, rest }` | `hEB01-003`, `hEB01-020`, `hEB01-024`, `hBP09-033`, `hBP09-035` 用。両者に公開した事実を Knowledge 記録 |
| `draw(n, { side='self' })` | `Card[]` | 同期。`side='both'|'opp'` 対応（`hBP09-006`, `hBP09-065`, `hBP09-092`）。デッキ0枚でも敗北しない（Q195） |
| `drawFromBottom(n=1)` | `Card[]` | **5.7.4 / Q730**（`hBP09-063`）。`deck.pop()` で一番下から引く。Knowledge のボトム既知スタックと連動 |
| `drawUntil(targetHandSize)` | `Card[]` | `hEB01-023`, `hBP10-017`, `hBP10-045`。`hand.length < target` の間ドロー |
| `*drawUpTo(max)` / `*lookTopDeckUpTo(max, opts)` | `Card[]` | **5.7.3 / 5.9.2** 逐次1枚ずつ停止判定ループ |

#### グループ2：ホロパワー・ライフ・エールデッキ系（すべて LIFO `zones.js` 経由）

| シグネチャ（主要オプション） | 戻り値 | 挙動・自動保証 |
|------------------------------|--------|----------------|
| `millToHoloPower(n=1, { side='self' })` | `Card[]` | デッキ上から `pushHoloPower`（1枚ずつ積む、`hBP10-004` の10枚も `4.1.3.2` 準拠）。Knowledge に未知カード1枚移動を記録 |
| `*archiveHoloPowerTop(n=1, { side='self' })` | `Card[]` | `popHoloPower`（LIFO）→アーカイブ。**`triggers.onArchivedFromHoloPower`（`hBP10-052`）を自動発火**し、アーカイブした配列を返す（`hBP10-004` でそのまま選択可能） |
| `*lookHoloPowerAndPick(opts)`<br>`{ match, min=0, max=1, count, reveal=true, shuffle=true, dest='hand' }` | `Card[]` | **Q789**（`hBP09-102`, `hBP10-018`, `hBP10-047`）。全確認→選択→残りを `shuffleHoloPower`。Knowledge のホロパワー既知集合を自動更新/シャッフル消去 |
| `*revealTopHoloPower(n=1, { rest='bottom'|'archive'|'stay' })` | `Card[]` | `hBP04-053`。`peekTopHoloPower`→公開→下戻し（`pushHoloPowerBottom`） |
| `returnLifeTopToCheerDeckBottom(n=1, { side='self' })` | `Card[]` | `hBP10-005`。LIFO `popLife` → `cheerDeck.push` |
| `sendCheerFromCheerDeckTop(targetHolomem, { count=1, side='self' })` | `Card[]` | 5.21.2。`cheerDeck.shift` → 公開（`flashReveal`）→ `attachCheer`（同期トリガー発火） |
| `*searchCheerDeckAndSend(opts)`<br>`{ match, target, count=1, min, max, upTo=false, distribute=false, reveal=true, shuffle=true, side='self' }` | `{ cheer, holomem }[]` | `cheerEffectiveColors` 準拠、`optional: true`（4.1.2.3）、**`shuffleCheerDeck()` 必須（Q751）** |
| `*lookTopCheerDeckAndSend(opts)`<br>`{ count, pick=1, target, rest='bottom'|'archive'|'shuffle', side='self' }` | `{ looked, sent, rest }` | `hBP10-021`（エールデッキ上2枚→1送＋残アーカイブ）対応 |
| `archiveCheerDeckTop(n=1, { side='self' })` | `Card[]` | `hBP09-046`, `hBP10-082` |
| `*returnCheerToCheerDeckBottom(opts)`<br>`{ from='stage'|'archive', target?, count=1, min, max, all=false, side='self', chooser='self'|'opp' }` | `Card[]` | `hBP09-014`（相手センター全エール下戻し）、`hBP09-097`（自ステージ1枚下戻し） |

#### グループ3：アーカイブ回収・操作系

| シグネチャ（主要オプション） | 戻り値 | 挙動・自動保証 |
|------------------------------|--------|----------------|
| `*recoverArchiveToHand(opts)`<br>`{ match, count=1, min, max, upTo=false, optional=false, side='self', title }` | `Card[]` | `removeFromArchive` + `addToHand({ reveal: false })`（公開領域からの移動のため両者既知） |
| `*recoverArchiveToHandEach(opts)`<br>`{ specs: [{ match, count=1 }], optional=false }` | `Card[]` | `hBP09-103`（`〈白銀ノエル〉` と `〈牛丼〉` 1枚ずつ） |
| `*recoverArchiveToStage(opts)`<br>`{ match, count=1, optional=false, triggerEnter=false }` | `Holomem[]` | `hBP09-045`（アーカイブの Debut はあとをステージへ） |
| `*recoverArchiveToAttach(opts)`<br>`{ match, target, count=1, min, max, distribute=false, optional=true }` | `{ card, holomem }[]` | `hBP10-018`（2枚割り振り装着）、`hBP10-030`（ルーナイト1〜2枚割り振り） |
| `*sendCheerFromArchive(opts)`<br>`{ match={ kind: 'cheer' }, target, count=1, min, max, all=false, distribute=false, eachTarget=false, side='self', optional=false }` | `{ cheer, holomem }[]` | `hBP09-003`（牛丼3+で1〜2枚割り振り）, `hBP09-088`（1〜2人に1枚ずつ）, `hBP10-002`（全`[緑青黄]`送付）, `hBP10-077`（相手アーカイブ→相手ホロメン） |
| `*returnCardsToDeck(opts)`<br>`{ from='hand'|'archive'|'stage', match, count=1, min, max, all=false, dest='bottom'|'top'|'shuffle', order=true, reveal=false, side='self', chooser='self'|'opp' }` | `Card[]` | `hBP09-010`, `hBP09-032`, `hBP09-034`, `hBP09-035`, `hBP09-085`, `hBP09-098`, `hBP10-071`（20枚戻し）、`hBP10-086`（相手アーカイブ→相手デッキ下）、`hEB01-009`、`hEB01-023` 等を1関数に統合。`dest:'bottom'|'top'` は `orderCardsFlow` 自動実行＆Knowledge記録 |

#### グループ4：ステージ移動・エール付け替え・コスト支払い系

| シグネチャ（主要オプション） | 戻り値 | 挙動・自動保証 |
|------------------------------|--------|----------------|
| `*moveCheers(opts)`<br>`{ from?, to, match={ kind:'cheer' }, count=1, min, max, distribute=false, optional=true, excludeSameHost=true }` | `{ cheer, from, to }[]` | 5.17.4.1（同一対象無処理）。`hBP09-051/055/061/093`, `hBP10-008/025/083`, `hSD20-010`, `hSD21-006` すべて1行化 |
| `*payCost(spec)`<br>`{ type: 'hand'|'stageCheer'|'selfCheer'|'holoPower'|'stackedLower'|'attachment'|'restHolomem'|'cheerDeckTop'|'archiveToDeckBottom', match?, from?, count=1, min, max, optional=false, ability=true }` | `{ paid: boolean, items: any[], count: number }` | **10.4.2.2 事前支払い可否チェック＋置換フック（`handArchiveCostReplace` / `cheerArchiveReplace`）自動提示＋`onHostHandArchived` / `onSupportArchived` / `onArchivedFromHoloPower` 自動発火**。`all`（`hEB01-017`, `hBP10-026`）にも対応 |
| `*archiveOppAttachment(opts)`<br>`{ match, chooser='self'|'opp', optional=false }` | `Card \| null` | `hBP09-010`（相手ツール1枚）、`hBP10-086`（相手が自ツール1枚アーカイブ） |
| `*bounceToHand(holomem, { includeStack=true, includeAttachments=false, attachmentMatch? })` | `Card[]` | `hBP09-037`（スタック全部手札戻し）、`hEB01-006` / `hEB01-018`（装着サポート戻し） |
| `*swapStage(side, fromSpec, toSpec, { allowMoveIfEmpty=false })` | `boolean` | **5.10.2**（片方不可なら不実行）＆ **`cannotMoveFrontline`（5.29）共通検査**＆`hBP09-050`（コラボ空なら移動のみ）対応 |
| `moveToBack(holomem, { rested=false, skipNextReset=false })` | `boolean` | **`cannotMoveFrontline`（5.29）共通検査**。`hBP09-094` / `hBP10-010` / `hBP10-081` 統合 |
| `*returnToDebut(holomem)` | `boolean` | **5.15**＋`Q775` 対応共通化（`hBP01-095`） |

#### グループ5：バフ・継続効果・特殊ダメージ・回復・ダイス・Bloom・制御系

| シグネチャ（主要オプション） | 戻り値 | 挙動・自動保証 |
|------------------------------|--------|----------------|
| `*buffHolomems(opts)`<br>`{ target, select='all'|'choose'|'self', count=1, kind='artsPlus'|'hpPlus'|'damageReceivedDelta'|'damageImmune'|'artsCostDelta'|'batonCostDelta'|'bloomLevelAlias'|'noReduce'|'skipResetRest', amount, duration='turn'|'oppTurn'|'oppPerformance', matchKind?, description? }` | `Holomem[]` | **2026-03-13 裁定変更を強制保証**: `select:'all'` でも解決時の対象配列 `targets` をスナップショット捕捉し `only: targets` として `addTurnModifier` へ渡す（動的追従させない） |
| `*dealSpecialDamageTo(opts)`<br>`{ target, amount, count=1, select='choose'|'all'|'unique', noLifeOnDown=false }` | `{ target, dealt }[]` | 5.22。発生源・特殊ダメ補正・置換調停・`onSpecialDamageDealt`・`noLifeOnDown` 確定を内部統一 |
| `*healTargets(opts)`<br>`{ target, amount, count=1, select='choose'|'all'|'self', times=1 }` | `number` | 5.23。`healAmountDelta`（`hBP09-031`）反映、`damage > 0` フィルタ自動 |
| `*rollDiceCheck(opts)`<br>`{ count=1, optional=false, branches: [{ test, run }], perSum? }` | `number[]` | 5.24.4 公式順（振る→振り直し→目固定→目変更→倍化）保証＋ループ上限ガード |
| `*playJanken(opts)` | `'win'|'lose'` | `hSD20-013`。決定RNG使用、あいこは決着まで反復 |
| `*bloomFromZone(opts)`<br>`{ from='hand'|'deck'|'archive', target?, match?, ignorePlacedThisTurn=false, ignoreBloomedThisTurn=false, ignoreLevel=false, optional=true, shuffle=true, bloomSourceSkill? }` | `boolean` | **5.14.1 / 5.28.1 一元 `_canBloom` 強制経由**。`reBloom` / `bloomFromArchiveFlow` / `bloomFromDeckFlow`（`hEB01-001`）を統合。`bloomedFromArchiveThisTurn` 自動記録 |
| `*chooseMode(modes)`<br>`[{ label, canUse?, *run }]` | `number \| null` | **10.7.2.2.1**（`■` 選択、`hBP10-086` アユンダモード）。実行不能モード自動除外 |
| `*withOncePerTurn(key, fn)` | `any` | 実行時マーク＋10.4.2.2 ロールバック整合 |

---

### 2.4 Before / After コード例（既存4種＋新弾3種）

#### 例1：既存 `hBP02-045`（紫咲シオン 1st）— **35行 → 11行（-69%）＆ 多色バグ解消**
```js
// Before (現行 cards/hBP02-045.js — 35行。生比較 c.color === '青' || '紫' で多色非対応)
export default {
  number: 'hBP02-045',
  bloomEffect: {
    name: '久しぶりの全体ライブーっ！！',
    *run(ctx) {
      const looked = ctx.lookTopDeck(3);
      const pool = [...looked];
      const candidates = pool.filter((c) =>
        c.kind === 'holomen' && (c.color === '青' || c.color === '紫'));
      if (candidates.length > 0) {
        const picked = yield ctx.chooseCard({
          cards: candidates, title: '手札に加える青/紫ホロメンを選択',
          optional: true, skipLabel: '加えない', displayCards: pool,
        });
        if (picked) { pool.splice(pool.indexOf(picked), 1); ctx.addToHand(picked); }
      }
      const ordered = yield* ctx.orderCardsFlow(pool, 'デッキの下に戻す順番');
      ctx.deckToBottom(ordered);
      if (ordered.length > 0) ctx.log(`残り${ordered.length}枚をデッキの下に戻した`);
    },
  },
};

// After (高レベルAPI版 — 11行。多色自動解決・Knowledge記録・revealCountBonus対応)
export default {
  number: 'hBP02-045',
  bloomEffect: {
    name: '久しぶりの全体ライブーっ！！',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, pick: 1, upTo: true,
        match: { kind: 'holomen', color: ['青', '紫'] },
        dest: 'hand', rest: 'bottom', orderRest: true,
      });
    },
  },
};
```

#### 例2：既存 `hBP08-092`（思い出のドーナツショップ）— **54行 → 15行（-72%）＆ 4.1.2.3 バグ解消**
```js
// Before (現行 cards/hBP08-092.js — 54行。optional:true 漏れで「見つからなかった」不可)
//   for (const name of NAMES) {
//     const cand = ctx.deckCards((c) => c.kind === 'holomen' && ctx.nameIs(c, name));
//     if (cand.length === 0) { ctx.log(...); continue; }
//     const picked = yield ctx.chooseCard({ cards: cand, title: ... }); // ← optional漏れ!
//     ...
//   } ctx.shuffleDeck(); ... (計30行超)

// After (高レベルAPI版 — 15行。4.1.2.3・Q751・別名・Knowledge自動保証)
export default {
  number: 'hBP08-092',
  support: {
    *run(ctx) {
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', name: 'フワワ・アビスガード' } },
          { match: { kind: 'holomen', name: 'モココ・アビスガード' } },
        ],
      });
      if (ctx.player.life.length < ctx.opponent.life.length) {
        yield* ctx.dealSpecialDamageTo({ target: 'opp', amount: 20 });
      }
    },
  },
};
```

#### 例3：既存 `hBP07-100`（フロンティアスピリット）— **85行 → 25行（-71%）＆ 別名バグ解消**
```js
// Before (現行 cards/hBP07-100.js — 85行。c.name === 'AZKi' 生比較で SorAZ 非対応)
// After (高レベルAPI版 — 25行)
export default {
  number: 'hBP07-100',
  support: {
    oncePerTurn: true,
    canUse(ctx) {
      const canRecover = ctx.hasCards('archive', { kind: 'holomen', name: 'AZKi' });
      const canCheer = ctx.countCards('archive', { name: 'フロンティアスピリット' }) > 0
        && ctx.hasCards('archive', { kind: 'cheer' })
        && ctx.findHolomems('self', { name: 'AZKi' }).length > 0;
      return canRecover || canCheer;
    },
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({ match: { kind: 'holomen', name: 'AZKi' }, count: 1 });
      const fsCount = ctx.countCards('archive', { name: 'フロンティアスピリット' });
      if (fsCount === 0) return;
      yield* ctx.sendCheerFromArchive({
        target: { name: 'AZKi' }, count: fsCount, singleTarget: true,
      });
    },
  },
};
```

#### 例4：既存 `hBP01-090`（ムーナ・ホシノヴァ 1st）— **41行 → 11行（-73%）**
```js
// After (高レベルAPI版 — 11行。4.1.2.3・Q751・公開フラッシュ自動保証)
export default {
  number: 'hBP01-090',
  bloomEffect: {
    name: 'ラピスラズリ',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: ['緑', '青'] },
        target: 'self', count: 1,
      });
    },
  },
};
```

#### 例5：新弾 `hBP09-090`（コラボパソコン）— **13行**
```js
export default {
  number: 'hBP09-090',
  support: {
    canUse: (ctx) => ctx.player.holoPower.length >= 1,
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'holoPower', count: 1 });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', hasCollabEffect: true, sameNameAs: 'oshi' },
        count: 1,
      });
    },
  },
};
```

#### 例6：新弾 `hBP10-003`（アキ・ローゼンタール 推し/SP）— **20行**
```js
export default {
  number: 'hBP10-003',
  oshiSkill: {
    cost: 2,
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'ツール', tag: '恐竜' },
        count: 2, distinctBy: 'name',
      });
    },
  },
  spOshiSkill: {
    cost: 3,
    canUse: (eng, idx) => !!eng.state.players[idx].center
      && eng._hasBloomLevel(eng.state.players[idx].center, '2nd')
      && eng._nameIs(eng.state.players[idx].center.stack[0], 'アキ・ローゼンタール'),
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({
        target: { side: 'both', zone: ['center', 'collab'], not: { hasAttachment: { supportType: 'ツール', tag: '恐竜' } } },
        select: 'all', amount: 100, noLifeOnDown: true,
      });
    },
  },
};
```

#### 例7：新弾 `hBP09-044`（カエラ・コヴァルスキア 2nd）— **17行**
```js
export default {
  number: 'hBP09-044',
  hostAttachRule: {
    // 5.17.3.3 / Q722-723: ツールが既にあれば #カエラ'sアームズ ツールをもう1枚（計2枚）
    tool(holomem, card, engine) {
      const tools = holomem.attachments.filter((a) => a.supportType === 'ツール');
      if (tools.length === 0) return true;
      if (tools.length >= 2) return false;
      return (card.tags || []).includes("カエラ'sアームズ");
    },
    toolLimit: 2,
  },
  arts: {
    '鍛冶屋の本懐': {
      dmgBonus: (ctx) => ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'ツール', tag: "カエラ'sアームズ" }) ? 60 : 0,
    },
  },
};
```

---

### 2.5 全999枚リファクタリング時の推定コード削減効果と移行指針

#### 実測に基づく削減試算（現行 **46,377行 / コード29,592行**）

| 対象グループ | 対象件数 | 現行平均 → 移行後平均（コード行） | 推定削減コード行数 |
|--------------|---------:|----------------------------------:|-------------------:|
| デッキサーチ → 手札 | 160 `*run` | 18.6行 → 4.5行（-14.1行） | **約 -2,250行** |
| トップN枚閲覧＆戻し | 79 `*run` | 19.8行 → 5.0行（-14.8行） | **約 -1,170行** |
| アーカイブ回収 → 手札 | 47 `*run` | 19.8行 → 4.0行（-15.8行） | **約 -740行** |
| エールデッキサーチ → 送付 | 16 `*run` | 26.9行 → 4.5行（-22.4行） | **約 -360行** |
| エール付け替え/アーカイブエール/コスト/回復/特殊ダメ/バフ/ダイス/移動（他重複除く） | 約520 `*run` | 1箇所あたり -7〜-12行 | **約 -4,200〜-5,500行** |
| `text-compiler.js` 拡張で完全置換可能になる既存手書きカード（任意） | 約120〜180ファイル | 1ファイルあたり -22〜-30行（削除/登録除外） | **約 -3,000〜-4,500行** |
| **合計（手書き維持リファクタのみ）** | — | — | **約 -8,700〜-10,000行（コード行の 29〜34% 削減 / 総行数はコメント簡潔化込で約 35〜40% 減）** |
| **合計（コンパイラ置換併用時）** | — | — | **約 -12,000〜-14,500行（コード行の 40〜49% 削減）** |

#### 安全な移行指針（Phase 4）
1. **リファクタリング前にリプレイ・スナップショットを固定**: 代表デッキ30組＋ユニットテスト全件（158件+）の期待結果をゴールデン化する。
2. **バッチ移行順**:
   - Batch 1: **バグ直結群**（`bloomLevel === '2nd'` 43ファイル、`card.color ===` 31ファイル、`optional: true` 漏れサーチ）
   - Batch 2: **高削減率定型群**（デッキサーチ160箇所・トップ閲覧79箇所・アーカイブ回収47箇所・エールサーチ16箇所）
   - Batch 3: **別名対応＆残ファイル**（`card.name ===` 193ファイル、バフ/移動/コスト）
   - Batch 4: **新弾250種＋旧弾13種の実装**（コンパイラ自動実装後、未カバー枠を新APIで手書き）
3. **静的チェック（CI / `tests/` 追加）**: `cards/*.js` 内の `.color === '(白|緑|赤|青|紫|黄)'`（エール除外）、`.bloomLevel ===`、`.name ===`、`holoPower.shift`/`life.shift`、`-100000` を検出する軽量リントテストを常設する。

---

## 第3章：Phase 3 エンジン基盤・フック・`text-compiler.js` 拡張の統合設計

### 3.1 Phase 2-A 完了済み vs Phase 3 実装対象の境界

重複実装を防ぐため、2026-12-19 時点の実コード確認結果を明記する。

| 項目 | 状態 | 根拠 |
|------|------|------|
| `holoPower` / `life` LIFO 統一（4.1.3.2 / 4.10 / 4.15） | ✅ Phase 2-A 完了 | `core/zones.js` 新設、core・cards とも FIFO 残存 0 件 |
| `hBP01-030.js` 裁定変更（2026-03-13） | ✅ Phase 2-A 完了 | `targets` スナップショット固定済み |
| `hSD07-003.js` エラッタ＆強制シャッフル（Q751） | ✅ Phase 2-A 完了 | 確認済み |
| `6.2.1.12` `onGameStart` / `pendingGameStartTriggers` | ✅ Phase 2-A 完了 | `engine.js:126, 768-794, 914-919` |
| `5.14.1` / `5.28.1` `_canBloom` 一元化 & `canReBloom` | ✅ Phase 2-A 完了 | `engine.js:2862-2881`, `context.js:1139` |
| `9.2.1.5` ホロメン個体アーツ使用済み（`perfUsedBy` / `_artsUsed`） | ✅ Phase 2-A 完了 | `engine.js:125, 1182-1183, 1943-1949` |
| `11.4.1–11.4.3` 不正カード処理 & `hostAttachRule.tool` | ✅ Phase 2-A 完了 | `engine.js:2245-2300, 2956-2976` |
| `limitedCapBonus` 非重複化（Q732 / `Math.max`） | ✅ Phase 2-A 完了 | `engine.js:2943-2951` |
| `5.24.4` ダイス置換順序 `_finalizeDiceValue` | ✅ Phase 2-A 完了 | `context.js:335-351` |
| `core/deck-rules.js` 抽出 & `number === "null"` 除外 | ✅ Phase 2-A 完了 | `cards.js:16-22, 85, 171` |
| 残り P1 構造改修＋新弾要求フック＋`clone()`＋`KnowledgeTracker` | **⬜ Phase 3 対象** | §3.2〜§3.5、第4章 |

---

### 3.2 `engine.js`（3,105行）モジュール分割アーキテクチャ

```text
battle_simulator_v2/core/
  engine.js                 # 薄型ファサード（API: start/apply/actions/concede/clone 〜350行）
  zones.js                  # 領域プリミティブ（既存LIFO＋revealed共有解決領域＋LKI記録＋move/swap/cannotMoveFrontline）
  knowledge.js              # [NEW] 公開・既知情報トラッカー（KnowledgeTracker — 第4章）
  rules/
    setup.js                # 6.2 準備・マリガン・ペナルティ・initialLife記録・6.2.1.12
    turns.js                # 7.2〜7.7 全ステップ境界フック・7.6.5-6/7.7.6再ループ・extraCheerStep・extraTurnQueue(LIFO)・14.1ループ検出
    actions.js              # 8.2〜8.7 メインアクション・support.allowFirstTurn・5.14.1/5.28.1統一Bloom
    performance.js          # 9 / 12.3 パフォーマンス8段階パイプライン・再アーツ(5.25/別名/コスト付)・借用(5.27)・artsUsedCountThisTurn
    check-timing.js         # 10.6.3 / 11 統合CTループ・pendingTriggers待機キュー・ダウン処理(11.3.1.1 TP優先)・不正処理・ライフ・勝敗
    costs.js                # 10.4 / 10.5 エールコスト全探索・cheerColorAlias(推し+ツール)・cheerCountMultiplier・artsCostAllColorless・ロールバック検証
  effects/
    runner.js               # ジェネレータ駆動・_runOrderedTriggers・chooseMode
    layers.js               # 10.10.1 継続効果4層適用エンジン（現 system.js 拡張＋bloomLevelAlias＋damageImmune正式化）
    replacements.js         # 10.11 置換効果調停（与える→受ける・各置換1回・影響プレイヤー順選択）
    matchers.js             # [NEW] CardMatch / HolomemMatch / AreaGuard（§2.2）
    actions.js              # [NEW] 高レベル汎用アクションAPI群（§2.3）
    context.js              # 薄層ファサード（actions.js と matchers.js を委譲公開）
    registry.js             # 効果定義ロード・def.zone / def.ai スキーマサポート
    text-compiler.js        # 拡張コンパイラ（§3.5 — actions.js / matchers.js 出力）
  ai/
    belief.js               # [NEW] 推し＋観測札からの相手デッキ構成予測 BeliefState
    determinize.js          # [NEW] KnowledgeTracker + BeliefState による engine.clone() 決定化
    lookahead.js            # 不完全情報モンテカルロ先読み（難易度設定対応）
    evaluate.js / score.js / gameplan.js / deck-profiles.js / heuristic.js / rollout.js
```

---

### 3.3 `RULES_GAP_AUDIT.md` P1 統合実装チェックリスト

- [ ] **統合チェックタイミング & 自動能力待機キュー（`10.6.3`, `10.8`）**:
  - `state.pendingTriggers = []` を導入し、全誘発（登場・Bloom・コラボ・装着・ステップ開始/終了・領域移動・ダメージ後・特殊ダメ・バトン・サポート使用）を即実行ではなく待機キュー積載へ統一。
  - `_checkTiming()` を「ルール処理（敗北→ダウン→不正→ライフ）を新規発生ゼロまで反復 → ターンプレイヤー待機自動能力を任意順で1件解決しルール処理へ戻る → 非ターンプレイヤー → 双方空で終了」に統一。
- [ ] **ダウン処理内の能力実行順（`11.3.1.1`, Q818–819, Q797）**:
  - `onOpponentDown` および `_notifySourceDown` の「ダメージ直後先行発火」を廃止。
  - ダウン処理（11.3.1.1）内で `onBeforeDownProcess`（`hBP10-092` 交代割り込み）→ `ターンプレイヤー側の onDown/onOpponentDown/onDownOshiSkill/attached.onHostDown` → `非ターンプレイヤー側` → 11.3.1.2 アーカイブ＆ライフダメ加算（`downLifeDelta` / `downLifeAdd` 適用）の厳密順に統一。
- [ ] **全ステップ境界フック＆再ループ（`7.2–7.7`）**:
  - `reset` / `draw` / `cheer` / `main` / `performance` / `end` すべての開始・終了時に誘発＋CT を配置。
  - パフォーマンス終了ループ（`7.6.5–7.6.6`）でターンプレイヤー側＋装着カード（`hBP09-109`, `hBP09-110`, `hEB01-034`）も発火・再ループ。
  - エンドステップやり直し（`7.7.6`）実装。
- [ ] **継続効果4層レイヤー（`10.10.1`）**:
  - `layers.js` で ①素情報 → ②付与/無効 → ③非数値（色・全色・別名・**`bloomLevelAlias`**）→ ④数値（HP・アーツ・コスト・軽減・倍率）＋依存関係・タイムスタンプ順を実装。
  - `damageDelta: -100000` ハックを `damageImmune: true` へ置換し、`noReduce` を特殊ダメージ経路にも伝播。
  - `targetId`（ホロメン一意識別子 `holomem.uid`）を継続効果 `match` に持たせることで `engine.clone()` 時のクロージャ参照切れを解消（§4.4）。
- [ ] **置換効果パイプライン（`10.11.2`, `10.11.2.4`, `10.11.3`）**:
  - `appliedReplacements: Set` で同一事象への各置換最大1回を保証。
  - ダメージ処理は必ず **「与える」置換 → 「受ける」置換** の順に実行。
  - 同一事象に複数置換候補がある場合は影響を受けるプレイヤーが適用順を選択。
- [ ] **コスト支払い不能時の完全ロールバック（`10.4.2.2`, `10.7.2.4.2`）**:
  - `engine.clone()` により、起動能力・任意コスト解決開始前のスナップショットを取得し、コスト不能で中断した際に `oncePerTurn` を含め完全復元。
- [ ] **移動禁止の全移動適用（`5.29`, `1.3.3`）**: `cannotMoveFrontline` を `moveToBack` / `moveToCollabOwner` / `swapStage` すべてで検査。
- [ ] **追加ターン LIFO スタック（`5.26.2`）**: `_extraTurnPending`（boolean）→ `state.extraTurnQueue`（配列 `push`/`pop`）。
- [ ] **永久循環ガード（`14.1`）**: CT 反復上限、状態ハッシュ再帰検出、`rollDiceMany` / `playJanken` 再試行上限。
- [ ] **サポート空振り不可原則（`10.7.2.3.7`）**: 未実装サポートのプレイ抑止モード（既定ON）＋`text-compiler.js` 自動 `canUse` 生成。

---

### 3.4 新弾要求フック・状態変数の完全チェックリスト

- [ ] **新 `player` 状態フィールド**（`reset` 時リセット対象と永続対象を明確化）:
  - `initialLife`（ゲーム開始時設定、`hBP10-005` ライフ10 等）
  - `artsUsedCountThisTurn`（再アーツ含む Q712–713、`hBP09-055..057`, `hBP10-001`, `hBP10-009`, `hBP10-013`）
  - `usedBatonTouchThisTurn`（既存記録を公式参照ヘルパー化、`hBP09-015/019/021`）
  - `bloomedFromArchiveThisTurn`（`hBP09-072`）
  - `extraCheerStepQueued` / `extraCheerStepUsedThisTurn`（`hBP10-002`）
  - `forcePerformanceStep`（`hBP10-096` Q811）
- [ ] **新 `holomem` フィールド**:
  - `uid`（`engine.clone()` & 知識追跡・継続効果 `targetId` 用の連番ID）
  - `skipResetRest`（`hBP09-020` リセットでお休みしない）
- [ ] **新 `state` フィールド**:
  - `pendingTriggers: []`（10.6.3 統合待機キュー）
  - `delayedTriggers: []`（10.8.5 `nextOppPerfStart` / `nextSelfPerfStart` — `hBP10-095`, `hBP10-096`）
  - `extraTurnQueue: []`（5.26.2 LIFO）
  - `revealed: []`（4.16 共有解決領域へ段階統合。互換のため `player.revealed` ゲッター維持可）
- [ ] **新 `oshiStageSkill` フック**:
  - `artsCostReduce(holomem, engine, ownerIdx)`（`hBP09-001`）
  - `onBatonTouch(ctx, info)`（`hBP09-002`）
  - `onSupportPlayed(ctx, card)`（`hBP09-003`）
  - `onAttached(ctx, { host, card })`（`hBP09-004`）
  - `reArtsDifferentName: true | fn`（`hBP09-005`）
  - `onArtsNth(ctx, { count, sourceHolomem, artName })`（`hBP10-001`）
  - `extraCheerStep: { canTrigger(engine, ownerIdx) }`（`hBP10-002`）
  - `onPerformanceStepStart(ctx)`（`hEB01-002`）
  - `revealCountBonus(ctx, { sourceCard, sourceHolomem })`（`hEB01-003`）
  - `onCollab(ctx, { holomem, card })`（`hSD20-001`, `hSD21-001` — Q753–754 同時誘発）
- [ ] **新 `attached` / `triggers` / `support` / `modifiers` フック**:
  - `attached.cheerColorAlias(holomem, cheer, engine, ownerIdx)`（`hBP09-108`）
  - `attached.onHostArtsUse(ctx, attackInfo)`（`hEB01-033`, `hBP10-102`）
  - `attached.onHostCollab(ctx, collabInfo)`（`hBP10-101`）
  - `attached.onHostDown(ctx, downedInfo)`（`hBP10-099`, `hBP10-101`）
  - `attached.onOpponentDown(ctx, downedInfo)`（`hSD20-014`, `hSD21-008`）
  - `attached.canUseArts(holomem, art, engine, ownerIdx)`（`hBP10-100`）
  - `attached.downLifeAdd`（`hBP10-100` — エクストラ置換と異なり加算）
  - `triggers.onPerformanceStepEnd(ctx)`（`hBP09-109`, `hBP09-110`, `hEB01-034`, `hBP10-076`）
  - `triggers.onArtsDamageReceived(ctx, { dmg, attacker, art })`（`hBP09-008/011/014`, `hBP10-044/069`）
  - `triggers.onArchivedFromHoloPower(ctx, card)`（`hBP10-052`）
  - `triggers.onSupportArchived(ctx, card)`（`hBP09-079`, `hBP10-079`）
  - `support.allowFirstTurn(ctx)`（`hEB01-032`）
  - `modifiers.kind`: `'bloomLevelAlias'`, `'artsCostDelta'`, `'artsCostAllColorless'`, `'batonCostDelta'`, `'cheerCountMultiplier'`, `'downLifeDelta'`, `'healAmountDelta'`, `'noReduce'`, `'spOshiCostOverride'`, `'damageImmune'`, `'singleHitThreshold'`（`min`/`max` 範囲無効化 `hBP09-088`, `hBP10-010`）, `'onBeforeDownProcess'`（`hBP10-092`）
  - `modifiers.duration`: `'oppPerformance'` を追加（`hBP10-037`）
  - `reArts` 拡張: `{ diffName, costRun?, sourceHolomemUid }` + 時限自動能力化（5.25.1）
  - `def.zone`: `['center' | 'collab' | 'back']`（13.5 領域限定共通検査）

---

### 3.5 `text-compiler.js` 拡張仕様（既存バグ修正＋15拡張項目）

**既存バグ修正（最優先）**:
1. `parseCardFilter`（`:83` 周辺）・`cheerDeckSearchTo`（`:364` 周辺）: `_hasColor` / `_isTreatedAllColors` / `ctx.cheerEffectiveColors` に統一し、多色・全色・無色除外を徹底。
2. 名前一致比較（`:1055, 1060, 1091` 等）: すべて `ctx.engine._nameIs` 経由に統一。
3. `compileAttached`: `damageDelta` / `hpPlus` / `artsPlus` の後続段落上書きを連結合成で完全防止。
4. ステップ実行器 `RUNNERS` を `ctx.*` 高レベルアクションAPI（`actions.js`）呼び出しへ置換し、`optional: true`（4.1.2.3）・強制シャッフル（Q751）・Knowledge 記録を自動適用。

**追加する宣言的パターン（15項目）**:
1. `[センターポジション限定]` / `[コラボポジション限定]` / `[センターポジション・コラボポジション限定]` / `[バックポジション限定]` → `def.zone` 自動出力（13.5）。
2. `自分の(ブルームエフェクト|コラボエフェクト|ギフト)「〜」はターンに1回しか使えない` → `oncePerTurn` 自動付与。
3. 条件語尾の揺れ統一（`〜時、` と `〜なら、` の双方を受け入れる）。
4. `自分が後攻で最初のターンなら、…` → `ifFirstTurnGoingSecond` ラッパー（18枠救済）。
5. `自分の推しホロメンが〈X〉なら/時`・`推しホロメンの色が…`・`推しホロメンと同じカード名` のサポート/アーツ/コラボ/ブルーム共通対応（33枠救済）。
6. `このアーツの対象が(1st以上|コラボホロメン|…)なら`（`hBP04-036`, `hBP09-074`, `hEB01-006`）。
7. `カード名に「X」を含む`・`ギフトを持つ`・`コラボエフェクトを持つ`・`エクストラを持つ`・`異なるカード名の` の `parseCardFilter` 対応。
8. `[AとB]1枚ずつを公開し手札に加える` → `ctx.searchDeckToHandEach`（8枠救済）。
9. `デッキをN枚引き、手札M枚を(好きな順で)?デッキの(上|下)に戻す` → `draw` + `returnCardsToDeck`。
10. `自分の(アーカイブ|ステージ)の〈X〉/タグ/種類 1枚につき、このアーツ+N`・`自分のステージのエールがN枚以上`・`自分のステージのエール枚数が相手より(少ない|多い)`（スケール/比較系条件）。
11. `自分の(エール|手札|重なっているホロメン)N枚をアーカイブできる：` コスト構文の汎用化（`hBP08-089` 等）＋「1〜M枚」可変コスト。
12. `割り振って(送る|送れる|付け替えられる|付ける)` → `distribute: true` 連携。
13. `このカードは、〜(でなければ使えない|時にしか使えない)。` 前置条件パーサの拡大（推し名・ライフ差・前ターンダウン・ステージ条件）。
14. `このホロメンに(エール|赤エール|ツール|〈X〉)が付いている(時|なら)`（`hBP04-012`, `hBP08-055`, `hSD14-008`, `hSD19-007`）。
15. `support.canUse` の空振り防止チェック自動付与（`10.7.2.3.7`: サーチ/回復/回収/エール操作で最低限対象領域に1枚・ステージ要件が存在するか検査）。

---

### 3.6 推奨実装順序（Phase 3 ステージ割）と必須テスト

| ステージ | 作業内容 | 完了基準 |
|----------|----------|----------|
| **3-A** | `matchers.js` + `actions.js` + `knowledge.js` 新設（既存 `engine.js` 上で互換動作）＋ `text-compiler.js` バグ修正＆15パターン拡張 | 既存158+テスト全緑 ＋ マッチャー/アクション/知識追跡ユニットテスト追加 |
| **3-B** | `engine.js` モジュール分割（`rules/setup, turns, actions, performance, check-timing, costs` + `effects/layers, replacements, runner`）＋ `holomem.uid` 導入 ＋ `targetId` 化 | `engine.js` 薄型化（〜350行）、統合CT（10.6.3）・ダウン処理（11.3.1.1）・置換調停（10.11.2）・ロールバック（10.4.2.2）・`cannotMoveFrontline`・14.1ガード全テスト緑 |
| **3-C** | §3.4 の新弾必須フック・状態変数一式実装（`oshiStageSkill` 全種、`bloomLevelAlias`、`cheerCountMultiplier`、`delayedTriggers`、`reArtsDifferentName` 等） | フック単体モックテスト全緑（Phase 4 カード実装待ちゼロ） |
| **3-D** | `engine.clone()` ＋ `ai/belief.js` ＋ `ai/determinize.js` ＋ 不完全情報モンテカルロ `lookahead.js`（難易度4段階） | カンニングゼロ検証テスト（未知カード置換不変性）＋旧AI対新AI勝率ベンチ |

---

## 第4章：不完全情報モンテカルロAI ＆ 相手デッキ予測設計

### 4.1 現行 AI の課題と新アーキテクチャ方針

現行 `battle_simulator_v2/core/ai/lookahead.js` は `reconstruct(engine)` による決定列再生を行っており、**相手の手札・山札順序・ライフ・ホロパワーの実際の非公開情報をそのまま再生してしまう（完全情報先読み）**。

Phase 3-D では以下の3層へ刷新する：
1. **`KnowledgeTracker`（`core/knowledge.js`）**: 観測者プレイヤー視点（`viewerIdx = 0 | 1`）ごとに、ゲーム中に合法的に知り得たカードID・順序・集合のみを記録する。
2. **`BeliefState`（`core/ai/belief.js`）**: 相手の推しホロメン＋観測済み全カード（公開サーチ・ステージ・アーカイブ・エール等）から、相手デッキ50枚／エールデッキ20枚の残り未知カード構成を推定する。
3. **`DeterminizedLookahead`（`core/ai/determinize.js` + `lookahead.js`）**: 思考のたびに `engine.clone({ determinizeFor: viewerIdx, belief, rng })` を生成し、**既知位置は固定・未知領域のみ `BeliefState` から無作為サンプリング・シャッフル**した独立盤面でモンテカルロロールアウトを行い、平均勝率／評価値が最高の手を選ぶ。

```mermaid
flowchart LR
  E["Engine (実盤面)"] -->|"全アクション実行時に通知"| KT["KnowledgeTracker (viewer=0/1)"]
  KT -->|"公開/観測カード + 未知枚数"| BS["BeliefState (相手デッキ構成推定)"]
  E -->|"clone()"| DET["Determinizer (既知固定 + 未知サンプリング)"]
  KT --> DET
  BS --> DET
  DET -->|"独立ワールド × K標本"| MC["Monte Carlo Rollout / ISMCTS"]
  MC -->|"期待勝率最大の手"| ACT["選択アクション"]
```

---

### 4.2 汎用アクション別「情報開示マトリクス」（全1,433非エールカードの操作カバー）

数値は全1,433非エールカード中での該当テキスト出現数（実測）。

| アクション / 操作 | 出現数 | 自分(`self`)が知る情報 | 相手(`opp`)が知る情報 | トラッカー状態遷移 |
|-------------------|-------:|------------------------|------------------------|--------------------|
| デッキサーチ → 公開して手札 | 203 | 残りデッキ集合(全体確認)・引いた札 | 公開して手札に入った札ID | 相手は `oppHandKnown.add(card)`、自分は `deckTop/Bottom` 確定を消去（後続シャッフル前まで順序知得） |
| デッキサーチ → ステージ/装着 | 37 | 残りデッキ集合 | 場に出た/付いた札（公開領域） | 観測カウント＋1、後続シャッフルで位置リセット |
| デッキサーチ → アーカイブ | — | 残りデッキ集合 | アーカイブに入った札 | 観測カウント＋1 |
| トップN枚閲覧 → ピック公開＆残りボトム戻し | 85 | 見たN枚の全内容＋戻した正確な**順序** | 公開ピック札のみ（残り枚数は既知） | 自分: `deckBottomKnown` 末尾に確定順で積載。相手: `deckBottomKnown` に未知プレースホルダ `N-picked` 個積載 |
| トップN枚閲覧 → ピック＆残りアーカイブ | — | 見た全内容＋アーカイブ札 | アーカイブ札 | 未知デッキから減算、観測＋1 |
| トップN枚公開 → 全員に公開してデッキ戻しシャッフル | 12 | 公開N枚＋シャッフル | 公開N枚＋シャッフル | 観測＋1、`deckTop/BottomKnown` 全クリア |
| 通常ドロー（手札ステップ/効果） | — | 引いた札ID | 引いた枚数のみ（位置が既知なら既知札が移る！） | もし `deckTopKnown[0]` が確定なら相手視点でも `oppHandKnown` へ移動（公開戻し等の追跡） |
| デッキ下から引く（5.7.4） | 1 | 引いた札ID | `deckBottomKnown` 末尾が既知なら手札入りを知得る | `deckBottomKnown.pop()` |
| 手札 → デッキ下戻し（非公開/マリガンペナルティ等） | 84 | 戻した札と**正確な順序** | 戻した枚数のみ（未知） | 自分: `deckBottomKnown` へ確定順積載。相手: `oppHandKnown` から外れたか不明なため不確定化 |
| 手札 → デッキ上戻し（公開/非公開） | 7 | 戻した札と順序 | 公開なら札と順序、非公開なら枚数のみ | 公開戻し（`hBP09-032`）なら両者の `deckTopKnown` へ確定積載！ |
| 手札 → デッキ戻しシャッフル | 5 | 全シャッフル | 戻した枚数＋シャッフル | 両者の `deckTop/BottomKnown` 全クリア。相手手札既知集合も戻し対象を含めクリア（確定残存除く） |
| デッキシャッフル（`shuffleDeck`） | — | 位置情報リセット（集合自体は変わらず） | 位置情報リセット | `deckTopKnown=[]`, `deckBottomKnown=[]`（`knownInDeck` 集合のみ保持） |
| デッキ上 → ホロパワー | 28 | 既知トップ由来でなければ未知 | 未知（枚数+1） | `holoPower.push(topKnown ?? UNKNOWN)` |
| 手札 → ホロパワー | 16 | 置いた札を確定（LIFO位置） | 公開なら確定、非公開なら未知 | `holoPower.push(card or UNKNOWN)` |
| ホロパワー閲覧 → ピック＆シャッフル | 10 / 7 | 見た全内容＋ピック札（シャッフルで順リセット） | 公開ピック札のみ | `holoPowerKnown` 全消去（集合は保持し `UNKNOWN` 位置化） |
| ホロパワー上公開 → 下戻し | 1 | 公開札ID・新最下段位置 | 公開札ID・新最下段位置 | `holoPowerKnown` 最下段に確定記録 |
| エールデッキ上 → 公開送付 | 85 | 送ったエール色（公開） | 送ったエール色（公開） | 相手エール観測カウント＋1 |
| エールデッキサーチ → 公開送付 | 28 | 残りエールデッキ構成＋送付色＋シャッフル | 送付色＋シャッフル | 相手エール観測カウント＋1、`cheerTop/BottomKnown` クリア |
| エールデッキ上閲覧 → 選択＆残り下戻し | 3 | 見たエール色＋下戻し順 | 送付された色のみ（残り未知） | 自分: `cheerBottomKnown` 確定 |
| エール → エールデッキ下戻し | 14 | 戻した色と順 | 戻した色（公開場からなら確定） | 両者の `cheerBottomKnown` へ積載 |
| ライフ設定 / ライフ上→エールデッキ下 | 12 | 未知（元が既知なら維持） | 未知（元が既知なら維持） | LIFO配列と同期管理 |
| ステージ → 手札バウンス（`hBP09-037` 等） | — | 戻った全カードID | **戻った全カードID（公開→手札）** | 相手視点でも `oppHandKnown.add(card)`！ |
| アーカイブ → 手札回収 | — | 回収カードID | **回収カードID（公開→手札）** | 相手視点でも `oppHandKnown.add(card)`！ |
| 任意マリガン（6.2.1.7） / 強制マリガン（6.2.1.9） | — | 任意=自分のみ／強制=**両者が全7枚を公開！** | 強制マリガン時、**相手の初期手札7枚が観測済み**＋シャッフル | `observedCards` に加算（シャッフルで位置はクリア） |
| サポートプレイ / アーツ / ステージ配置 / Bloom | — | 公開 | 公開 | `oppHandKnown` から一致IDを消費、`observedCards` 更新 |

---

### 4.3 `KnowledgeTracker`（`core/knowledge.js`）データ構造

`state.knowledge` としてプレーンデータ（`structuredClone` 可能・関数なし）で保持し、`engine.apply()` のたびに自動同期させる。

```js
// 各プレイヤー視点 viewerIdx (0 or 1) が保持する知識オブジェクト
function createViewerKnowledge() {
  return {
    // 相手の手札のうち「確実に持っている」カード番号/物理IDのリスト（公開サーチ/回収/バウンス等）
    oppHandKnown: [],         // [{ cardNumber, exactId?, source: 'search'|'recover'|'bounce'|'reveal' }]
    oppHandUnknownCount: 0,   // 厳密に hand.length - oppHandKnown.length >= 0 を保つ（破棄/プレイ/非公開戻しで調整）

    // 各プレイヤー(0,1)ごとの非公開順序領域の既知マップ（viewerから見た確定情報）
    zones: [
      createZoneKnowledge(),  // player 0 の deck / cheerDeck / holoPower / life
      createZoneKnowledge(),  // player 1 の deck / cheerDeck / holoPower / life
    ],

    // 相手デッキの「これまでに1回以上観測したカード番号 → 観測枚数」（重複カウント防止のため物理カード uid 集合で管理）
    observedOppCards: {},     // { [cardNumber]: number } （メインデッキ由来）
    observedOppCardUids: [],  // 既にカウントした相手カードの物理 uid（公開→戻し→再公開での二重加算を防ぐ！）
    observedOppCheers: {},    // { [color]: number } （エールデッキ由来）
    observedOppCheerUids: [],

    // 相手が「公開せずに」戻した・引いたイベント数（oppHandKnown の不確定化判定用）
    oppHandUncertaintyEpoch: 0,
  };
}

function createZoneKnowledge() {
  return {
    deckTop: [],         // 先頭(0)から順の確定カード番号（未知なら null）
    deckBottom: [],      // 末尾から逆順（または bottom[bottom.length-1] が一番下）の確定カード番号
    deckKnownSet: null,  // 全体確認済みだがシャッフル済みの場合、{ [cardNumber]: count }（既知の残存構成）
    cheerTop: [],
    cheerBottom: [],
    cheerKnownSet: null,
    holoPowerTop: [],    // 末尾が最新(LIFO)
    holoPowerKnownSet: null,
    lifeTop: [],         // 末尾が最新(LIFO)
  };
}
```

> [!IMPORTANT]
> **既知札二重カウント防止（物理 `card.uid` の導入）**
> `CardLibrary.buildGameDeck` で各物理カード1枚ごとに一意な `card.uid`（例: `p0_d01`〜`p0_d50`, `p1_c01`〜`p1_c20`）を振る。これにより「サーチ公開→手札→マリガンで山札戻し→再公開」しても同一物理カードを2枚と誤認しない。

**シャッフル・移動時の保守ルール**:
- `deckTop` / `deckBottom` は、枚数減少・追加に追従して先頭/末尾を `shift`/`pop`/`push`/`unshift` する。
- `shuffleDeck()` が呼ばれたら `deckTop = []`, `deckBottom = []` にリセットする（自分のデッキなら全残存集合 `deckKnownSet` は維持される）。
- **手札→非公開アーカイブ/非公開戻し**が起きた際、もし `oppHandKnown` に複数枚入っておりどれが消えたか判別不能なら、保守的に「消費可能な既知エントリを1件解除（または確率重み付き候補へ降格）」して、**存在しない札を相手手札に固定し続けるバグ（過信）**を防ぐ。

---

### 4.4 `engine.clone()` と決定化（Determinization）設計

#### なぜ現行 `reconstruct()` だけでは不十分か
1. 決定列再生は計算コストがゲーム長に比例して重くなる（中盤〜終盤のモンテカルロで致命的）。
2. 決定列再生は常に「実ゲームの初期デッキ＆シード」で再生するため、**非公開情報の差し替え（決定化）が原理的に不可能**（＝カンニングしかできない）。

#### `engine.clone()` 実装要件
1. **データ構造のプレーン化**:
   - `state.modifiers` の `match` クロージャがホロメンオブジェクト参照を直接掴まないように、`targetUids: number[]`（解決時スナップショット）＋純粋な宣言的フィルタ（`matchSpec`）で表現する。
   - `state.endOfTurnEffects` / `state.delayedTriggers` / `state.pendingTriggers` のコールバックも、`cardNumber` + `abilityKey` + `capturedData`（プレーンJSON）でシリアライズ可能にする（カード固有クロージャの残存移行期は `reconstruct` フォールバックではなく `clone` 対象のみ純粋化する）。
   - `state.pending`（決定ポイント）は、`generator` が中断している間は JS 仕様上ジェネレータフレームをクローンできないため、以下の**ハイブリッド方式**を採る：
     - **メイン / パフォーマンス / エール配置 / ステップ開始（ジェネレータ非中断点）**: 完全高速な `structuredClone(state)` で **0.1ms 以下** の直接クローン！
     - **効果実行途中（`pending` がジェネレータ内部の `chooseCard` / `chooseHolomem` の場合）**: `state.appliedIds` を残したうえで「**直前の安定チェックポイントのクローン**＋現在決定ポイントまでの短区間再生」または「直接ヒューリスティック評価（既存通り）」を選択。
2. **`engine.determinize(viewerIdx, belief, rng)` アルゴリズム**:
   1. `const sim = this.clone()`（安定状態クローン）。
   2. **自分の非公開領域（`viewerIdx`）**:
      - 自分の `hand` / `deckTop` / `deckBottom` / `holoPowerTop` / `lifeTop` の確定スロットは**そのまま固定**。
      - 自分の `deck` の未知スロットのみ、`deck` の残りカード集合（全デッキ構成は自分なら既知、あるいは残り未知）を `rng` でシャッフルして配置。
      - 自分の `cheerDeck` / `holoPower` / `life` の未知スロットも集合保存のままシャッフル配置。
   3. **相手の非公開領域（`1 - viewerIdx`）**:
      - 相手の公開領域（ステージ・アーカイブ・`oshi`・解決領域）は**完全固定**。
      - 相手の `hand` は `knowledge.oppHandKnown` を固定し、残り `oppHandUnknownCount` 枚を `BeliefState` サンプリング候補から割り当て。
      - 相手の `deck` / `holoPower` の確定位置（`deckTop`, `deckBottom`, `holoPowerTop`）を固定し、残り未知スロット（合計50枚 − 公開領域 − 手札 − 確定スロット）を **`BeliefState` が生成した「矛盾のない仮想デッキ残り50枚補完」** から `rng` で無作為分配。
      - 相手の `cheerDeck` / `life` も観測済み色枚数を差し引いた `BeliefState` エール分布（残り計20枚）から分配。
   4. **RNG の分離**: `sim.rng = createRng(rngInt)` に差し替え、以降のダイス・シャッフルが実試合の未来シードを漏洩しないようにする（**RNGカンニング完全防止**）。

---

### 4.5 相手デッキ構成予測モデル（`BeliefState` / `core/ai/belief.js`）

推しホロメン＋観測カードから、相手の未観測カード（メイン残り `N_deck_unknown` 枚、エール残り `N_cheer_unknown` 枚）の確率分布を推定する。

#### 3段階モデル（決定論的・高速・外部ML不要）

1. **事前分布（Prior）構築**:
   - ① **推しホロメン番号マッチ**（`deck-profiles.js` の既存テーマプロファイル＋カードライブラリ自動抽出）：同推し・同色・同タグ（例: `#FLOW GLOW`, `#アソビ★まわり隊！`, `#ID1期生` 等）の進化ライン（Debut/1st/2nd）・専用ツール・専用イベントに高重み。
   - ② **汎用必須枠プライア**: 同名・同色環境で採用率が高い汎用サポート（ドロー・サーチ系 LIMITED、パソコン系、じゃあ敵だね等）に中〜高重み。
   - ③ **色・タグ整合フィルタ**: 観測済みカードの色・タグ（多色・別名・無色・推し同色）と強く整合するカードに重みを寄せる。
2. **観測カードによる制約・ベイズ的更新（Posterior）**:
   - 観測済みカード番号ごとに **残存可能上限** を計算：`remainCap(num) = limit(num) - observedCount(num)`（通常 `4`、制限カード `DECK_LIMIT_1` は `1`、`unlimitedInDeck` は上限なし）。
   - 観測されたメインカードが「特定アーカイブ/テーマ（例: `#ラミィのお酒`, `#恐竜`, `#文化`, `#牛丼`, `#限界飯`）」に属する場合、同シナジー群（同タグ/同名参照カード）の事前重みを乗算ブースト。
   - **進化ライン補完制約**: 観測された `2nd` があるなら、まだ見えていない対応 `Debut` / `1st` の存在確率を大幅に引き上げる（逆に `Debut` だけ複数観測済みで色・推しが一致すれば対応 `1st/2nd` の重みを上げる）。
   - **エール色分布**: 観測されたエール色比率（`observedOppCheers`）＋ 相手推し色・ホロメン色（`cost` 要求色）からディリクレ平滑化で残りエール20枚の割合を推定（例: 白8・無色0・赤12）。
3. **決定化時の無矛盾サンプリング**:
   - 未知枠数 `U = oppDeck.length + oppHoloPower.length + oppHandUnknownCount` に対し、残存可能上限を守りつつ重み付き非復元抽出（`unlimitedInDeck` は上限なし）で `U` 枚を生成し、手札・ホロパワー・山札未知スロットへ配分する。
   - **最低保証チェック**: サンプルされた相手デッキが「あり得ない構成」（例: 全枚数サポートのみで攻撃不可）になり過ぎないよう、未観測 Debut/1st/2nd の最低枠バランスに弱いソフト制約を掛ける。

---

### 4.6 カード定義側 `ai.*` ヒント標準仕様と難易度設定

現在、全999ファイル中 **36ファイル（3.6%）** にしか `ai` ブロックが無い。Phase 3〜4 では以下を標準スキーマ（すべて任意・未定義時はテキスト自動推定＋先読みが補完）として `registry.js` / `score.js` / `belief.js` が共通参照する。

```ts
interface CardAIHints {
  // 1. プレイ判断
  playValue?: number | ((ctx: { engine, player, card, opp }) => number); // サポート/起動/推しスキル使用価値（旧 supportValue と互換）
  freePlay?: boolean;         // コスト/デメリット無しの純アドバンテージ札（先に打つ）
  develop?: boolean;          // デッキ→ステージ展開等の発展手
  confirmValue?: number | ((ctx) => number); // 任意発動確認（confirm）の閾値・推奨度

  // 2. 選択・サーチ・コスト支払い
  searchPriority?: number | ((ctx: { engine, player, card, purpose }) => number); // サーチ/回収時の優先度
  discardCost?: number | ((ctx: { engine, player, card }) => number); // 手札破棄/ボトム戻し時の「捨てやすさ」（低=温存、高=切ってよい）
  targetScore?: (ctx: { engine, player, targetEntry, side, intent }) => number; // 対象ホロメン選別補助

  // 3. 役割・アーキタイプ予測（BeliefState が自動利用）
  roleTags?: Array<'search' | 'draw' | 'ramp' | 'removal' | 'disrupt' | 'finisher' | 'wall' | 'comboPiece' | 'recycle'>;
  synergyWith?: {             // 相手がこれを1枚見せた時に重みブーストする関連カード条件
    names?: string[];
    tags?: string[];
    numbers?: string[];
  };
  bloomValue?: number;        // 既存互換（Bloom 優先度補正）
}
```

> [!TIP]
> **難易度設定（Difficulty Presets）**
> すべての難易度は **完全フェア（カンニングゼロ：`KnowledgeTracker` + `BeliefState` 使用）** のまま、探索予算・情報活用度・評価ノイズだけで強さを調整する。
>
> | 難易度 | 探索方式 | 決定化標本数 `K` | 先読みターン数 | `Knowledge` / `Belief` | 評価ノイズ |
> |--------|----------|-----------------:|---------------:|------------------------|-----------:|
> | **Easy（初級）** | `HeuristicAI`（1手貪欲） | 0 | 0 | 公開盤面のみ（順序記憶オフ） | 大（上位候補からソフトマックス） |
> | **Normal（中級）** | `DeterminizedLookahead` | 4 | 1〜2（自ターン＋浅い応手） | 公開サーチ・基本押し予測 | 小 |
> | **Hard（上級）** | `DeterminizedLookahead` | 12 | 2（自ターン＋相手応手） | 全 `Knowledge`＋`BeliefState` フル | なし |
> | **Master（最強）** | **ISMCTS / 2段階枝刈り先読み** | 24〜32 | 3（自→相手→次自ターン） | 全 `Knowledge`＋`BeliefState` フル＋`ai.*` | なし |
>
> ※ `HeuristicAI` や `LookaheadAI` の探索予算（`K` と時間上限例: 1手 300ms〜1,500ms）はブラウザ UI のメインスレッドをブロックしないよう、Web Worker 実行またはフレーム分割を将来オプションとして確保する。

---

## 付録：本仕様書の根拠となった中間集計（scratch 保存）

※ ワークスペース汚染防止のため、中間解析スクリプトおよび集計 JSON はすべて会話 scratch ディレクトリに保管済み：
- `analyze_all.mjs` / `card_summary.json` / `unwritten_cards.json` / `unimplemented_cards.json` / `hw_analysis.json`
- `dump_unimpl.mjs` / `dump_hBP09.txt` / `dump_hBP10.txt` / `dump_hEB01_hSD20_21.txt` / `dump_old_sets.txt` / `dump_oshi_stage.txt`
- `deep_audit.mjs` / `deep_audit_v2.mjs` / `deep_audit.json` / `deep_audit_v2.json`
- `classify_blockers.mjs`
