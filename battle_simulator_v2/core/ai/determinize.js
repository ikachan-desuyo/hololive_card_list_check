/**
 * 不完全情報決定化モジュール（Determinizer / Phase 5-AIコア）
 *
 * 設計正本: battle_simulator_v2/docs/CARD_MECHANICS_AND_API_DESIGN.md 第4章 §4.4
 *
 * 厳守事項（カンニングゼロ保証）:
 *   1. 相手（1 - viewerIdx）の非公開領域（hand / deck / holoPower / cheerDeck / life）は
 *      「枚数（.length）」のみを参照し、実カードオブジェクトの中身は一切読まない。
 *   2. 相手非公開領域は state.knowledge.viewers[viewerIdx] の既知スロット
 *      （oppHandKnown / deckTop / deckBottom / holoPowerTop / cheerTop / cheerBottom / lifeTop）
 *      のみ固定し、残り未知枚数は BeliefState.sampleHiddenPool から生成した仮想カード・
 *      仮想エールで差し替えて配置する。
 *   3. 自分（viewerIdx）は hand と公開領域を保持し、deck / cheerDeck / holoPower / life の
 *      既知確定スロットのみ固定して残り未知スロットを自身の残り実カード集合からシャッフル配置する。
 *   4. クローン後の sim.rng は呼び出し元 rng 由来の新シードへ差し替え、sim._replayInfo を消去する
 *      （実試合の未来のダイス目・シャッフル順・初期デッキを一切漏洩しない）。
 *   5. Math.random() は一切使用せず、必ず core/rng.js のシード付き rng を用いる。
 */

import { CardKind } from '../cards.js';
import { createRng, shuffle } from '../rng.js';
import { createZoneKnowledge } from '../knowledge.js';
import { BeliefState } from './belief.js';

/** 決定論的な 32bit 非ゼロシードを rng から導出 */
function deriveSeedFromRng(rng) {
  const raw = (Math.floor(rng() * 0x100000000) >>> 0);
  return raw === 0 ? 0x9e3779b9 : raw;
}

/** カードの識別に使うキー（core/knowledge.js と同一規約） */
function cardIdKey(card) {
  if (!card) return null;
  return card.number || card.color || card.name || null;
}

/** エールの識別に使うキー（core/knowledge.js と同一規約） */
function cheerKey(card) {
  if (!card) return null;
  return card.color || card.number || null;
}

/** 文字列を非負 32bit ハッシュ化（公開要素のみから決定論的シードを作る用途） */
export function hashInts(...values) {
  let h = 2166136261 >>> 0;
  for (const v of values) {
    const n = (typeof v === 'number' && Number.isFinite(v)) ? (v | 0) : 0;
    h ^= n;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h === 0 ? 0x5f3759df : h;
}

/** プレイヤーの公開領域（ステージ・アーカイブ・推し・解決領域）にある UID を収集 */
function collectPublicUids(player) {
  const uids = new Set();
  const add = (c) => { if (c?.uid != null) uids.add(c.uid); };
  add(player.oshi);
  for (const c of player.archive || []) add(c);
  for (const c of player.revealed || []) add(c);
  for (const h of [player.center, player.collab, ...(player.back || [])]) {
    if (!h) continue;
    for (const c of h.stack || []) add(c);
    for (const c of h.cheers || []) add(c);
    for (const c of h.attachments || []) add(c);
  }
  return uids;
}

/** 相手公開領域のカード群（stage / archive / revealed）のみ収集（Belief 無し時の安全フォールバック用） */
function collectOppPublicCards(opp) {
  const main = [];
  const cheers = [];
  const pushCard = (c) => {
    if (!c) return;
    if (c.kind === CardKind.CHEER) cheers.push(c);
    else if (c.kind === CardKind.HOLOMEN || c.kind === CardKind.SUPPORT) main.push(c);
  };
  for (const c of opp.archive || []) pushCard(c);
  for (const c of opp.revealed || []) pushCard(c);
  for (const h of [opp.center, opp.collab, ...(opp.back || [])]) {
    if (!h) continue;
    for (const c of h.stack || []) pushCard(c);
    for (const c of h.cheers || []) pushCard(c);
    for (const c of h.attachments || []) pushCard(c);
  }
  return { main, cheers };
}

/** 観測済みカード・エールの署名キー生成（キャッシュ照合用） */
export function knowledgeObsKey(vk, oshiNumber = '') {
  if (!vk) return `${oshiNumber || ''}|none`;
  const cKeys = Object.keys(vk.observedOppCards || {}).sort()
    .map((k) => `${k}:${vk.observedOppCards[k]}`).join(',');
  const yKeys = Object.keys(vk.observedOppCheers || {}).sort()
    .map((k) => `${k}:${vk.observedOppCheers[k]}`).join(',');
  return `${oshiNumber || ''}|c:${cKeys}|y:${yKeys}`;
}

/**
 * 観測者 viewerIdx から合法的に見える情報（相手推し＋observedOppCards/Cheers）のみで
 * BeliefState を構築・返す。cardLibrary が無い場合は null を返す。
 */
export function buildBeliefForViewer(engine, viewerIdx, opts = {}) {
  const oppIdx = 1 - viewerIdx;
  const opp = engine.state?.players?.[oppIdx];
  if (!opp) return null;
  const useKnowledge = opts.useKnowledge !== false;
  const vk = useKnowledge ? (engine.state?.knowledge?.viewers?.[viewerIdx] || null) : null;

  if (opts.belief) {
    if (opts.syncBelief !== false) {
      opts.belief.update({
        oshiCard: opp.oshi || null,
        observedOppCards: vk ? (vk.observedOppCards || {}) : {},
        observedOppCheers: vk ? (vk.observedOppCheers || {}) : {},
      });
    }
    return opts.belief;
  }

  const lib = opts.cardLibrary || engine.cardLibrary || null;
  if (!lib) return null;
  return new BeliefState(lib, {
    registry: engine.registry || null,
    oshiCard: opp.oshi || null,
    observedOppCards: vk ? (vk.observedOppCards || {}) : {},
    observedOppCheers: vk ? (vk.observedOppCheers || {}) : {},
  });
}

/**
 * 既知スロットを固定した長さ L の配列に、プールから一致カードを引き抜いて配置し、
 * 残りの空スロットをシャッフル済み残プールで埋める（自分領域用：完全集合保存）。
 */
function fillSelfZones(zoneSpecs, actualPool, rng) {
  const pool = [...actualPool];
  const takeMatching = (key, keyFn) => {
    if (key == null) return null;
    const idx = pool.findIndex((c) => keyFn(c) === key);
    if (idx === -1) return null;
    return pool.splice(idx, 1)[0];
  };

  // 各ゾーンの固定配列（未確定スロットは undefined）を確保
  const filled = zoneSpecs.map((spec) => new Array(spec.length).fill(undefined));

  // 1) 確定位置に一致する物理カードを優先配置
  for (let zi = 0; zi < zoneSpecs.length; zi++) {
    const spec = zoneSpecs[zi];
    const arr = filled[zi];
    for (const pin of spec.pins) {
      if (pin.index < 0 || pin.index >= spec.length) continue;
      if (arr[pin.index] !== undefined) continue;
      const found = takeMatching(pin.key, spec.keyFn);
      if (found) arr[pin.index] = found;
    }
  }

  // 2) 残りの実カード集合をシャッフルして未知スロットへ配置
  shuffle(pool, rng);
  let cursor = 0;
  for (let zi = 0; zi < zoneSpecs.length; zi++) {
    const arr = filled[zi];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === undefined) {
        arr[i] = cursor < pool.length ? pool[cursor++] : null;
      }
    }
  }
  return filled;
}

/**
 * deckTop / deckBottom 配列から { index, key } の重複なしピン一覧を構築する。
 * - deckTop: index 0 が一番上（配列先頭）
 * - deckBottom: 末尾が最下段（配列末尾）
 */
function buildDeckPins(length, topKnown = [], bottomKnown = []) {
  const pins = [];
  if (length <= 0) return pins;
  const topLen = Math.min(Array.isArray(topKnown) ? topKnown.length : 0, length);
  for (let i = 0; i < topLen; i++) {
    const key = topKnown[i];
    if (key != null) pins.push({ index: i, key });
  }
  const maxBot = Math.max(0, length - topLen);
  const botSrc = Array.isArray(bottomKnown) ? bottomKnown : [];
  const botLen = Math.min(botSrc.length, maxBot);
  const botStartSrc = botSrc.length - botLen;
  for (let j = 0; j < botLen; j++) {
    const key = botSrc[botStartSrc + j];
    if (key != null) pins.push({ index: length - botLen + j, key });
  }
  return pins;
}

/**
 * LIFO 領域（holoPower / life）の既知末尾配列から { index, key } ピン一覧を構築する。
 * - 配列末尾（length - 1）が最新/最上段（core/zones.js 規約）
 */
function buildLifoPins(length, lifoTopKnown = []) {
  const pins = [];
  if (length <= 0 || !Array.isArray(lifoTopKnown) || lifoTopKnown.length === 0) return pins;
  const take = Math.min(lifoTopKnown.length, length);
  const startSrc = lifoTopKnown.length - take;
  for (let j = 0; j < take; j++) {
    const key = lifoTopKnown[startSrc + j];
    if (key != null) pins.push({ index: length - take + j, key });
  }
  return pins;
}

/** 仮想カードの生成（cardLibrary があれば実データ複製、無ければ安全な合成カード） */
function makeVirtualCard(key, kindHint, fallbackColor, lib, uid) {
  let base = null;
  if (lib && key != null) {
    base = lib.getByNumber?.(key) || lib.get?.(key) || null;
    if (!base && kindHint === CardKind.CHEER) {
      for (const c of lib.byNumber?.values?.() || []) {
        if (c?.kind === CardKind.CHEER && c.color === key) { base = c; break; }
      }
    }
  }
  if (base) return { ...base, uid };
  if (kindHint === CardKind.CHEER) {
    const col = key || fallbackColor || '白';
    return {
      number: `__virt_cheer_${col}`,
      name: `${col}エール`,
      kind: CardKind.CHEER,
      color: col,
      uid,
    };
  }
  const col = fallbackColor || '白';
  return {
    number: key || '__virt_unknown__',
    name: key ? `${key}` : '未知カード',
    kind: CardKind.HOLOMEN,
    bloomLevel: 'Debut',
    hp: 100,
    color: col,
    tags: [],
    arts: [{ name: '攻撃', dmg: 20, cost: [col], tokkou: [] }],
    keywords: [],
    uid,
  };
}

/**
 * BeliefState / cardLibrary 不在時（単体モックテスト等）の完全フェア・フォールバックプール生成。
 * 相手の公開領域（stage / archive / revealed / oshi）と knowledge.observedOppCheers のみ使用する。
 */
function sampleFallbackPool(opp, vk, unknownMainCount, unknownCheerCount, rng, useKnowledge) {
  const pub = collectOppPublicCards(opp);
  const oshiColor = (opp.oshi?.color && opp.oshi.color !== '無色') ? opp.oshi.color[0] : '白';

  // メイン候補: 公開済みの相手カードを優先（最大4枚目安）、無ければ推し色のバニラDebut
  const uniqueMain = [];
  const seenNum = new Set();
  for (const c of pub.main) {
    if (!c?.number || seenNum.has(c.number)) continue;
    seenNum.add(c.number);
    uniqueMain.push(c);
  }
  const main = [];
  const counts = {};
  for (let i = 0; i < unknownMainCount; i++) {
    const avail = uniqueMain.filter((c) => (counts[c.number] || 0) < 4);
    if (avail.length > 0 && rng() < 0.7) {
      const pick = avail[Math.floor(rng() * avail.length) % avail.length];
      counts[pick.number] = (counts[pick.number] || 0) + 1;
      main.push({ ...pick });
    } else {
      main.push({
        number: `__virt_debut_${oshiColor}`,
        name: `${oshiColor}ホロメン`,
        kind: CardKind.HOLOMEN,
        bloomLevel: 'Debut',
        hp: 100,
        color: oshiColor,
        tags: [],
        arts: [{ name: '攻撃', dmg: 30, cost: [oshiColor], tokkou: [] }],
        keywords: [],
      });
    }
  }

  // エール候補: 観測エール色 + 公開エール色 + 推し色
  const cheerColors = [];
  if (useKnowledge && vk?.observedOppCheers) {
    for (const [col, cnt] of Object.entries(vk.observedOppCheers)) {
      for (let i = 0; i < Math.min(cnt, 20); i++) cheerColors.push(col);
    }
  }
  for (const c of pub.cheers) {
    if (c?.color) cheerColors.push(c.color);
  }
  if (cheerColors.length === 0) cheerColors.push(oshiColor);

  const cheers = [];
  for (let i = 0; i < unknownCheerCount; i++) {
    const col = cheerColors[Math.floor(rng() * cheerColors.length) % cheerColors.length];
    cheers.push({
      number: `__virt_cheer_${col}`,
      name: `${col}エール`,
      kind: CardKind.CHEER,
      color: col,
    });
  }
  return { main, cheers };
}

/**
 * 観測者 viewerIdx 視点で完全にフェアな決定化シミュレーション盤面を生成する（§4.4）。
 *
 * @param {import('../engine.js').Engine} engine
 * @param {number} viewerIdx
 * @param {object} [opts]
 * @param {BeliefState|null} [opts.belief]
 * @param {import('../cards.js').CardLibrary|null} [opts.cardLibrary]
 * @param {Function|null} [opts.rng]        core/rng.js の乱数関数
 * @param {number|null} [opts.seed]         rng 未指定時のシード
 * @param {boolean} [opts.useKnowledge=true] state.knowledge の確定位置・既知手札を固定するか
 * @returns {import('../engine.js').Engine} 独立した決定化エンジン
 */
export function determinizeEngine(engine, viewerIdx, opts = {}) {
  const useKnowledge = opts.useKnowledge !== false;
  const rng = typeof opts.rng === 'function'
    ? opts.rng
    : createRng(opts.seed != null ? (opts.seed >>> 0) : 0x5f3759df);

  const sim = engine.clone();
  const s = sim.state;
  const oppIdx = 1 - viewerIdx;
  const me = s.players[viewerIdx];
  const opp = s.players[oppIdx];
  if (!me || !opp) {
    sim.rng = createRng(deriveSeedFromRng(rng));
    sim._replayInfo = null;
    return sim;
  }

  const vk = s.knowledge?.viewers?.[viewerIdx] || null;
  const selfZoneK = (useKnowledge && vk?.zones?.[viewerIdx]) ? vk.zones[viewerIdx] : null;
  const oppZoneK = (useKnowledge && vk?.zones?.[oppIdx]) ? vk.zones[oppIdx] : null;
  const lib = opts.cardLibrary || opts.belief?.lib || engine.cardLibrary || null;
  const oshiColor = (opp.oshi?.color && opp.oshi.color !== '無色') ? opp.oshi.color[0] : '白';

  // ---- 1) 自分（viewerIdx）の非公開領域: 集合保存＋既知位置固定シャッフル ----
  const meDeckLen = me.deck.length;
  const meHoloLen = me.holoPower.length;
  const meMainPool = [...me.deck, ...me.holoPower];
  const [newMeDeck, newMeHolo] = fillSelfZones([
    {
      length: meDeckLen,
      pins: selfZoneK ? buildDeckPins(meDeckLen, selfZoneK.deckTop, selfZoneK.deckBottom) : [],
      keyFn: cardIdKey,
    },
    {
      length: meHoloLen,
      pins: selfZoneK ? buildLifoPins(meHoloLen, selfZoneK.holoPowerTop) : [],
      keyFn: cardIdKey,
    },
  ], meMainPool, rng);
  me.deck = newMeDeck;
  me.holoPower = newMeHolo;

  const meCheerLen = me.cheerDeck.length;
  const meLifeLen = me.life.length;
  const meCheerPool = [...me.cheerDeck, ...me.life];
  const [newMeCheer, newMeLife] = fillSelfZones([
    {
      length: meCheerLen,
      pins: selfZoneK ? buildDeckPins(meCheerLen, selfZoneK.cheerTop, selfZoneK.cheerBottom) : [],
      keyFn: cheerKey,
    },
    {
      length: meLifeLen,
      pins: selfZoneK ? buildLifoPins(meLifeLen, selfZoneK.lifeTop) : [],
      keyFn: cheerKey,
    },
  ], meCheerPool, rng);
  me.cheerDeck = newMeCheer;
  me.life = newMeLife;

  // ---- 2) 相手（oppIdx）の非公開領域: 枚数のみ参照、既知固定＋BeliefState サンプリング ----
  // 厳守: 以降 opp.hand / opp.deck / opp.holoPower / opp.cheerDeck / opp.life の中身を一切読まない！
  const oppHandLen = opp.hand.length;
  const oppDeckLen = opp.deck.length;
  const oppHoloLen = opp.holoPower.length;
  const oppCheerLen = opp.cheerDeck.length;
  const oppLifeLen = opp.life.length;

  const usedUids = collectPublicUids(opp);
  let virtSeq = 0;
  const nextVirtUid = (prefix, preferred = null) => {
    if (preferred != null && !usedUids.has(preferred)) {
      usedUids.add(preferred);
      return preferred;
    }
    let u = `sim_p${oppIdx}_${prefix}${virtSeq++}`;
    while (usedUids.has(u)) u = `sim_p${oppIdx}_${prefix}${virtSeq++}`;
    usedUids.add(u);
    return u;
  };

  // 既知の相手手札スロット固定
  const newOppHand = new Array(oppHandLen).fill(undefined);
  let fixedHandCount = 0;
  if (useKnowledge && Array.isArray(vk?.oppHandKnown)) {
    for (let i = 0; i < vk.oppHandKnown.length && fixedHandCount < oppHandLen; i++) {
      const entry = vk.oppHandKnown[i];
      if (!entry || !entry.cardNumber) continue;
      const uid = nextVirtUid('hk', entry.exactId || null);
      newOppHand[fixedHandCount++] = makeVirtualCard(entry.cardNumber, CardKind.HOLOMEN, oshiColor, lib, uid);
    }
  }

  // 既知の相手デッキ / ホロパワースロット固定
  const newOppDeck = new Array(oppDeckLen).fill(undefined);
  const oppDeckPins = oppZoneK ? buildDeckPins(oppDeckLen, oppZoneK.deckTop, oppZoneK.deckBottom) : [];
  let fixedDeckCount = 0;
  for (const pin of oppDeckPins) {
    if (newOppDeck[pin.index] !== undefined) continue;
    newOppDeck[pin.index] = makeVirtualCard(pin.key, CardKind.HOLOMEN, oshiColor, lib, nextVirtUid('dk'));
    fixedDeckCount++;
  }

  const newOppHolo = new Array(oppHoloLen).fill(undefined);
  const oppHoloPins = oppZoneK ? buildLifoPins(oppHoloLen, oppZoneK.holoPowerTop) : [];
  let fixedHoloCount = 0;
  for (const pin of oppHoloPins) {
    if (newOppHolo[pin.index] !== undefined) continue;
    newOppHolo[pin.index] = makeVirtualCard(pin.key, CardKind.HOLOMEN, oshiColor, lib, nextVirtUid('hp'));
    fixedHoloCount++;
  }

  // 既知の相手エールデッキ / ライフスロット固定
  const newOppCheer = new Array(oppCheerLen).fill(undefined);
  const oppCheerPins = oppZoneK ? buildDeckPins(oppCheerLen, oppZoneK.cheerTop, oppZoneK.cheerBottom) : [];
  let fixedCheerCount = 0;
  for (const pin of oppCheerPins) {
    if (newOppCheer[pin.index] !== undefined) continue;
    newOppCheer[pin.index] = makeVirtualCard(pin.key, CardKind.CHEER, oshiColor, lib, nextVirtUid('ck'));
    fixedCheerCount++;
  }

  const newOppLife = new Array(oppLifeLen).fill(undefined);
  const oppLifePins = oppZoneK ? buildLifoPins(oppLifeLen, oppZoneK.lifeTop) : [];
  let fixedLifeCount = 0;
  for (const pin of oppLifePins) {
    if (newOppLife[pin.index] !== undefined) continue;
    newOppLife[pin.index] = makeVirtualCard(pin.key, CardKind.CHEER, oshiColor, lib, nextVirtUid('lk'));
    fixedLifeCount++;
  }

  const unknownMainCount = (oppHandLen - fixedHandCount) + (oppDeckLen - fixedDeckCount) + (oppHoloLen - fixedHoloCount);
  const unknownCheerCount = (oppCheerLen - fixedCheerCount) + (oppLifeLen - fixedLifeCount);

  // 未知プールを BeliefState（または公開情報のみのフォールバック）でサンプリング
  let sampledMain = [];
  let sampledCheers = [];
  const activeBelief = opts.belief
    ? opts.belief
    : (lib ? buildBeliefForViewer(engine, viewerIdx, { cardLibrary: lib, useKnowledge }) : null);

  if (activeBelief && (unknownMainCount > 0 || unknownCheerCount > 0)) {
    const pool = activeBelief.sampleHiddenPool({
      unknownMainCount,
      unknownCheerCount,
      rng,
    });
    sampledMain = pool.main || [];
    sampledCheers = pool.cheers || [];
  } else if (unknownMainCount > 0 || unknownCheerCount > 0) {
    const pool = sampleFallbackPool(opp, vk, unknownMainCount, unknownCheerCount, rng, useKnowledge);
    sampledMain = pool.main;
    sampledCheers = pool.cheers;
  }

  // サンプルが万一不足した場合の安全パディング（枚数不変条件を100%保証）
  while (sampledMain.length < unknownMainCount) {
    sampledMain.push(makeVirtualCard(null, CardKind.HOLOMEN, oshiColor, null, nextVirtUid('mp')));
  }
  while (sampledCheers.length < unknownCheerCount) {
    sampledCheers.push(makeVirtualCard(oshiColor, CardKind.CHEER, oshiColor, lib, nextVirtUid('cp')));
  }

  // バイアス防止のため、未知スロット配分前にサンプルを均等シャッフル
  shuffle(sampledMain, rng);
  shuffle(sampledCheers, rng);

  let mCursor = 0;
  const takeVirtMain = (prefix) => {
    const c = sampledMain[mCursor++];
    return { ...c, uid: nextVirtUid(prefix) };
  };
  for (let i = 0; i < oppHandLen; i++) {
    if (newOppHand[i] === undefined) newOppHand[i] = takeVirtMain('hu');
  }
  for (let i = 0; i < oppDeckLen; i++) {
    if (newOppDeck[i] === undefined) newOppDeck[i] = takeVirtMain('du');
  }
  for (let i = 0; i < oppHoloLen; i++) {
    if (newOppHolo[i] === undefined) newOppHolo[i] = takeVirtMain('hpu');
  }

  let cCursor = 0;
  const takeVirtCheer = (prefix) => {
    const c = sampledCheers[cCursor++];
    return { ...c, uid: nextVirtUid(prefix) };
  };
  for (let i = 0; i < oppCheerLen; i++) {
    if (newOppCheer[i] === undefined) newOppCheer[i] = takeVirtCheer('cu');
  }
  for (let i = 0; i < oppLifeLen; i++) {
    if (newOppLife[i] === undefined) newOppLife[i] = takeVirtCheer('lu');
  }

  opp.hand = newOppHand;
  opp.deck = newOppDeck;
  opp.holoPower = newOppHolo;
  opp.cheerDeck = newOppCheer;
  opp.life = newOppLife;

  // ---- 3) 知識情報のサニタイズ（相手視点内の実非公開スロット情報がロールアウトへ漏れるのを防止） ----
  if (s.knowledge?.viewers?.[oppIdx]?.zones?.[oppIdx]) {
    s.knowledge.viewers[oppIdx].zones[oppIdx] = createZoneKnowledge();
  }
  if (vk && useKnowledge) {
    vk.oppHandUnknownCount = Math.max(0, oppHandLen - fixedHandCount);
  }

  // ---- 4) RNG 完全分離 & 実ゲーム再現情報の遮断 ----
  sim.rng = createRng(deriveSeedFromRng(rng));
  sim._replayInfo = null;
  return sim;
}
