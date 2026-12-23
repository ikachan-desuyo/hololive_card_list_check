/**
 * カード効果の実行コンテキスト
 *
 * 効果はジェネレータ関数 `function* run(ctx)` として実装する。
 * プレイヤーの選択が必要な箇所では ctx.chooseXxx(...) を yield する:
 *
 *   *run(ctx) {
 *     const card = yield ctx.chooseCard({ cards, title: '手札に加えるカード' });
 *     if (card) { ... }
 *   }
 *
 * yield された選択要求はエンジンが決定ポイント（pending）に変換し、
 * プレイヤーの選択後にジェネレータを再開する。
 * 選択を伴わない操作（draw 等）は普通のメソッド呼び出しでよい。
 * ただし割り込みが入りうる操作（rollDice / dealSpecialDamage）はジェネレータなので `yield* ctx.xxx(...)` で呼ぶ。
 *
 * ルール条番号は battle_simulator_v2/docs/RULES_SPEC.md / 総合ルール ver.1.10.1 参照。
 */

import { COLORLESS } from '../constants.js';
import { rollDie } from '../rng.js';
import { archiveHoloPower, isFrontlineMoveBlocked, findStageOwnerIdx } from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';
import { arbitrateDamageReplacementsGen } from './replacements.js';
import {
  filterHolomems,
  hasBloomLevel,
  inSourceZone as checkInSourceZone,
  matchCard,
} from './matchers.js';
import * as actions from './actions.js';

export class EffectContext {
  /**
   * @param {Engine} engine
   * @param {number} playerIdx 効果のコントローラー
   * @param {object} opts { sourceCard, sourceHolomem, artName }
   */
  constructor(engine, playerIdx, opts = {}) {
    this.engine = engine;
    this.playerIdx = playerIdx;
    this.sourceCard = opts.sourceCard || null;
    this.sourceHolomem = opts.sourceHolomem || null;
    // onAnyDown 用: ダウンしたホロメンの情報 { holomem, card, ownerIdx, zone }
    this.downedInfo = opts.downedInfo || null;
    // ダウン時推しスキル(onDownOshiSkill.run)用: ダウンしたホロメン（アーカイブ前。エール・スタックを操作できる）
    this.downedHolomem = opts.downedHolomem || null;
    // onEnter 用: ステージに出たホロメンの情報 { holomem, card }
    this.enteredInfo = opts.enteredInfo || null;
    // 傍観 onCollab 用: コラボしたホロメンの情報 { holomem, card }（hBP08-051「愛のエゴサ」）
    this.collabInfo = opts.collabInfo || null;
    // onSpecialDamageDealt 用: 与えた特殊ダメージの情報 { source, target, amount }
    this.specialDealt = opts.specialDealt || null;
    // onReturnedToDeck 用: デッキに戻ったホロメンの情報 { cards }
    this.returnedToDeckInfo = opts.returnedToDeckInfo || null;
    // onCheerArchivedOshiSkill 用: アーカイブされたエールの情報 { source, cheer }
    this.cheerArchivedInfo = opts.cheerArchivedInfo || null;
    // onOpponentPerformanceEnd 用: そのパフォーマンスステップで自分のライフが減ったか
    this.lifeDecreasedThisPerf = opts.lifeDecreasedThisPerf || false;
    // 攻撃時誘発の推しスキル用: { sourceHolomem, art, artName, dealtList:[{target,zone,dealt}], downed }
    this.attackInfo = opts.attackInfo || null;
    // onOshiSkillUsed 用: 使った推しスキルの情報 { text, sp }
    this.oshiSkillInfo = opts.oshiSkillInfo || null;
    // ブルームエフェクトの発動経路（特定スキル経由のBloomを判定する。例: 'SP推しスキル:蘇るオリー'）。
    // 通常のBloom（手札から）は null。bloomFromArchiveFlow が呼び出し元から受け取って設定する (hBP04-061)
    this.bloomSourceSkill = opts.bloomSourceSkill || null;
    // onAttach / onAttached 用: 装着元領域（'hand' | 'archive' | 'deck' | 'effect' | null）
    this.fromZone = opts.fromZone || null;
    // UI表示用メタデータ（発生源効果種別・効果名 / structuredClone 安全なプレーン文字列）
    this.effectCategory = opts.effectCategory || null;
    this.effectTitle = opts.effectTitle || null;
    this.artObj = opts.artObj || null;
    this.artTarget = opts.artTarget ?? null;
    this.artTargetPos = opts.artTargetPos || null;
  }

  /** 選択リクエストに添付する発生源メタデータ（循環参照を避けたプレーンオブジェクト） */
  _buildSourceMeta(override = {}) {
    const card = override.card ?? this.sourceCard ?? this.sourceHolomem?.stack?.[0] ?? null;
    return {
      cardNumber: card?.number ?? null,
      cardName: card?.name ?? null,
      ownerIdx: override.ownerIdx ?? this.playerIdx,
      category: override.category ?? this.effectCategory ?? null,
      skillName: override.skillName ?? this.effectTitle ?? null,
    };
  }

  get player() { return this.engine.state.players[this.playerIdx]; }
  get opponent() { return this.engine.state.players[1 - this.playerIdx]; }
  get state() { return this.engine.state; }

  log(msg) { this.engine.log(msg); }

  // ============ 参照ヘルパー ============

  /** 自分/相手のステージのホロメン一覧 [{pos, holomem, top}]。filter は関数または HolomemMatch オブジェクト */
  holomems(side = 'self', filter = null) {
    const p = side === 'self' ? this.player : this.opponent;
    const out = [];
    for (const pos of this.engine._stagePositions(p)) {
      const holomem = this.engine._holomemAt(p, pos);
      const top = holomem.stack[0];
      out.push({ pos, holomem, top });
    }
    if (!filter) return out;
    if (typeof filter === 'function') return out.filter(filter);
    return filterHolomems(this, out, filter);
  }

  /** HolomemMatch 条件でステージのホロメン一覧を検索（maxBy 対応） */
  findHolomems(side = 'self', spec = null) {
    return this.holomems(side, spec);
  }

  /** 指定領域 ('hand'|'deck'|'archive'|'cheerDeck'|'holoPower'|'life'|'revealed') の条件一致カード枚数 */
  countCards(zone, spec = null, side = 'self') {
    const p = side === 'opp' ? this.opponent : this.player;
    const list = p?.[zone] || [];
    if (!spec) return list.length;
    return list.filter((c) => matchCard(this, c, spec)).length;
  }

  /** 指定領域に条件一致カードが1枚以上存在するか */
  hasCards(zone, spec = null, side = 'self') {
    const p = side === 'opp' ? this.opponent : this.player;
    const list = p?.[zone] || [];
    if (!spec) return list.length > 0;
    return list.some((c) => matchCard(this, c, spec));
  }

  /** ホロメンに条件一致する装着カードが付いているか */
  hasAttachment(holomem, spec = null) {
    const atts = holomem?.attachments || [];
    if (!spec) return atts.length > 0;
    return atts.some((a) => matchCard(this, a, spec));
  }

  /** 発生源ホロメンの現在ゾーンが許可ゾーン配列に含まれるか (13.5 AreaGuard) */
  inSourceZone(...zones) {
    return checkInSourceZone(this, ...zones);
  }

  /** ホロメンまたはカードが指定 Bloom レベルを持つか（マルチBloomレベル hBP09-022 対応） */
  isBloomLevel(cardOrHolomem, level) {
    return hasBloomLevel(this.engine, cardOrHolomem, level);
  }

  /** 名前一致（〈名称〉参照）。エクストラ「〈X〉〈Y〉としても扱う」(nameAliases) の別名にも一致する */
  nameIs(card, name) {
    if (!card) return false;
    return card.name === name || (card.nameAliases || []).includes(name);
  }

  /**
   * エール cheer が holomem に付いている時の「実効的な色」集合（推しステージスキル・
   * 装着ツールのエール色エイリアスを反映）。例: FUWAMOCO(hBP08-003) では〈フワワ/モココ〉の赤エールは青も含む。
   * 効果テキストの「○色エール」判定（枚数カウント・付け替え候補等）はこれを使うこと。
   */
  cheerEffectiveColors(holomem, cheer) {
    const colors = new Set(cheer?.color ? [cheer.color] : []);
    const ownerIdx = this.engine.state?.players?.findIndex(
      (pl) => this.engine._stageHolomems(pl).includes(holomem)) ?? -1;
    const effOwner = ownerIdx >= 0 ? ownerIdx : this.playerIdx;
    const oshiStage = this.engine._oshiStage(effOwner);
    if (oshiStage?.cheerColorAlias) {
      for (const c of oshiStage.cheerColorAlias(holomem, cheer, this.engine, effOwner) || []) colors.add(c);
    }
    for (const att of holomem?.attachments || []) {
      const fn = this.engine.registry?.get?.(att.number)?.attached?.cheerColorAlias;
      if (fn) {
        for (const c of fn(holomem, cheer, this.engine, effOwner) || []) colors.add(c);
      }
    }
    return colors;
  }

  /** holomem に付いた「実効色 color」のエール枚数（エイリアス反映） */
  cheerCountOfColor(holomem, color) {
    return (holomem.cheers || []).filter((c) => this.cheerEffectiveColors(holomem, c).has(color)).length;
  }

  /** ホロメンが「すべての色を持つ」として扱われているか（全色扱い。Takodachi/Ina推しスキル等）。
   *  「○色と異なる色を持つ」等の色条件はこれを考慮すること（全色なら必ず該当）。 */
  isAllColors(holomem) {
    return this.engine._isTreatedAllColors(holomem);
  }

  /** タグ保持判定（#ID など。タグ表記は "ID" のように # 無しで格納されている） */
  hasTag(card, tag) {
    const t = tag.replace(/^#/, '');
    return (card.tags || []).includes(t);
  }

  /** 「自分が後攻で、自分の最初のターン」か（多くのカードの条件「後攻で最初のターンなら」） */
  isFirstTurnGoingSecond() {
    return this.engine.state.firstPlayer != null
      && this.playerIdx !== this.engine.state.firstPlayer
      && this.player.turnCount === 1;
  }

  /** このターンに指定名のサポートを使ったか（「このターンに〈限界飯〉を使っていたなら」等） */
  usedSupportNamed(name) {
    return (this.player.supportsPlayedThisTurn || []).some((c) => c.name === name);
  }

  /** このターンに使った、指定タグを持つサポートの枚数（filter で supportType も絞れる） */
  countSupportThisTurn(filter) {
    return (this.player.supportsPlayedThisTurn || []).filter(filter).length;
  }

  /** ステージ上の自分のエールの色一覧（重複なし）。推しステージスキルのエール色エイリアスを反映
   *  （例 FUWAMOCO: 〈フワワ/モココ〉の赤エールは青としても数える）。「○色エールがあるなら」判定に使う。 */
  ownStageCheerColors() {
    const colors = new Set();
    for (const { holomem } of this.holomems('self')) {
      for (const cheer of holomem.cheers) {
        for (const c of this.cheerEffectiveColors(holomem, cheer)) {
          if (c && c !== COLORLESS) colors.add(c);
        }
      }
    }
    return [...colors];
  }

  // ============ 選択要求（yield して使う） ============

  /**
   * カードを1枚選ぶ。optional なら「選ばない」も可（null が返る）。
   * cards: 選択可能なカード / displayCards: 選択不可だが見せるカード
   *   （「デッキの上からN枚を見る」で対象外のカードも公開するために使う）
   *
   * デッキサーチ（候補が ctx.deckCards(...) 由来＝デッキ内のカード）の場合は、
   * 対象の有無にかかわらずデッキ全体を「確認用（選択不可）」として見せる。
   * deckSearch:true を明示してもよい。確認したら効果完了時に必ずシャッフルされる
   * （_deckViewedNeedsShuffle フラグ→engine._runEffect で flush。ctx.shuffleDeck() で明示シャッフル済みなら二重シャッフルしない）。
   */
  chooseCard({ cards, title, optional = false, skipLabel = '選ばない', displayCards = [], deckSearch = undefined, intent = undefined, cheerSourcePos = undefined, cheerDestPos = undefined, cheerTargetPositions = undefined, discardForArchiveBloom = undefined, side = undefined, costReward = undefined }) {
    const deck = this.player.deck;
    // デッキサーチ判定: 明示指定 / deckCards(...) のタグ付き配列 / 候補が全てデッキ内
    const isDeckSearch = deckSearch === true
      || (cards && cards._fromDeck === true)
      || (cards.length > 0 && cards.every((c) => deck.includes(c)));
    if (isDeckSearch && displayCards.length === 0) {
      displayCards = [...deck]; // デッキ全体を確認用に見せる（対象が無くても確認できる）
      this.player._deckViewedNeedsShuffle = true; // 確認後のシャッフルを保証する
    }
    const rewardMeta = this._buildCostRewardMeta(costReward);
    return {
      kind: 'chooseCard',
      player: this.playerIdx,
      title,
      sourceMeta: this._buildSourceMeta(),
      deckSearch: isDeckSearch,
      // AI用の意図ヒント: 'gain'(手札/盤面に得る=最有用を選ぶ) / 'discard'(コスト破棄=最も不要を選ぶ)
      //  / 'cheerSource'(付け替え・除去元エール選択=cheerSourcePosで元のホロメン位置を通知)
      //  / 'cheerPick'(エールデッキ・アーカイブ等から送るエール選択=不足色・多様性採点)。
      // 未指定ならデッキサーチは得る前提で 'gain'。それ以外は汎用（カード価値で選ぶ）。
      intent: intent || (isDeckSearch ? 'gain' : undefined),
      ...(cheerSourcePos ? { cheerSourcePos } : {}),
      ...(cheerDestPos ? { cheerDestPos } : {}),
      ...(cheerTargetPositions ? { cheerTargetPositions } : {}),
      ...(discardForArchiveBloom ? { discardForArchiveBloom: true } : {}),
      ...(side ? { side } : {}),
      ...rewardMeta,
      displayCards: displayCards.filter((c) => !cards.includes(c)),
      buildOptions: () => [
        ...cards.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
        ...(optional ? [{ id: 'skip', label: skipLabel, value: null }] : []),
      ],
    };
  }

  /** costReward 付きの選択リクエストへ発生源ホロメン＆現在のアーツ予定打点を添付する（plain object・clone安全） */
  _buildCostRewardMeta(costReward, sourceHolomem = undefined) {
    if (!costReward) return {};
    const extra = { costReward: { ...costReward } };
    const srcH = sourceHolomem !== undefined ? sourceHolomem : this.sourceHolomem;
    if (srcH) {
      if (srcH.uid != null) extra.sourceHolomemUid = srcH.uid;
      for (const pos of this.engine._stagePositions(this.player)) {
        if (this.engine._holomemAt(this.player, pos) === srcH) { extra.sourceHolomemPos = pos; break; }
      }
    }
    if (this.artObj && this.artTarget && this.artTargetPos) {
      try {
        const targetColor = this.artTarget.stack?.[0]?.color;
        extra.pendingArtDmg = this.engine._artEffectiveDamage(
          srcH || this.sourceHolomem,
          this.artObj,
          this.playerIdx,
          targetColor,
          this.artTarget,
        );
        extra.pendingArtTargetPos = { zone: this.artTargetPos.zone, index: this.artTargetPos.index ?? 0 };
      } catch { /* ignore */ }
    }
    return extra;
  }

  /**
   * 複数枚を「一度に」選ぶ（UIでトグル選択→確定。1枚ずつ確定を繰り返さない）。返り値は選んだカードの配列。
   *   count 指定 → ちょうど count 枚（min=max=count）。min/max 指定 → 可変（例 0〜max枚=好きな枚数）。
   * 使い方: const picked = yield ctx.chooseCards({ cards, count: 2, title: '手札を2枚デッキに戻す' });
   *         const some  = yield ctx.chooseCards({ cards, min: 0, max: 3, title: '付け替えるエールを選択', intent: 'discard' });
   * intent は単一選択 chooseCard と同じ（'gain'｜'discard' 等。AIの選別に使う）。
   */
  chooseCards({
    cards,
    count = undefined,
    min = undefined,
    max = undefined,
    title,
    intent = undefined,
    cheerSourcePos = undefined,
    cheerDestPos = undefined,
    cheerTargetPositions = undefined,
    discardForArchiveBloom = undefined,
    side = undefined,
    costReward = undefined,
    deckSearch = undefined,
    displayCards = [],
    distinctBy = null,
    validateSelection = null,
    optional = false,
    allowEmpty = undefined,
    skipLabel = undefined,
  }) {
    const n = cards.length;
    let lo = count != null ? count : (min != null ? min : 0);
    let hi = count != null ? count : (max != null ? max : n);
    lo = Math.max(0, Math.min(lo, n));
    hi = Math.max(lo, Math.min(hi, n));
    // optional: true かつ min > 0 の時（例:「1～4枚戻せる」）は「0枚（戻さない）か min～max枚」を1画面で許可する
    const effAllowEmpty = allowEmpty != null ? !!allowEmpty : (optional && lo > 0);
    if (optional && min == null && count == null) lo = 0;
    // デッキサーチ（候補がデッキ由来）なら、単一選択 chooseCard と同様にデッキ全体を確認用に見せ、
    // 確認後シャッフルを保証する（複数選択でもデッキサーチのUX・ルールを維持する）。
    const deck = this.player.deck;
    const isDeckSearch = deckSearch === true
      || (cards && cards._fromDeck === true)
      || (cards.length > 0 && cards.every((c) => deck.includes(c)));
    if (isDeckSearch && displayCards.length === 0) {
      displayCards = [...deck];
      this.player._deckViewedNeedsShuffle = true;
    }
    const rewardMeta = this._buildCostRewardMeta(costReward);
    return {
      kind: 'chooseCards',
      player: this.playerIdx,
      title,
      sourceMeta: this._buildSourceMeta(),
      intent,
      ...(cheerSourcePos ? { cheerSourcePos } : {}),
      ...(cheerDestPos ? { cheerDestPos } : {}),
      ...(cheerTargetPositions ? { cheerTargetPositions } : {}),
      ...(discardForArchiveBloom ? { discardForArchiveBloom: true } : {}),
      ...(side ? { side } : {}),
      ...rewardMeta,
      deckSearch: isDeckSearch,
      min: lo,
      max: hi,
      distinctBy: distinctBy || null,
      validateSelection: typeof validateSelection === 'function' ? validateSelection : null,
      allowEmpty: effAllowEmpty,
      skipLabel: skipLabel || (isDeckSearch ? '見つからなかったことにする' : '選ばない'),
      displayCards: displayCards.filter((c) => !cards.includes(c)),
      buildOptions: () => cards.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
    };
  }

  /**
   * カードの並び順をプレイヤーに決めさせるフロー（「好きな順でデッキの下に戻す」等）。
   * 1枚ずつ「次に置くカード」を選ぶ。「この順のまま」も選べる。
   * 使い方: const ordered = yield* ctx.orderCardsFlow(cards, 'デッキの下に戻す順番');
   */
  *orderCardsFlow(cards, title) {
    const remaining = [...cards];
    const ordered = [];
    while (remaining.length > 1) {
      const picked = yield this.chooseCard({
        cards: remaining,
        title: `${title}: ${ordered.length + 1}番目（上側）に置くカードを選択`,
        optional: true,
        skipLabel: 'この順のまま戻す',
      });
      if (!picked) break;
      ordered.push(picked);
      remaining.splice(remaining.indexOf(picked), 1);
    }
    ordered.push(...remaining);
    return ordered;
  }

  /** 自分/相手のホロメンを1人選ぶ（filter適用後）。optional 可 */
  chooseHolomem({
    side = 'self',
    filter = null,
    title,
    optional = false,
    intent = undefined,
    specialAmount = undefined,
    noLifeOnDown = undefined,
    sourceHolomem = undefined,
    sourceCard = undefined,
  }) {
    const entries = this.holomems(side, filter);
    const resolvedIntent = intent || (side === 'opp' ? 'damage' : 'benefit');
    const srcH = sourceHolomem !== undefined ? sourceHolomem : this.sourceHolomem;
    const srcC = sourceCard !== undefined ? sourceCard : this.sourceCard;
    const sourceIsOshi = !srcH && !!srcC && srcC === this.player.oshi;
    const sourceHolomemUid = srcH?.uid ?? null;
    let sourceHolomemPos = null;
    if (srcH) {
      for (const pos of this.engine._stagePositions(this.player)) {
        if (this.engine._holomemAt(this.player, pos) === srcH) { sourceHolomemPos = pos; break; }
      }
    }
    let effSpecialAmount;
    let specialAmountByPos;
    if (typeof specialAmount === 'function') {
      specialAmountByPos = {};
      for (const e of entries) {
        const key = `${e.pos.zone}:${e.pos.index ?? 0}`;
        specialAmountByPos[key] = Number(specialAmount(e)) || 0;
      }
    } else if (specialAmount != null) {
      effSpecialAmount = Number(specialAmount) || 0;
    }
    let pendingArtDmg;
    let pendingArtTargetPos;
    if (resolvedIntent === 'specialDamage' && this.artObj && this.artTarget && this.artTargetPos) {
      try {
        const targetColor = this.artTarget.stack?.[0]?.color;
        pendingArtDmg = this.engine._artEffectiveDamage(
          srcH || this.sourceHolomem,
          this.artObj,
          this.playerIdx,
          targetColor,
          this.artTarget,
        );
        pendingArtTargetPos = { zone: this.artTargetPos.zone, index: this.artTargetPos.index ?? 0 };
      } catch {
        pendingArtDmg = undefined;
        pendingArtTargetPos = undefined;
      }
    }
    return {
      kind: 'chooseHolomem',
      player: this.playerIdx,
      sourceNumber: srcC?.number ?? this.sourceCard?.number ?? null,
      title,
      sourceMeta: this._buildSourceMeta({ card: srcC }),
      // AI用の意図ヒント: 'damage'(相手を狙う=倒しやすい個体) / 'specialDamage'(特殊ダメージ実効値) / 'benefit'(自分への利益=主力)
      //  / 'sacrifice'|'returnToDeck'(自分を失う=価値の低い個体)。未指定なら相手=damage・自分=benefit。
      intent: resolvedIntent,
      ...(effSpecialAmount !== undefined ? { specialAmount: effSpecialAmount } : {}),
      ...(specialAmountByPos ? { specialAmountByPos } : {}),
      ...(noLifeOnDown != null ? { noLifeOnDown: !!noLifeOnDown } : {}),
      ...(sourceHolomemUid != null ? { sourceHolomemUid } : {}),
      ...(sourceHolomemPos ? { sourceHolomemPos } : {}),
      ...(sourceIsOshi ? { sourceIsOshi: true } : {}),
      ...(pendingArtDmg != null ? { pendingArtDmg } : {}),
      ...(pendingArtTargetPos ? { pendingArtTargetPos } : {}),
      buildOptions: () => [
        ...entries.map((e, i) => ({
          id: `mem_${e.pos.zone}_${e.pos.index}`,
          label: `${e.top.name}（${e.pos.zone === 'center' ? 'センター' : e.pos.zone === 'collab' ? 'コラボ' : 'バック'}${side === 'opp' ? '/相手' : ''}）`,
          value: e,
          pos: e.pos,
          side,
        })),
        ...(optional ? [{ id: 'skip', label: '選ばない', value: null }] : []),
      ],
    };
  }

  /** はい/いいえ の確認（任意効果「～できる」用） */
  confirm(title, yesLabel = '発動する', noLabel = '発動しない', opts = {}) {
    const extra = {};
    if (opts && typeof opts === 'object') {
      const { sourceHolomem, ...rest } = opts;
      Object.assign(extra, rest);
      const srcH = sourceHolomem !== undefined ? sourceHolomem : ((opts.intent === 'optionalCheerCost' || opts.costReward || opts.condMet !== undefined) ? this.sourceHolomem : null);
      if (srcH) {
        if (srcH.uid != null) extra.sourceHolomemUid = srcH.uid;
        for (const pos of this.engine._stagePositions(this.player)) {
          if (this.engine._holomemAt(this.player, pos) === srcH) { extra.sourceHolomemPos = pos; break; }
        }
      }
      if ((opts.intent === 'optionalCheerCost' || opts.costReward || opts.condMet !== undefined) && this.artObj && this.artTarget && this.artTargetPos) {
        try {
          const targetColor = this.artTarget.stack?.[0]?.color;
          extra.pendingArtDmg = this.engine._artEffectiveDamage(
            srcH || this.sourceHolomem,
            this.artObj,
            this.playerIdx,
            targetColor,
            this.artTarget,
          );
          extra.pendingArtTargetPos = { zone: this.artTargetPos.zone, index: this.artTargetPos.index ?? 0 };
        } catch { /* ignore */ }
      }
    }
    return {
      kind: 'confirm',
      player: this.playerIdx,
      // AI が発生源カードの ai.confirmValue を引けるよう発生源カード番号を載せる（任意効果の発動可否判断用）
      sourceNumber: extra.sourceNumber ?? this.sourceCard?.number,
      title,
      sourceMeta: this._buildSourceMeta(),
      // デフォルトラベル（発動する/発動しない）= 任意効果の「発動するか」ゲート。
      // 設定「任意効果の発動確認」がOFFのとき、エンジンが確認を出さず自動で発動(true)する対象。
      // 中途の選択（独自ラベルの confirm。例「振る/振らない」）は対象外で常に確認する。
      activation: yesLabel === '発動する' && noLabel === '発動しない',
      ...extra,
      buildOptions: () => [
        { id: 'yes', label: yesLabel, value: true },
        { id: 'no', label: noLabel, value: false },
      ],
    };
  }

  /**
   * 整数値を選ばせる汎用プロンプト（可変コスト payX・枚数宣言等）。
   * 既存の confirm ループと並行して利用可能。
   */
  chooseNumber({ min = 0, max = 1, title = '数値を選択', intent = 'number', ...extra } = {}) {
    const lo = Math.floor(Number(min) || 0);
    const hi = Math.max(lo, Math.floor(Number(max) || lo));
    const vals = [];
    for (let n = lo; n <= hi; n++) vals.push(n);
    return {
      kind: 'chooseNumber',
      player: this.playerIdx,
      sourceNumber: extra.sourceNumber ?? this.sourceCard?.number,
      title,
      sourceMeta: this._buildSourceMeta(),
      intent,
      min: lo,
      max: hi,
      ...extra,
      buildOptions: () => vals.map((n) => ({ id: `num_${n}`, label: String(n), value: n })),
    };
  }

  // ============ 基本操作（同期） ============

  /** デッキからN枚引く (5.7)。opts.side: 'self'|'opp'|'both' */
  draw(n, opts = {}) {
    return actions.drawCards(this, n, opts);
  }

  /**
   * 6.2.1.12.1: ゲーム開始前能力で誘発した自動能力を最初の手札ステップ開始CT (7.3.1) に待機させる。
   */
  queueGameStartTrigger(run, label = '') {
    const s = this.engine.state;
    (s.pendingGameStartTriggers || (s.pendingGameStartTriggers = [])).push({
      ownerIdx: this.playerIdx,
      sourceCard: this.sourceCard || this.player.oshi,
      run,
      label,
    });
  }

  /**
   * サイコロを1個振る (5.24)。ジェネレータ（呼び出しは `yield* ctx.rollDice()`）。
   * 5.24.4 の公式順序: 振る → 振り直し効果（onDiceRollReact / onDiceRollOshiSkill）→
   * 出目を特定値にする効果（diceFixed / isSetValue な onDiceRollReact）→ 倍化（diceDouble）。
   * rollDiceMany() 内ではバッチ振り直し後にまとめて確定するため _deferDiceFinalize 中は生目＋単発振り直しまで返す。
   */
  *rollDice() {
    // このターンに自分が能力で振ったサイコロの回数を共通カウント（エンドステップで自動消滅）。
    // 「このターンに自分が能力でサイコロを振った回数」を参照する効果が全カードぶんを数えられる (hBP04-059)
    this.engine.state.modifiers.push({
      duration: 'turn', kind: 'abilityDiceRoll', ownerIdx: this.playerIdx,
    });
    // 5.24.4: ここでは diceFixed をまだ適用せず、振り直し完了後に _finalizeDiceValue で適用する
    let value = this.engine._rollDieFor(this.playerIdx, this._diceBatchSize, {
      applyFixed: false,
      sourceCard: this.sourceCard,
      sourceHolomem: this.sourceHolomem,
    });
    this.log(`🎲 サイコロ: ${value}`);
    // 5.24.3: 振り直し効果（isSetValue ではない onDiceRollReact / onDiceRollOshiSkill）を先に実行
    value = yield* this._offerDiceReact(value, { phase: 'reroll' });
    if (this._deferDiceFinalize) return value;
    return yield* this._finalizeDiceValue(value);
  }

  /**
   * 5.24.4: すべての振り直し完了後に出目固定 (diceFixed) → 目変更反応 (isSetValue) → 倍化 (diceDouble) を適用する。
   */
  *_finalizeDiceValue(value) {
    const fixedVal = this.engine._applyDiceFixed(this.playerIdx, value, this._diceBatchSize, {
      sourceCard: this.sourceCard,
      sourceHolomem: this.sourceHolomem,
    });
    if (fixedVal !== value) {
      this.log(`🎲 サイコロ: ${value} → ${fixedVal} として扱う（diceFixed）`);
      value = fixedVal;
    }
    value = yield* this._offerDiceReact(value, { phase: 'setValue' });
    // 「目を倍として扱う」継続効果 (kind:'diceDouble')。発生源カード（推し含む）が match に合致したら倍化する (hBP08-045)
    const rollerCard = this.sourceCard || (this.sourceHolomem && this.sourceHolomem.stack[0]) || null;
    const dbl = this.engine.state.modifiers.find(
      (m) => m.kind === 'diceDouble' && m.ownerIdx === this.playerIdx
        && (m.fromTurn == null || this.state.turn >= m.fromTurn)
        && (!m.match || m.match(rollerCard)));
    if (dbl) {
      this.log(`🎲 サイコロ: ${value} → ${value * 2} として扱う（${dbl.description || '倍化'}）`);
      value *= 2;
    }
    return value;
  }

  /**
   * サイコロを「1度に n 個」振る (5.24)。各目の配列を返す。ジェネレータ（`const xs = yield* ctx.rollDiceMany(3)`）。
   * 振っている間 this._diceBatchSize=n を立て、「1度にちょうど N 個振る時」限定の継続効果
   * （diceFixed の batchOf。hBP04-005「1度に3回振る時、目をすべて5として扱う」）を一致させる。
   * 5.24.4 により、バッチ振り直し（batchReroll）完了後にまとめて出目固定・目変更・倍化を適用する。
   */
  *rollDiceMany(n) {
    let results = [];
    const prevBatch = this._diceBatchSize;
    const prevDefer = this._deferDiceFinalize;
    this._diceBatchSize = n;
    this._deferDiceFinalize = true;
    try {
      for (let i = 0; i < n; i++) results.push(yield* this.rollDice());
      // 多個振り(n>1)のときだけ、「結果をすべて無くして振り直す」型の割り込み（野うさぎ同盟 hBP01-123 等）を
      // バッチ単位で提示する。使ったらファンをアーカイブし、n個まとめて振り直す（Q229）。
      // ※1個振り(n<=1)では _offerDiceReact 側で従来どおり処理されるため、ここでは出さない（挙動不変）。
      if (n > 1) {
        const eng = this.engine;
        let rerolled = true;
        while (rerolled) {
          rerolled = false;
          for (const h of eng._stageHolomems(this.player)) {
            for (const att of [...h.attachments]) {
              const r = eng.registry.get(att.number)?.onDiceRollReact;
              if (!r || !r.batchReroll) continue;
              const info = { ownerIdx: this.playerIdx, roller: this.sourceHolomem, rollerCard: this.sourceCard, values: results, fanCard: att, fanHolomem: h };
              if (r.canUse && !r.canUse(eng, info)) continue;
              const use = yield {
                kind: 'confirm', player: this.playerIdx, title: r.title,
                buildOptions: () => [
                  { id: 'yes', label: r.yesLabel || '使う', value: true },
                  { id: 'no', label: '使わない', value: false },
                ],
              };
              if (!use) continue;
              const ai = h.attachments.indexOf(att);
              if (ai !== -1) { h.attachments.splice(ai, 1); this.player.archive.push(att); }
              this.log(`${att.name}: サイコロの結果をすべて無くして振り直す`);
              results = [];
              for (let i = 0; i < n; i++) results.push(yield* this.rollDice());
              rerolled = true;
              break;
            }
            if (rerolled) break;
          }
        }
      }
      // 5.24.4: バッチ内の全振り直し完了後に、出目固定 (diceFixed)・目変更反応・倍化を各目へ適用
      for (let i = 0; i < results.length; i++) {
        results[i] = yield* this._finalizeDiceValue(results[i]);
      }
    } finally {
      this._diceBatchSize = prevBatch; // 入れ子・例外時も元に戻す
      this._deferDiceFinalize = prevDefer;
    }
    return results;
  }

  /** このターンに自分（コントローラー）が能力で振ったサイコロの回数（全カードの能力ぶんを合算） */
  abilityDiceCountThisTurn() {
    return this.engine.state.modifiers.filter(
      (m) => m.kind === 'abilityDiceRoll' && m.ownerIdx === this.playerIdx).length;
  }

  /**
   * 「このターンが終了する時、…する」遅延効果を予約する (7.7.3)。
   * run はジェネレータ関数 *run(ctx)（プレイヤー選択も可）。エンドステップでコントローラー所有ぶんが順に実行される。
   * 例: hBP08-007 SP「このターンが終了する時、自分のステージのエール3枚をアーカイブする」。
   */
  scheduleEndOfTurn(run, label = '') {
    const s = this.engine.state;
    (s.endOfTurnEffects || (s.endOfTurnEffects = [])).push({
      ownerIdx: this.playerIdx, run, label,
    });
  }

  /**
   * ダイス割り込み（自分のステージの装着カードの onDiceRollReact / onDiceRollOshiSkill）を提示する。
   * phase: 'reroll'（5.24.3 振り直し）| 'setValue'（5.24.4 目を特定値にする）| 'all'
   */
  *_offerDiceReact(value, { phase = 'all' } = {}) {
    const eng = this.engine;
    for (const h of eng._stageHolomems(this.player)) {
      for (const att of [...h.attachments]) { // apply で外れても走査が崩れないようスナップショット
        const r = eng.registry.get(att.number)?.onDiceRollReact;
        if (!r) continue;
        const isSet = !!r.isSetValue;
        if (phase === 'reroll' && isSet) continue;
        if (phase === 'setValue' && !isSet) continue;
        // 「結果をすべて無くして振り直す」型(batchReroll)は、多個振りバッチ中はバッチ単位で処理する（rollDiceMany）。
        // 単発ロール（バッチでない／1個振り）では従来どおりここで1個を振り直す（挙動不変。Q229）。
        if (r.batchReroll && this._diceBatchSize > 1) continue;
        // roller=振っているホロメン（推しスキルの場合は null）/ rollerCard=振っている能力の発生源カード（推し含む）
        const info = { ownerIdx: this.playerIdx, roller: this.sourceHolomem, rollerCard: this.sourceCard, value, fanCard: att, fanHolomem: h };
        if (r.canUse && !r.canUse(eng, info)) continue;
        const use = yield {
          kind: 'confirm', player: this.playerIdx, title: r.title,
          buildOptions: () => [
            { id: 'yes', label: r.yesLabel || '使う', value: true },
            { id: 'no', label: '使わない', value: false },
          ],
        };
        if (use) value = r.apply(eng, { ...info, value });
      }
    }
    // 自分の推しスキルによるダイス割り込み（「自分の〈X〉がサイコロを振った時：振り直す」hBP02-005 等）
    const oshiDef = eng.registry.get(this.player.oshi.number)?.onDiceRollOshiSkill;
    if (oshiDef) {
      const isSet = !!oshiDef.isSetValue;
      if ((phase === 'reroll' && isSet) || (phase === 'setValue' && !isSet)) return value;
      const me = this.player;
      const used = oshiDef.sp ? me.usedSpOshiSkillThisGame : (me.usedOshiSkillThisTurn >= this.engine._oshiSkillCap(this.playerIdx));
      const info = { ownerIdx: this.playerIdx, roller: this.sourceHolomem, rollerCard: this.sourceCard, value };
      if (!used && me.holoPower.length >= oshiDef.cost && (!oshiDef.canUse || oshiDef.canUse(eng, this.playerIdx, info))) {
        const use = yield {
          kind: 'confirm', player: this.playerIdx,
          sourceNumber: me.oshi?.number ?? null,
          intent: 'oshiSkillConfirm',
          oshiSkillKey: 'onDiceRollOshiSkill',
          oshiSkillCost: oshiDef.cost ?? 0,
          isSpOshiSkill: !!oshiDef.sp,
          title: oshiDef.title || '推しスキルを使いますか？（サイコロ）',
          buildOptions: () => [
            { id: 'yes', label: `${oshiDef.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${oshiDef.cost}）`, value: true },
            { id: 'no', label: '使わない', value: false },
          ],
        };
        if (use) {
          const popped = archiveHoloPower(me, oshiDef.cost);
          if (popped.length) eng._enqueueOnArchivedFromHoloPower?.(this.playerIdx, popped);
          if (oshiDef.sp) eng._markSpOshiSkillUsed(me, oshiDef.title || ''); else me.usedOshiSkillThisTurn += 1;
          eng.pushFxEvent?.(oshiDef.sp ? 'spOshiSkill' : 'oshiSkill', {
            ownerIdx: this.playerIdx,
            cardNumber: me.oshi?.number ?? null,
            cardName: me.oshi?.name ?? '',
            skillName: oshiDef.title || (oshiDef.sp ? 'SP推しスキル' : '推しスキル'),
            cost: oshiDef.cost ?? 0,
          });
          value = oshiDef.apply(eng, this.playerIdx, { ...info, value });
        }
      }
    }
    return value;
  }

  /**
   * アーツの解決中にダメージ修正を積む（「サイコロを振れる：偶数の時、このアーツ+20」等）。
   * エンジンがアーツのダメージ計算時に artBonus を加算する。
   */
  addArtBonus(n, reason = '') {
    this.artBonus = (this.artBonus || 0) + n;
    if (n !== 0) this.log(`アーツ${n > 0 ? '+' : ''}${n}${reason ? `（${reason}）` : ''}`);
  }

  /** sourceHolomem のステージ位置 {zone,index} を返す（ステージ外なら null）。起動型能力の位置限定判定に使う */
  sourceHolomemPos() {
    if (!this.sourceHolomem) return null;
    for (const pos of this.engine._stagePositions(this.player)) {
      if (this.engine._holomemAt(this.player, pos) === this.sourceHolomem) return pos;
    }
    return null;
  }

  /**
   * 相手に、相手のステージのホロメンを選ばせる決定ポイント（「相手は自身のバックホロメン1人を選ぶ」等）。
   * 決定ポイントの所有者は相手プレイヤーになる（request.player = 相手）。戻り値は選ばれたエントリ {pos, holomem, top}。
   * 強制選択（「選ばない」なし）。候補が無ければ null で再開される。
   */
  opponentChoosesHolomem({ filter = null, title, intent = 'sacrifice' }) {
    const oppIdx = 1 - this.playerIdx;
    const opp = this.opponent;
    const entries = [];
    for (const pos of this.engine._stagePositions(opp)) {
      const holomem = this.engine._holomemAt(opp, pos);
      const top = holomem.stack[0];
      if (!filter || filter({ pos, holomem, top })) entries.push({ pos, holomem, top });
    }
    return {
      kind: 'chooseHolomem',
      player: oppIdx,
      title,
      sourceMeta: this._buildSourceMeta(),
      // AI用の意図ヒント。相手への強制選択は多くが不利益（引きずり出し・移動等）なので、
      // 既定は 'sacrifice'（=選択者は自分の価値の低い個体を差し出す）。利益になる効果は呼び出し側で上書きする。
      intent,
      buildOptions: () => entries.map((e) => ({
        id: `mem_${e.pos.zone}_${e.pos.index}`,
        label: `${e.top.name}（${e.pos.zone === 'center' ? 'センター' : e.pos.zone === 'collab' ? 'コラボ' : 'バック'}）`,
        value: e, pos: e.pos, side: 'self',
      })),
    };
  }

  /**
   * ホロメンを持ち主のコラボポジションへ移動する（バックから。コラボ扱いではない＝onCollab等は誘発しない）。
   * 相手のバックをコラボに上げさせる効果（凸待ち等）に使う。5.29 cannotMoveFrontline も検査。
   */
  moveToCollabOwner(holomem) {
    const ownerIdx = this.state.players.findIndex((p) => p.back.includes(holomem));
    if (ownerIdx < 0) return false;
    const owner = this.state.players[ownerIdx];
    if (owner.collab) return false;
    if (isFrontlineMoveBlocked(this.state, holomem, ownerIdx)) {
      this.log(`${holomem.stack[0].name} は移動できない`);
      return false;
    }
    const i = owner.back.indexOf(holomem);
    owner.back.splice(i, 1);
    owner.collab = holomem;
    this.log(`${holomem.stack[0].name} をコラボポジションへ移動（コラボとしては扱わない）`);
    if (ownerIdx === this.state.turnPlayer) {
      const moveTrig = this.engine.registry.get(holomem.stack[0].number)?.triggers?.onMoveToCollab;
      if (moveTrig) {
        this.engine._enqueueTrigger({
          ownerIdx,
          run: moveTrig,
          label: `${holomem.stack[0].name}: コラボポジション移動時`,
          opts: { playerIdx: ownerIdx, sourceCard: holomem.stack[0], sourceHolomem: holomem, effectCategory: 'trigger', effectTitle: 'コラボポジション移動時' },
        });
      }
    }
    return true;
  }

  /**
   * ホロメンの実効バトンタッチコスト（基礎 batonTouch ＋ 軽減/増加アウラ・ターン修正）を色配列で返す。
   * 「相手のセンターのバトンタッチに必要な無色がN以上なら」等の条件判定に使う（hBP08-052/053 等）。
   */
  effectiveBatonCost(holomem) {
    const ownerIdx = this.engine.state.players.findIndex((p) => this.engine._stageHolomems(p).includes(holomem));
    if (ownerIdx < 0) return [];
    return this.engine._effectiveBatonCost(holomem, holomem.stack[0].batonTouch || [], ownerIdx);
  }

  /** 実効バトンタッチコストのうち指定色の個数（省略時は無色） */
  batonCostCount(holomem, color = '無色') {
    return this.effectiveBatonCost(holomem).filter((c) => c === color).length;
  }

  /** お休み状態のホロメンをアクティブにする (4.3.2) */
  setActive(holomem) {
    if (holomem.rested) {
      holomem.rested = false;
      this.log(`${holomem.stack[0].name} をアクティブにした`);
    }
  }

  /** ホロメンをバックポジションへ移動する（センター/コラボから。5.29 cannotMoveFrontline 共通検査） */
  moveToBack(holomem, opts = {}) {
    const p = this.player;
    if (this.engine._stageCount(p) > 6) return false; // 念のため
    if (p.center !== holomem && p.collab !== holomem) return false; // 既にバック等
    if (isFrontlineMoveBlocked(this.state, holomem, this.playerIdx)) {
      this.log(`${holomem.stack[0].name} は前衛から移動できない`);
      return false;
    }
    if (p.center === holomem) p.center = null;
    else if (p.collab === holomem) p.collab = null;
    p.back.push(holomem);
    if (opts.rested) holomem.rested = true;
    if (opts.skipNextReset) holomem.skipNextReset = true;
    this.log(`${holomem.stack[0].name} をバックポジションへ移動`);
    return true;
  }

  /**
   * 任意の持ち主のホロメンをバックへ移動し、お休みにして「次のリセットステップで非アクティブ」にする (hBP06-088)。
   * 5.29 cannotMoveFrontline 共通検査付き。
   */
  moveToBackRestedSkipReset(holomem) {
    const ownerIdx = findStageOwnerIdx(this.state, holomem);
    if (ownerIdx < 0) return false;
    const owner = this.state.players[ownerIdx];
    if ((owner.center === holomem || owner.collab === holomem) && isFrontlineMoveBlocked(this.state, holomem, ownerIdx)) {
      this.log(`${holomem.stack[0].name} は前衛から移動できない`);
      return false;
    }
    if (owner.center === holomem) owner.center = null;
    else if (owner.collab === holomem) owner.collab = null;
    if (!owner.back.includes(holomem)) owner.back.push(holomem);
    holomem.rested = true;
    holomem.skipNextReset = true;
    this.log(`${holomem.stack[0].name} をお休みさせてバックポジションへ移動（次のリセットステップで非アクティブ）`);
    return true;
  }

  /** ホロメンを効果でダウンさせる (4.4.9)。HPに関係なく次のチェックタイミングでダウン処理 */
  forceDown(targetEntry, opts = {}) {
    targetEntry.holomem.forcedDown = true;
    if (opts.noLifeOnDown) targetEntry.holomem.noLifeOnDown = true;
    this.log(`${targetEntry.top.name} をダウンさせる${opts.noLifeOnDown ? '（ライフは減らない）' : ''}`);
  }

  /** HPをすべて回復 (5.23.2) */
  healAll(holomem) {
    if (holomem.damage > 0) {
      this.log(`${holomem.stack[0].name} のHPをすべて回復（${holomem.damage}）`);
      holomem.damage = 0;
    }
  }

  /** デッキをシャッフルする (5.6) */
  shuffleDeck(opts = {}) {
    this.engine._shuffle(this.player.deck);
    this.player._deckViewedNeedsShuffle = false; // 明示シャッフルでサーチ後シャッフル保証を満たす（二重シャッフル防止）
    this.log(`${this.player.name}: デッキをシャッフル`);
    if (!opts._skipKnowledge && this.engine.state?.knowledge) {
      KnowledgeTracker.notifyShuffleDeck(this.engine.state.knowledge, {
        ownerIdx: this.playerIdx,
        deckCards: this.player.deck,
      });
    }
  }

  shuffleCheerDeck(opts = {}) {
    this.engine._shuffle(this.player.cheerDeck);
    this.log(`${this.player.name}: エールデッキをシャッフル`);
    if (!opts._skipKnowledge && this.engine.state?.knowledge) {
      KnowledgeTracker.notifyShuffleCheerDeck(this.engine.state.knowledge, {
        ownerIdx: this.playerIdx,
        cheerCards: this.player.cheerDeck,
      });
    }
  }

  /**
   * このサポート効果の解決後、このカードをアーカイブせずデッキに戻してシャッフルする (hBP07-093)。
   * support の run 内から呼ぶ。engine のサポート解決後処理がこのフラグを見て、archive のかわりに
   * deck へ戻し（最後にシャッフル）する。サポート効果以外から呼んでも効果はない。
   */
  markReturnSelfToDeck() {
    this.player._supportReturnToDeck = true;
  }

  /**
   * 能力で相手のライフを N 減らす（「相手のライフ-N」）。アーツ解決後の _checkTiming で実際のライフ処理が走る。
   * 相手に「このターン自分のライフは相手の能力で減らない」免疫（kind:'lifeImmuneOpponentAbility'）が
   * 乗っている場合は減らさない（hBP03-022）。直接 opponent.lifeDamage を加算するかわりに必ずこれを使う。
   */
  reduceOpponentLife(n = 1) {
    const oppIdx = 1 - this.playerIdx;
    const immune = this.engine.state.modifiers.some(
      (m) => m.kind === 'lifeImmuneOpponentAbility' && m.ownerIdx === oppIdx
        && (m.fromTurn == null || this.state.turn >= m.fromTurn));
    if (immune) {
      this.log(`${this.opponent.name}: ライフは相手の能力で減らない（免疫）`);
      return;
    }
    this.opponent.lifeDamage += n;
  }

  /** デッキ内の条件一致カード一覧（非公開領域なので「見つからない」選択も保証される）。
   *  戻り配列に _fromDeck タグを付け、chooseCard がデッキサーチと判定できるようにする（デッキ全体を確認枠に表示）。 */
  deckCards(filter) {
    const arr = this.player.deck.filter(filter);
    Object.defineProperty(arr, '_fromDeck', { value: true, enumerable: false });
    return arr;
  }

  /** デッキから特定カードを取り除く（移動前処理） */
  removeFromDeck(card) {
    const i = this.player.deck.indexOf(card);
    if (i !== -1) this.player.deck.splice(i, 1);
  }

  /**
   * 「このターンに自分のデッキからアーカイブした枚数」を加算する（hBP08-020「挑戦のまなざし」等が参照）。
   * デッキ→アーカイブの移動を行ったカードが、移動枚数ぶん呼ぶ（カウント専用＝既存の移動処理は変えない）。
   * カウンタは player.deckArchivedThisTurn でターン開始時に0へリセットされる。
   */
  recordDeckArchive(n = 1) {
    if (n > 0) this.player.deckArchivedThisTurn = (this.player.deckArchivedThisTurn || 0) + n;
  }

  /** このターンに自分のデッキからアーカイブした枚数 */
  deckArchivedCountThisTurn() {
    return this.player.deckArchivedThisTurn || 0;
  }

  removeFromHand(card) {
    const i = this.player.hand.indexOf(card);
    if (i !== -1) this.player.hand.splice(i, 1);
  }

  /**
   * 手札のカード1枚を「ホロメンの能力で」アーカイブする（発生源 ctx.sourceHolomem に紐づく）。ジェネレータ。
   * アーカイブ後、発生源ホロメンの装着カードの onHostHandArchived フックを発火する
   * （「このツールが付いているホロメンの能力で手札をアーカイブした時」hBP05-083）。
   * 単純な手札アーカイブとの違いは“発生源ホロメンの能力による”誘発が走る点のみ。
   */
  *archiveHandCard(card) {
    // 推しスキルによる「手札アーカイブのコスト置換」（hBP01-005 女幹部の采配: 赤ホロメンの能力での
    // 手札アーカイブ1枚につき、ホロパワー1枚をかわりにアーカイブできる）。置換されたら手札カードは残す。
    const oshiDef = this.engine.registry.get(this.player.oshi?.number);
    if (oshiDef?.handArchiveCostReplace) {
      const replaced = yield* oshiDef.handArchiveCostReplace(this, this.sourceHolomem, card);
      if (replaced) return; // ホロパワーで代替済み（手札カードはアーカイブしない）
    }
    this.removeFromHand(card);
    this.player.archive.push(card);
    this.log(`${this.player.name}: ${card.name} を手札からアーカイブ`);
    if (card.kind === 'support') this.engine._enqueueSupportArchived?.(this.playerIdx, card);
    if (this.engine.state?.knowledge) {
      KnowledgeTracker.notifyHandArchived(this.engine.state.knowledge, {
        ownerIdx: this.playerIdx,
        card,
        oppHandLength: this.player.hand.length,
      });
    }
    // 発生源ホロメンの能力で手札をアーカイブした時の誘発（hBP05-083 ネリッサの杖）
    const host = this.sourceHolomem;
    if (host) {
      for (const att of [...host.attachments]) {
        const hook = this.engine.registry.get(att.number)?.attached?.onHostHandArchived;
        if (hook) yield* hook(this, host, att);
      }
    }
  }

  /** カードを手札に加える（公開ログ付き）。公開中(revealed)にあれば取り除く */
  addToHand(card, { reveal = true } = {}) {
    this._unreveal(card);
    this.player.hand.push(card);
    if (reveal) this.log(`${this.player.name}: ${card.name} を公開し手札に加えた`);
  }

  /**
   * デッキの上からN枚を見る。
   * 見ている間は解決領域（revealed）に置く（カードがどの領域にも属さない瞬間を作らない）。
   * 使い終わったら deckToBottom / addToHand 等で必ず移動させること。
   */
  lookTopDeck(n, opts = {}) {
    const useRevealBonus = opts.useRevealBonus !== false;
    const bonus = useRevealBonus
      ? (this.engine?._oshiStage?.(this.playerIdx)?.revealCountBonus?.(this, {
        sourceCard: this.sourceCard,
        sourceHolomem: this.sourceHolomem,
      }) || 0)
      : 0;
    const effN = Math.max(0, n + bonus);
    const cards = this.player.deck.splice(0, Math.min(effN, this.player.deck.length));
    this.player.revealed.push(...cards);
    this.log(`${this.player.name}: デッキの上から${cards.length}枚を見る${bonus > 0 ? `（公開枚数+${bonus}）` : ''}`);
    return cards;
  }

  /** カードをデッキの下に戻す（公開中にあれば取り除く） */
  deckToBottom(cards) {
    for (const c of cards) this._unreveal(c);
    this.player.deck.push(...cards);
  }

  /** カードをデッキの上に戻す（公開中にあれば取り除く。先頭の順は cards の順） */
  deckToTop(cards) {
    for (const c of cards) this._unreveal(c);
    this.player.deck.unshift(...cards);
  }

  /**
   * ホロメンを能力でステージからデッキに戻す（はあと推しスキル等）。
   * 付いているエール/サポートはアーカイブへ、本体スタックはデッキの上/下へ。
   * 「ホロメンが能力でデッキに戻った時」の誘発（推しステージスキル onReturnedToDeck＋ホロメンの
   * triggers.onReturnedToDeck）を発火する。ジェネレータ（呼び出しは `yield* ctx.returnHolomemToDeck(...)`）。
   * 戻したカードの配列（スタック）を返す。
   */
  *returnHolomemToDeck(holomem, { bottom = true } = {}) {
    const owner = this.state.players.find((p) => this.engine._stageHolomems(p).includes(holomem));
    if (!owner) return [];
    const ownerIdx = this.state.players.indexOf(owner);
    if (holomem.cheers.length || holomem.attachments.length) {
      owner.archive.push(...holomem.cheers, ...holomem.attachments);
      holomem.cheers = [];
      holomem.attachments = [];
    }
    if (owner.center === holomem) owner.center = null;
    else if (owner.collab === holomem) owner.collab = null;
    else { const i = owner.back.indexOf(holomem); if (i >= 0) owner.back.splice(i, 1); }
    const returned = [...holomem.stack];
    for (const c of returned) this._unreveal(c);
    if (bottom) owner.deck.push(...returned);
    else owner.deck.unshift(...returned);
    owner.holomemReturnedToDeckThisTurn = true; // 「このターンに自分のホロメンがステージからデッキに戻った」記録（hBP07-042）
    this.log(`${returned[0]?.name} をデッキの${bottom ? '下' : '上'}に戻した`);
    // 推しステージスキル onReturnedToDeck（[ターンに1回]の任意発動など確認を伴える＝ジェネレータ可）。
    // シグネチャは (ctx, returnedCards)。ジェネレータを返した場合のみ yield* で駆動する。
    const stageSkill = this.engine.registry.get(owner.oshi?.number)?.oshiStageSkill;
    if (stageSkill?.onReturnedToDeck) {
      const sctx = new EffectContext(this.engine, ownerIdx, {
        sourceCard: owner.oshi,
        returnedToDeckInfo: { cards: returned },
        effectCategory: 'oshiStage',
        effectTitle: '推しステージスキル（デッキに戻った時）',
      });
      const res = stageSkill.onReturnedToDeck(sctx, returned);
      if (res && typeof res.next === 'function') yield* res;
    }
    // ホロメンレベルの「（自分のホロメンが）デッキに戻った時」傍観トリガー（選択を伴える）。hBP07-039
    for (const wh of this.engine._stageHolomems(owner)) {
      const t = this.engine.registry.get(wh.stack[0].number)?.triggers?.onReturnedToDeck;
      if (t) yield* t(new EffectContext(this.engine, ownerIdx, {
        sourceCard: wh.stack[0],
        sourceHolomem: wh,
        returnedToDeckInfo: { cards: returned },
        effectCategory: 'gift',
        effectTitle: 'デッキに戻った時',
      }));
    }
    return returned;
  }

  _unreveal(card) {
    const i = this.player.revealed.indexOf(card);
    if (i !== -1) this.player.revealed.splice(i, 1);
  }

  /** 手札を全てデッキに戻す（シャッフルは別途） */
  returnHandToDeck() {
    const n = this.player.hand.length;
    this.player.deck.push(...this.player.hand);
    this.player.hand = [];
    this.log(`${this.player.name}: 手札${n}枚をデッキに戻した`);
  }

  /** ホロメンをバックに出す（ステージ上限チェック付き） */
  putToBack(card) {
    if (this.engine._stageCount(this.player) >= 6) return false;
    this.player.back.push(this.engine._createHolomem(card, this.state.turn));
    this.log(`${this.player.name}: ${card.name} をステージに出した`);
    return true;
  }

  /**
   * ホロメンをバックに出し、「ステージに出た時」の onEnter トリガー（hSD13-014「正義の旋律」等）を誘発する。
   * ジェネレータ（`const placed = yield* ctx.putToBackWithTrigger(card)`）。出せなければ null、出せたら出したホロメンを返す。
   * デッキ/アーカイブからの展開（手札の place 以外）でも onEnter を発火させたい時に使う (Q575)。
   */
  *putToBackWithTrigger(card) {
    if (!this.putToBack(card)) return null;
    const placed = this.player.back[this.player.back.length - 1];
    const enteredInfo = { holomem: placed, card };
    for (const wh of this.engine._stageHolomems(this.player)) {
      const et = this.engine.registry.get(wh.stack[0].number)?.triggers?.onEnter;
      if (et) {
        const fn = typeof et === 'function' ? et : et.run;
        if (fn) {
          const res = fn(new EffectContext(this.engine, this.playerIdx, {
            sourceHolomem: wh,
            sourceCard: wh.stack[0],
            enteredInfo,
            effectCategory: 'gift',
            effectTitle: '登場時',
          }));
          if (res && typeof res.next === 'function') yield* res;
        }
      }
    }
    return placed;
  }

  /** エールをホロメンに付ける（送る 5.21） */
  attachCheer(cheer, holomem) {
    holomem.cheers.push(cheer);
    this.log(`${holomem.stack[0].name} に ${cheer.name} を送った`);
    // 「（このホロメンに）エールが付いた時」の装着カード同期トリガー（hBP03-113 等）。
    // 効果が即時・選択不要のものに限る（attachCheer はジェネレータでないため）。
    // エンジン直処理の経路（エールステップ/ライフ処理）と同じヘルパーで発火する。
    this.engine._dispatchCheerAttached(holomem);
  }

  /** サポートカード（ファン/マスコット等）をホロメンに付ける */
  attachSupport(card, holomem) {
    holomem.attachments.push(card);
    this.log(`${holomem.stack[0].name} に ${card.name} を付けた`);
  }

  /**
   * サポートを付け、付け先カードの onAttach トリガー（「付けた時」）があれば誘発する。
   * 効果テキスト内で装着する場合（例: アーカイブの〈こよりの助手くん〉を付ける）に使う。
   * 使い方: yield* ctx.attachSupportWithTrigger(card, holomem);
   */
  *attachSupportWithTrigger(card, holomem, opts = {}) {
    const fromZone = opts.fromZone ?? 'effect';
    this.attachSupport(card, holomem);
    // ①付けたカード自身の onAttach（「付けた時」）
    const trig = this.engine.registry.get(card.number)?.triggers?.onAttach;
    if (trig) {
      yield* trig(new EffectContext(this.engine, this.playerIdx, {
        sourceCard: card,
        sourceHolomem: holomem,
        fromZone,
        effectCategory: 'attach',
        effectTitle: card.name || '装着時',
      }));
    }
    // ②付け先ホロメンの onAttached（「このホロメンに〈X〉が付いた時」hBP07-024）
    const hostTrig = this.engine.registry.get(holomem.stack[0].number)?.triggers?.onAttached;
    if (hostTrig) {
      yield* hostTrig(new EffectContext(this.engine, this.playerIdx, {
        sourceCard: card,
        sourceHolomem: holomem,
        fromZone,
        effectCategory: 'gift',
        effectTitle: '装着時',
      }));
    }
    // ③推しステージスキル onAttached（hBP09-004 カエラ）
    const oshiAtt = this.engine._oshiStage(this.playerIdx)?.onAttached;
    if (oshiAtt) {
      const sctx = new EffectContext(this.engine, this.playerIdx, {
        sourceCard: this.player.oshi,
        sourceHolomem: holomem,
        fromZone,
        effectCategory: 'oshiStage',
        effectTitle: '推しステージスキル（装着時）',
      });
      const res = oshiAtt(sctx, { host: holomem, card });
      if (res && typeof res.next === 'function') yield* res;
    }
  }

  /** エールデッキから特定カードを取り除く */
  removeFromCheerDeck(card) {
    const i = this.player.cheerDeck.indexOf(card);
    if (i !== -1) this.player.cheerDeck.splice(i, 1);
  }

  /** 効果でカードを公開した時、UIに大きく表示させる */
  flashReveal(card) {
    this.engine.flashReveal(card);
  }

  /**
   * エールデッキの上からN枚を見る。見ている間は解決領域(revealed)に置く。
   * 使い終わったら cheerDeckToBottom / sendRevealedCheer で必ず移すこと。
   */
  lookTopCheerDeck(n) {
    const cards = this.player.cheerDeck.splice(0, Math.min(n, this.player.cheerDeck.length));
    this.player.revealed.push(...cards);
    this.log(`${this.player.name}: エールデッキの上から${cards.length}枚を見る`);
    return cards;
  }

  /** 解決領域のエールをエールデッキの下に戻す */
  cheerDeckToBottom(cards) {
    for (const c of cards) this._unreveal(c);
    this.player.cheerDeck.push(...cards);
  }

  /** 解決領域のエールを公開してホロメンに送る（lookTopCheerDeck で見たエール用） */
  sendRevealedCheer(cheer, holomem) {
    this._unreveal(cheer);
    this.flashReveal(cheer);
    this.attachCheer(cheer, holomem);
  }

  /** エールデッキの上から1枚公開してホロメンに送る (5.21.2) */
  sendCheerFromCheerDeckTop(holomem, opts = {}) {
    if (opts.count != null) {
      return actions.sendCheersFromCheerDeckTop(this, holomem, opts);
    }
    if (this.player.cheerDeck.length === 0) return null;
    const cheer = this.player.cheerDeck.shift();
    this.log(`${this.player.name}: エールデッキから ${cheer.name} を公開`);
    this.flashReveal(cheer); // どのエールが出たかを画面に大きく見せる
    this.attachCheer(cheer, holomem);
    if (this.engine.state?.knowledge) {
      KnowledgeTracker.notifyObserved(this.engine.state.knowledge, {
        ownerIdx: this.playerIdx,
        cards: [cheer],
      });
    }
    return cheer;
  }

  /** アーカイブからカードを取り除く */
  removeFromArchive(card) {
    const i = this.player.archive.indexOf(card);
    if (i !== -1) this.player.archive.splice(i, 1);
  }

  /**
   * ホロメンに付いているエールを1枚アーカイブする。ジェネレータ（呼び出しは `yield* ctx.archiveCheer(...)`）。
   * opts.ability!==false（＝能力によるアーカイブ）のとき、装着カードのコスト置換
   * （`def.cheerArchiveReplace`：「アーカイブするエール1枚のかわりにこのカードをアーカイブできる」hBP03-106）を提示する。
   * バトンタッチ等のシステムコストは opts.ability=false で呼び、置換を提示しない。
   */
  *archiveCheer(holomem, cheer, opts = {}) {
    // 能力によるアーカイブ時のみ、自分のホロメンに付いた置換カードを提示。
    // ただし「このカードが付いているホロメン自身の能力」での捨て札限定 (Q357)。
    // 他のホロメンの能力（例: フブラがぼたんのエールをアーカイブ）では身代わりにできない → sourceHolomem===holomem を要求。
    if (opts.ability !== false && this.sourceHolomem === holomem
        && this.engine._stageHolomems(this.player).includes(holomem)) {
      for (const att of [...holomem.attachments]) {
        const rep = this.engine.registry.get(att.number)?.cheerArchiveReplace;
        if (!rep) continue;
        // 条件付き置換（例: おかにゃん=猫又おかゆに付いていて青エールを捨てる時のみ）。
        // canReplace 未定義なら常に提示（hBP03-106 等の無条件置換と後方互換）。
        if (rep.canReplace && !rep.canReplace(cheer, holomem, this.engine)) continue;
        const use = yield {
          kind: 'confirm', player: this.playerIdx,
          title: rep.title || `${cheer.name}のかわりに${att.name}をアーカイブする？`,
          buildOptions: () => [
            { id: 'yes', label: rep.yesLabel || `${att.name}をアーカイブ`, value: true },
            { id: 'no', label: `エール（${cheer.name}）をアーカイブ`, value: false },
          ],
        };
        if (use) {
          const ai = holomem.attachments.indexOf(att);
          if (ai !== -1) holomem.attachments.splice(ai, 1);
          this.player.archive.push(att);
          this.log(`${holomem.stack[0].name}: ${cheer.name}のかわりに${att.name}をアーカイブ`);
          return; // エールは場に残る
        }
      }
    }
    const i = holomem.cheers.indexOf(cheer);
    if (i !== -1) {
      holomem.cheers.splice(i, 1);
      this.player.archive.push(cheer);
      this.log(`${holomem.stack[0].name} の ${cheer.name} をアーカイブ`);
      // 「このターンに自分のステージのエールがアーカイブされた」記録（hBP07-088 のアーツ+30条件 等）
      this.player.cheerArchivedThisTurn = true;
      // 「自分のエールがアーカイブに置かれた時」の同期トリガー（即時・選択不要。hBP08-031 等）
      for (const sh of this.engine._stageHolomems(this.player)) {
        const fn = this.engine.registry.get(sh.stack[0].number)?.onSelfCheerArchived;
        if (fn) fn(sh, this.engine, this.playerIdx);
      }
      // 「自分の○○ホロメンの能力でエールをアーカイブした時に使える」推しスキル（コスト＋発動確認）。hBP01-008
      // ability!==false（能力による）かつ「○○ホロメンの能力で」= this.sourceHolomem を発生源として渡す。
      // [ターン1回]/[ゲーム1回]の使用済みフラグで、同一能力の複数枚アーカイブでも多重発動しない。
      if (opts.ability !== false) {
        // 「この能力で何枚アーカイブしたか」をこの効果実行(ctx)に集計する（Q802: cheerCountMultiplier の実効枚数を加算）。
        // 効果実行の完了時に枚数ぶんのSP推しスキル（onCheerArchivedBatchOshiSkill, hSD11-001）を1回だけ提示する。
        const cheerWeight = this.engine.effects?.cheerCountMultiplier
          ? (this.engine.effects.cheerCountMultiplier(holomem, this.playerIdx, cheer) || 1)
          : 1;
        this._flowGlowArchiveCount = (this._flowGlowArchiveCount || 0) + cheerWeight;
        const od = this.engine.registry.get(this.player.oshi.number)?.onCheerArchivedOshiSkill;
        if (od) {
          const p = this.player;
          const used = od.sp ? p.usedSpOshiSkillThisGame : (p.usedOshiSkillThisTurn >= this.engine._oshiSkillCap(this.playerIdx));
          const info = { source: this.sourceHolomem, cheer };
          if (!used && p.holoPower.length >= (od.cost || 0) && (!od.canUse || od.canUse(this.engine, this.playerIdx, info))) {
            const use = yield {
              kind: 'confirm', player: this.playerIdx,
              sourceNumber: p.oshi?.number ?? null,
              intent: 'oshiSkillConfirm',
              oshiSkillKey: 'onCheerArchivedOshiSkill',
              oshiSkillCost: od.cost ?? 0,
              isSpOshiSkill: !!od.sp,
              title: od.title || '推しスキルを使いますか？',
              buildOptions: () => [
                { id: 'yes', label: `${od.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${od.cost}）`, value: true },
                { id: 'no', label: '使わない', value: false },
              ],
            };
            if (use) {
              const popped = archiveHoloPower(p, od.cost || 0);
              if (popped.length) this.engine._enqueueOnArchivedFromHoloPower?.(this.playerIdx, popped);
              if (od.sp) this.engine._markSpOshiSkillUsed(p, od.title || ''); else p.usedOshiSkillThisTurn += 1;
              this.engine.pushFxEvent?.(od.sp ? 'spOshiSkill' : 'oshiSkill', {
                ownerIdx: this.playerIdx,
                cardNumber: p.oshi?.number ?? null,
                cardName: p.oshi?.name ?? '',
                skillName: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
                cost: od.cost ?? 0,
              });
              yield* od.run(new EffectContext(this.engine, this.playerIdx, {
                sourceCard: p.oshi,
                cheerArchivedInfo: info,
                effectCategory: od.sp ? 'spOshi' : 'oshi',
                effectTitle: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
              }));
            }
          }
        }
      }
    }
  }

  /** エールを別のホロメンへ付け替える (5.17.4 / 5.17.4.1 同一対象無処理) */
  moveCheer(cheer, fromHolomem, toHolomem) {
    if (fromHolomem === toHolomem) return false;
    const i = fromHolomem.cheers.indexOf(cheer);
    if (i !== -1) {
      fromHolomem.cheers.splice(i, 1);
      toHolomem.cheers.push(cheer);
      this.log(`${cheer.name} を ${toHolomem.stack[0].name} に付け替えた`);
      return true;
    }
    return false;
  }

  /** HPを回復する (5.23 / healAmountDelta 対応) */
  heal(holomem, n) {
    const ownerIdx = findStageOwnerIdx(this.state, holomem);
    const delta = this.engine.effects?.healAmountDelta
      ? this.engine.effects.healAmountDelta(holomem, this.sourceCard, ownerIdx >= 0 ? ownerIdx : this.playerIdx)
      : 0;
    const effHeal = n > 0 ? Math.max(0, n + delta) : 0;
    const before = holomem.damage;
    holomem.damage = Math.max(0, holomem.damage - effHeal);
    if (before !== holomem.damage) {
      this.log(`${holomem.stack[0].name} のHPを${before - holomem.damage}回復`);
      const eng = this.engine;
      if (ownerIdx >= 0) {
        for (const att of [...holomem.attachments]) {
          const fn = eng.registry.get(att.number)?.attached?.onHealed;
          if (fn) fn(holomem, eng, att, ownerIdx);
        }
        const selfFn = eng.registry.get(holomem.stack[0].number)?.onHealed;
        if (selfFn) selfFn(holomem, eng, ownerIdx);
      }
    }
  }

  /**
   * 特殊ダメージを与える (5.22)。ジェネレータ（呼び出しは `yield* ctx.dealSpecialDamage(...)`）。
   * opts.noLifeOnDown: 「ただし、ダウンしても相手のライフは減らない」と記載がある場合のみ true。
   * 記載がない特殊ダメージでダウンした場合、ライフは通常どおり減る。
   * 付いているファン等の特殊ダメージ修正（雪民など）は自動で加算される。
   * 相手のターン中でなくても、防御側に「受ける時」の割り込み（推しスキル/ホロメン/ファン）があれば決定ポイントを挟む。
   */
  *dealSpecialDamage(targetEntry, amount, opts = {}) {
    let total = amount;
    // 発生源が推しホロメンか（推しスキル等。sourceHolomem は存在しない）
    const sourceIsOshi = !this.sourceHolomem && !!this.sourceCard && this.sourceCard === this.player.oshi;
    // 発生源ホロメンの装着カードによる特殊ダメージ修正
    if (this.sourceHolomem) {
      total += this.engine.effects.specialDamageBonus(this.sourceHolomem, targetEntry, this.playerIdx);
    } else if (sourceIsOshi) {
      // 推し発の特殊ダメージ+N（専用アウラ auraOshiSpecialDmgPlus。hBP05-045「推しホロメンの〈猫又おかゆ〉が与える特殊+20」等）
      total += this.engine.effects.specialDamageBonusForOshi(targetEntry, this.playerIdx, this.sourceCard);
    }
    const eng = this.engine;
    const defIdx = eng.state.players.findIndex((p) => eng._stageHolomems(p).includes(targetEntry.holomem));
    // noReduce 伝播（特殊ダメージ経路 / 5.22.3–4）
    const noReduce = !!(
      opts.noReduce
      || opts.ignoreReduction
      || eng.effects?.hasNoReduceModifier?.(this.sourceHolomem || null, this.playerIdx, targetEntry.holomem, 'special')
    );
    // 10.11.2.4: 与える置換 → 受ける置換 の順で調停
    const repEvent = yield* arbitrateDamageReplacementsGen({
      engine: eng,
      target: targetEntry.holomem,
      amount: total,
      kind: 'special',
      sourceHolomem: this.sourceHolomem || null,
      sourceCard: this.sourceCard || null,
      giverIdx: this.playerIdx,
      receiverIdx: defIdx,
      noReduce,
    });
    total = repEvent.amount;
    // 受け手の「受けるダメージ」修正（damageImmune / singleHitThreshold / damageReceivedDelta）
    total = eng._applyDamageReceived(targetEntry.holomem, total, 'special', this.sourceHolomem || null, { ignoreReduction: noReduce });

    // 防御側の「ダメージを受ける時」割り込み（推しスキル/ホロメンギフト/装着ファン）。発生源の相手側のみ。
    if (defIdx >= 0 && defIdx !== this.playerIdx) {
      const responders = eng._collectDamageResponders(targetEntry.holomem, 'special', defIdx);
      for (const resp of responders) {
        const r = resp.build(total);
        if (!r) continue;
        if (noReduce && r.apply && !r.run && !r.redirect) continue;
        const use = yield {
          kind: 'confirm', player: defIdx, title: r.title,
          buildOptions: () => [
            { id: 'yes', label: r.yesLabel, value: true },
            { id: 'no', label: '使わない', value: false },
          ],
        };
        if (use) {
          if (r.run) {
            const res = yield* r.run(new EffectContext(eng, defIdx, {}));
            if (typeof res === 'number') total = Math.max(0, res);
          } else if (r.apply) {
            total = Math.max(0, r.apply(total));
          }
        }
      }
    }

    targetEntry.holomem.damage += total;
    if (total > 0) {
      const targetPlayer = defIdx >= 0 ? eng.state.players[defIdx] : null;
      const targetPos = targetPlayer
        ? (targetPlayer.center === targetEntry.holomem
          ? { zone: 'center', index: 0 }
          : targetPlayer.collab === targetEntry.holomem
            ? { zone: 'collab', index: 0 }
            : (() => {
              const bi = targetPlayer.back.indexOf(targetEntry.holomem);
              return bi >= 0 ? { zone: 'back', index: bi } : (targetEntry.pos || { zone: null, index: 0 });
            })())
        : (targetEntry.pos || { zone: null, index: 0 });
      eng.pushFxEvent?.('specialDamage', {
        targetOwnerIdx: defIdx,
        targetZone: targetPos.zone ?? null,
        targetIndex: targetPos.index ?? 0,
        amount: total,
        sourceCardNumber: this.sourceCard?.number ?? this.sourceHolomem?.stack?.[0]?.number ?? null,
      });
      eng._dispatchDamageReceivedForced(targetEntry.holomem, { dmg: total, attacker: this.sourceHolomem || null, kind: 'special' });
    }
    // 特殊ダメージを「与えた時」のトリガー（発生源=自分側、対象=相手のホロメンの時のみ）。hBP05-028/hBP06-101 等
    // 推しホロメン発（sourceIsOshi）でも発火する。info.source=null / info.sourceOshiCard=推しカード で発生源を判定できる。
    if (total > 0 && (this.sourceHolomem || sourceIsOshi) && defIdx !== this.playerIdx) {
      const info = {
        source: this.sourceHolomem || null,
        sourceOshiCard: sourceIsOshi ? this.sourceCard : null,
        target: targetEntry.holomem, amount: total,
        batchCount: opts.batchCount ?? 1,
      };
      for (const wh of eng._stageHolomems(this.player)) {
        const wt = eng.registry.get(wh.stack[0].number)?.triggers?.onSpecialDamageDealt;
        if (wt) yield* wt(new EffectContext(eng, this.playerIdx, { sourceHolomem: wh, specialDealt: info }));
      }
      for (const att of (this.sourceHolomem ? this.sourceHolomem.attachments : [])) {
        const at = eng.registry.get(att.number)?.triggers?.onSpecialDamageDealt;
        if (at) yield* at(new EffectContext(eng, this.playerIdx, { sourceHolomem: this.sourceHolomem, sourceCard: att, specialDealt: info }));
      }
      if (!opts.deferOshiSpecialDealt) {
        yield* this._offerSpecialDamageDealtOshiSkill(info);
      }
    }
    // 「ライフは減らない」は、この特殊ダメージでダウンが確定した場合のみ適用する。
    // （ダウンに至らなかった場合にフラグを残すと、後から別のダメージで倒された時まで
    //   ライフが減らなくなってしまう）
    if (targetEntry.holomem.damage >= this.engine.effectiveHp(targetEntry.holomem)) {
      if (opts.noLifeOnDown) targetEntry.holomem.noLifeOnDown = true;
      // 11.3.1.1: onOpponentDown / onSourceDown はダメージ直後に即発火せず、ダウン処理内で TP 優先実行する
      (targetEntry.holomem._downMetaList ||= []).push({
        type: 'special',
        sourceHolomem: this.sourceHolomem || null,
        sourceCard: this.sourceCard || null,
        ownerIdx: this.playerIdx,
      });
    }
    this.log(
      `${targetEntry.top.name} に特殊ダメージ${total}` +
      `${opts.noLifeOnDown ? '（ダウンしてもライフは減らない）' : ''}` +
      `（累計${targetEntry.holomem.damage}/${this.engine.effectiveHp(targetEntry.holomem)}）`
    );
  }

  /** 「相手のホロメンに特殊ダメージを与えた時に使える」推しスキル提示（Q752 バッチ対応） */
  *_offerSpecialDamageDealtOshiSkill(info) {
    const eng = this.engine;
    const od = eng.registry.get(this.player.oshi?.number)?.onSpecialDamageDealtOshiSkill;
    if (!od) return;
    const pp = this.player;
    const used = od.sp ? pp.usedSpOshiSkillThisGame : (pp.usedOshiSkillThisTurn >= eng._oshiSkillCap(this.playerIdx));
    if (!used && pp.holoPower.length >= (od.cost || 0) && (!od.canUse || od.canUse(eng, this.playerIdx, info))) {
      const use = yield {
        kind: 'confirm', player: this.playerIdx,
        sourceNumber: pp.oshi?.number ?? null,
        intent: 'oshiSkillConfirm',
        oshiSkillKey: 'onSpecialDamageDealtOshiSkill',
        oshiSkillCost: od.cost ?? 0,
        isSpOshiSkill: !!od.sp,
        title: od.title || '推しスキルを使いますか？',
        buildOptions: () => [
          { id: 'yes', label: `${od.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${od.cost}）`, value: true },
          { id: 'no', label: '使わない', value: false },
        ],
      };
      if (use) {
        const popped = archiveHoloPower(pp, od.cost || 0);
        if (popped.length) eng._enqueueOnArchivedFromHoloPower?.(this.playerIdx, popped);
        if (od.sp) eng._markSpOshiSkillUsed(pp, od.title || ''); else pp.usedOshiSkillThisTurn += 1;
        eng.pushFxEvent?.(od.sp ? 'spOshiSkill' : 'oshiSkill', {
          ownerIdx: this.playerIdx,
          cardNumber: pp.oshi?.number ?? null,
          cardName: pp.oshi?.name ?? '',
          skillName: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
          cost: od.cost ?? 0,
        });
        yield* od.run(new EffectContext(eng, this.playerIdx, {
          sourceCard: pp.oshi,
          specialDealt: info,
          effectCategory: od.sp ? 'spOshi' : 'oshi',
          effectTitle: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
        }));
      }
    }
  }

  /**
   * 「もう1回Bloom（再Bloom）」可否 (5.14.1 / 5.28.1 [ver.1.10.0])。
   * 互いの最初のターン禁止 (5.14.1.1 / Q769)・Spot/Bloom不可 (2.11.2.4)・同名(別名含む)・
   * レベル遷移・新HP>ダメージ・裏向き不可は維持し、「このターン登場済み」と「このターンBloom済み」の
   * 両方を無視して判定する (Q792, Q814)。
   */
  canReBloom(holomem, card) {
    return this.engine._canBloom(holomem, card, {
      ignorePlacedThisTurn: true,
      ignoreBloomedThisTurn: true,
      ownerIdx: this.playerIdx,
    });
  }

  /**
   * 手札のホロメンで holomem を「もう1回Bloom」する。候補選択→Bloom→ブルームエフェクト誘発まで。
   * Bloomしたら true。「このターンBloom済み不可」のみ迂回する（canReBloom）。
   */
  *reBloom(holomem, { title = 'もう1回Bloomするホロメンを選択', optional = true } = {}) {
    const candidates = this.player.hand.filter((c) => this.canReBloom(holomem, c));
    if (candidates.length === 0) return false;
    const card = yield this.chooseCard({ cards: candidates, title, optional, skipLabel: 'Bloomしない', intent: 'gain' });
    if (!card) return false;
    this.removeFromHand(card);
    holomem.stack.unshift(card);
    holomem.bloomedTurn = this.state.turn;
    this.log(`${holomem.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にもう1回Bloom`);
    const def = this.engine.registry.get(card.number)?.bloomEffect;
    if (def) {
      const effCtx = new EffectContext(this.engine, this.playerIdx, {
        sourceCard: card,
        sourceHolomem: holomem,
        effectCategory: 'bloom',
        effectTitle: def.name || 'ブルームエフェクト',
      });
      if (!def.canUse || def.canUse(effCtx)) {
        this.log(`《ブルームエフェクト》${def.name}`);
        this.engine.pushFxEvent?.('bloomEffect', {
          ownerIdx: this.playerIdx,
          cardNumber: card.number ?? null,
          cardName: card.name ?? '',
          skillName: def.name || 'ブルームエフェクト',
        });
        yield* def.run(effCtx);
      }
    }
    return true;
  }

  /**
   * ターン終了まで有効な修正を追加（「このターンの間～」）。
   * mod.amount は数値のほか、評価時に再計算する関数 (holomem, engine)=>number も指定できる
   * （「選んだホロメンのエール1枚につき+10」のように対象の状態で変動する修正用）。
   */
  addTurnModifier(mod) {
    const fullMod = { duration: 'turn', ...mod };
    if (this.engine.effects?.stampModifier) this.engine.effects.stampModifier(fullMod);
    this.engine.state.modifiers.push(fullMod);
    this.log(`継続効果: ${mod.description || mod.kind}`);
  }

  /** 5.26.2: 追加ターンを LIFO スタックへ積む */
  queueExtraTurn(playerIdx = this.playerIdx) {
    this.engine.queueExtraTurn(playerIdx);
  }

  /** 10.8.5: 時限誘発を予約する (nextSelfPerfStart / nextOppPerfStart 等) */
  scheduleDelayedTrigger(entry) {
    (this.engine.state.delayedTriggers ||= []).push({
      ownerIdx: this.playerIdx,
      ...entry,
    });
  }

  /** 10.4.2.2: 起動能力等のコスト支払い不能時に直前状態へのロールバックを要求する */
  rollbackCost() {
    this._costRollbackRequested = true;
    throw new Error('__COST_ROLLBACK__');
  }

  /**
   * 「（効果名）はターンに1回しか使えない」判定。key はカード/効果ごとに一意な文字列。
   * 既にこのターン使用済みなら true。マークは markOncePerTurn で行う（エンドステップで自動消滅）。
   */
  oncePerTurnUsed(key) {
    return this.engine.state.modifiers.some(
      (m) => m.kind === 'oncePerTurnUsed' && m.key === key && m.ownerIdx === this.playerIdx);
  }

  /** 「ターンに1回」制限を使用済みとしてマークする（ターン終了で自動消滅） */
  markOncePerTurn(key) {
    this.engine.state.modifiers.push({
      duration: 'turn', kind: 'oncePerTurnUsed', key, ownerIdx: this.playerIdx,
    });
  }

  /**
   * 指定したブルームエフェクトを、Bloom先ホロメンを発生源として実行する (13.3)。
   * 効果テキスト内でBloomを行った場合（コラボエフェクト等）のブルームエフェクト誘発に使う。
   */
  *runBloomEffect(def, card, holomem) {
    const effCtx = new EffectContext(this.engine, this.playerIdx, {
      sourceCard: card,
      sourceHolomem: holomem,
      effectCategory: 'bloom',
      effectTitle: def.name || 'ブルームエフェクト',
    });
    if (def.canUse && !def.canUse(effCtx)) return;
    this.engine.pushFxEvent?.('bloomEffect', {
      ownerIdx: this.playerIdx,
      cardNumber: card?.number ?? null,
      cardName: card?.name ?? '',
      skillName: def.name || 'ブルームエフェクト',
    });
    yield* def.run(effCtx);
  }

  /**
   * アーカイブのホロメンを使ってBloomさせるフロー（オリー推しスキル等）。
   * Bloomの通常条件（同名・レベル遷移・HP>ダメージ・ターン制限 8.3）に従う。
   * 使い方: const done = yield* ctx.bloomFromArchiveFlow({ targetFilter, optional });
   */
  *bloomFromArchiveFlow({ targetFilter = null, optional = false, bloomSourceSkill = null, bloomOpts = {} } = {}) {
    const opts = { ...bloomOpts, ownerIdx: this.playerIdx };
    const candidates = this.player.archive.filter((card) =>
      card.kind === 'holomen' &&
      this.holomems('self', targetFilter).some((e) => this.engine._canBloom(e.holomem, card, opts)));
    if (candidates.length === 0) {
      this.log('アーカイブにBloomできるホロメンがいない');
      return false;
    }
    const card = yield this.chooseCard({
      cards: candidates,
      title: 'アーカイブからBloomさせるホロメンカードを選択',
      optional,
      skipLabel: 'Bloomしない',
      intent: 'gain',
    });
    if (!card) return false;
    const entry = yield this.chooseHolomem({
      side: 'self',
      filter: (e) => (!targetFilter || targetFilter(e)) && this.engine._canBloom(e.holomem, card, opts),
      title: `${card.name} でBloomさせるホロメンを選択`,
    });
    if (!entry) return false;
    this.removeFromArchive(card);
    entry.holomem.stack.unshift(card);
    entry.holomem.bloomedTurn = this.state.turn;
    this.player.bloomedFromArchiveThisTurn = true;
    this.log(`${entry.holomem.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にBloom（アーカイブから）`);
    // ブルームエフェクトも誘発する (13.3)
    const def = this.engine.registry.get(card.number)?.bloomEffect;
    if (def) {
      const effCtx = new EffectContext(this.engine, this.playerIdx, {
        sourceCard: card,
        sourceHolomem: entry.holomem,
        effectCategory: 'bloom',
        effectTitle: def.name || 'ブルームエフェクト',
        bloomSourceSkill, // 特定スキル経由のBloomを判定するブルームエフェクト用 (hBP04-061)
      });
      if (!def.canUse || def.canUse(effCtx)) {
        this.log(`《ブルームエフェクト》${def.name}`);
        this.engine.pushFxEvent?.('bloomEffect', {
          ownerIdx: this.playerIdx,
          cardNumber: card.number ?? null,
          cardName: card.name ?? '',
          skillName: def.name || 'ブルームエフェクト',
        });
        yield* def.run(effCtx);
      }
    }
    return true;
  }

  // ============ 高レベル汎用アクションAPI委譲 (actions.js / 設計書 §2.3) ============

  *searchDeckToHand(opts) { return yield* actions.searchDeckToHand(this, opts); }
  *searchDeckToHandEach(opts) { return yield* actions.searchDeckToHandEach(this, opts); }
  *searchDeckToStage(opts) { return yield* actions.searchDeckToStage(this, opts); }
  *searchDeckToAttach(opts) { return yield* actions.searchDeckToAttach(this, opts); }
  *searchDeckToArchive(opts) { return yield* actions.searchDeckToArchive(this, opts); }
  *lookTopDeckAndPick(opts) { return yield* actions.lookTopDeckAndPick(this, opts); }
  *revealTopDeckAndProcess(opts) { return yield* actions.revealTopDeckAndProcess(this, opts); }
  drawFromBottom(n = 1, opts) { return actions.drawFromBottom(this, n, opts); }
  drawUntil(targetHandSize, opts) { return actions.drawUntil(this, targetHandSize, opts); }
  *drawUpTo(max, opts) { return yield* actions.drawUpTo(this, max, opts); }
  *lookTopDeckUpTo(max, opts) { return yield* actions.lookTopDeckUpTo(this, max, opts); }

  millToHoloPower(n = 1, opts) { return actions.millToHoloPower(this, n, opts); }
  *archiveHoloPowerTop(n = 1, opts) { return yield* actions.archiveHoloPowerTop(this, n, opts); }
  *lookHoloPowerAndPick(opts) { return yield* actions.lookHoloPowerAndPick(this, opts); }
  *revealTopHoloPower(n = 1, opts) { return yield* actions.revealTopHoloPower(this, n, opts); }
  returnLifeTopToCheerDeckBottom(n = 1, opts) { return actions.returnLifeTopToCheerDeckBottom(this, n, opts); }
  sendCheersFromCheerDeckTop(targetHolomem, opts) { return actions.sendCheersFromCheerDeckTop(this, targetHolomem, opts); }
  *searchCheerDeckAndSend(opts) { return yield* actions.searchCheerDeckAndSend(this, opts); }
  *lookTopCheerDeckAndSend(opts) { return yield* actions.lookTopCheerDeckAndSend(this, opts); }
  archiveCheerDeckTop(n = 1, opts) { return actions.archiveCheerDeckTop(this, n, opts); }
  *returnCheerToCheerDeckBottom(opts) { return yield* actions.returnCheerToCheerDeckBottom(this, opts); }

  *recoverFromArchiveToHand(opts) { return yield* actions.recoverFromArchiveToHand(this, opts); }
  *recoverArchiveToHand(opts) { return yield* actions.recoverArchiveToHand(this, opts); }
  *recoverArchiveToHandEach(opts) { return yield* actions.recoverArchiveToHandEach(this, opts); }
  *recoverArchiveToStage(opts) { return yield* actions.recoverArchiveToStage(this, opts); }
  *recoverArchiveToAttach(opts) { return yield* actions.recoverArchiveToAttach(this, opts); }
  *sendCheerFromArchive(opts) { return yield* actions.sendCheerFromArchive(this, opts); }
  *returnCardsToDeck(opts) { return yield* actions.returnCardsToDeck(this, opts); }

  *moveCheers(opts) { return yield* actions.moveCheers(this, opts); }
  *payCost(spec) { return yield* actions.payCost(this, spec); }
  *archiveOppAttachment(opts) { return yield* actions.archiveOppAttachment(this, opts); }
  *bounceToHand(holomem, opts) { return yield* actions.bounceToHand(this, holomem, opts); }
  *swapStage(side, fromSpec, toSpec, opts) { return yield* actions.swapStage(this, side, fromSpec, toSpec, opts); }
  *returnToDebut(holomem) { return yield* actions.returnToDebut(this, holomem); }

  *addTurnBuff(opts) { return yield* actions.addTurnBuff(this, opts); }
  *buffHolomems(opts) { return yield* actions.buffHolomems(this, opts); }
  *dealSpecialDamageTo(opts) { return yield* actions.dealSpecialDamageTo(this, opts); }
  *healHolomems(opts) { return yield* actions.healHolomems(this, opts); }
  *healTargets(opts) { return yield* actions.healTargets(this, opts); }
  *rollDiceFlow(opts) { return yield* actions.rollDiceFlow(this, opts); }
  *rollDiceCheck(opts) { return yield* actions.rollDiceCheck(this, opts); }
  *playJanken(opts) { return yield* actions.playJanken(this, opts); }
  *bloomFromZone(opts) { return yield* actions.bloomFromZone(this, opts); }
  *chooseMode(modes, opts) { return yield* actions.chooseMode(this, modes, opts); }
  *withOncePerTurn(key, fn) { return yield* actions.withOncePerTurn(this, key, fn); }
}
