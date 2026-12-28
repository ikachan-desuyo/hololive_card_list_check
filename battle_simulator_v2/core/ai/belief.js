/**
 * 相手デッキ構成予測モデル（BeliefState）
 *
 * 設計正本: battle_simulator_v2/docs/CARD_MECHANICS_AND_API_DESIGN.md 第4章 (§4.3 / §4.5 / §4.6)
 *
 * 役割:
 *   1. 事前分布（Prior）構築:
 *      CardLibrary の全有効カードと deck-profiles.js（＋任意の deckTemplates）から、
 *      公開されている相手推しホロメン（番号・名称・色・タグ・テキスト内参照〈名称〉/#タグ）
 *      に適合する進化ライン・専用サポート・汎用必須サポートの重み分布を自動構築する。
 *      プロファイル未登録の新弾（hBP09 / hBP10 / hEB01 / hSD20 / hSD21 等）でも
 *      カードテキスト・色・タグ解析から主役ラインとシナジー札を自動推定する。
 *   2. 観測カードによるベイズ的更新（Posterior）:
 *      KnowledgeTracker 互換の observedOppCards / observedOppCheers を受け取り、
 *      - 枚数上限（通常4枚 / 制限カード1枚 / 禁止0枚 / unlimitedInDeck 無制限）を厳守
 *      - プロファイル／アーキタイプ識別（同一推し共有デッキの識別を含む）
 *      - 進化ライン補完（2nd観測→Debut/1stブースト、Debut複数観測→1st/2ndブースト）
 *      - シナジーブースト（〈名称〉・#タグ・ai.synergyWith）
 *      - エール色分布のディリクレ平滑化推定（推し色・観測エール・観測ホロメンアーツ要求色）
 *   3. 決定化用の無矛盾サンプリング:
 *      - predictCardProbabilities(): 未観測カードの期待採用枚数・包含確率・上位候補
 *      - sampleHiddenPool({ unknownMainCount, unknownCheerCount, rng }):
 *        構築ルール矛盾ゼロ・ソフトなデッキバランス制約付きの重み付き非復元抽出
 *
 * 規約: Math.random() は一切使用せず、必ず core/rng.js のシード付き rng を用いる。
 */

import { CardKind } from '../cards.js';
import { COLORS, COLORLESS, DECK_SIZE, CHEER_DECK_SIZE } from '../constants.js';
import {
  DEFAULT_DECK_RULES,
  cardNumberOf,
  hasUnlimitedInDeck,
  isExcludedTeachingCard,
} from '../deck-rules.js';
import { PROFILES } from './deck-profiles.js';
import { createRng } from '../rng.js';

/** 地域・世代など広すぎてアーキタイプ識別力が低いタグ（強シナジーブースト対象外） */
const BROAD_TAGS = new Set([
  'JP', 'EN', 'ID', 'DEV_IS',
  '0期生', '1期生', '2期生', '3期生', '4期生', '5期生',
  'ID1期生', 'ID2期生', 'ID3期生',
  'Myth', 'Promise', 'Advent', 'Justice',
  'FLOW', 'GLOW', 'ReGLOSS',
]);

/** デッキ50枚における標準的なカテゴリ目標配分（ソフト制約用） */
const DEFAULT_CATEGORY_TARGETS = {
  Debut: 14,
  '1st': 12,
  '2nd': 6,
  Spot: 0,
  support: 18,
};

/** CardLibrary ごとの解析インデックスキャッシュ */
const _indexCache = new WeakMap();

/** 全角英数・記号を半角に寄せてテキスト解析の揺れを吸収する */
function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/：/g, ':')
    .replace(/！/g, '!')
    .replace(/　/g, ' ');
}

/** カードの色文字列（多色 '白緑' / '青赤' を含む）を COLORS 配列に展開。無色・null は [] */
function cardColorsOf(card) {
  if (!card || !card.color || card.color === COLORLESS) return [];
  const out = [];
  for (const col of COLORS) {
    if (card.color.includes(col)) out.push(col);
  }
  return out;
}

/** 無色カード判定 */
function isColorlessCard(card) {
  return Boolean(card && card.color === COLORLESS);
}

/** 2カードが共通の色を持つか（多色対応・無色は false） */
function cardsShareColor(a, b) {
  const ca = cardColorsOf(a);
  if (ca.length === 0) return false;
  const cb = cardColorsOf(b);
  if (cb.length === 0) return false;
  return ca.some((c) => cb.includes(c));
}

/** カードの有効名称一覧（別名エクストラ nameAliases を含む） */
function cardNamesOf(card) {
  if (!card || !card.name) return [];
  return [...new Set([card.name, ...(card.nameAliases || [])].filter(Boolean))];
}

/** カードのセット接頭辞（例: 'hBP09'） */
function setPrefixOf(number) {
  if (!number) return '';
  const idx = number.indexOf('-');
  return idx >= 0 ? number.slice(0, idx) : number;
}

/** カードのカテゴリキー（バランス制御・診断用） */
function categoryOf(card) {
  if (card.kind === CardKind.SUPPORT) return 'support';
  if (card.bloomLevel === 'Debut') return 'Debut';
  if (card.bloomLevel === '1st') return '1st';
  if (card.bloomLevel === '2nd') return '2nd';
  if (card.bloomLevel === 'Spot') return 'Spot';
  return 'support';
}

/** カードテキスト全体を連結（正規化済み） */
function collectFullText(card) {
  const parts = [];
  if (card.oshiStageText) parts.push(card.oshiStageText);
  for (const sk of card.oshiSkills || []) if (sk.text) parts.push(sk.text);
  if (card.supportText) parts.push(card.supportText);
  for (const kw of card.keywords || []) {
    if (kw.name) parts.push(kw.name);
    if (kw.text) parts.push(kw.text);
  }
  for (const art of card.arts || []) {
    if (art.name) parts.push(art.name);
    if (art.text) parts.push(art.text);
  }
  return normalizeText(parts.join('\n'));
}

/** テキスト内の 〈...〉 名称参照を抽出 */
function extractRefNames(text) {
  if (!text) return [];
  const names = new Set();
  const re = /〈([^〉]+)〉/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const n = m[1].trim();
    if (n && n.length <= 30) names.add(n);
  }
  return [...names];
}

/** テキスト内の #タグ 参照を既知タグ辞書（長い順）＋正規表現フォールバックで抽出 */
function extractRefTags(text, tagCatalog, tagCanonMap) {
  if (!text || !text.includes('#')) return [];
  const found = new Set();
  const lower = text.toLowerCase();

  // 1) 既知タグの最長一致（#ラミィのお酒 / #カエラ'sアームズ / #アソビ★まわり隊！ / #FLOW GLOW 対応）
  let pos = 0;
  while ((pos = lower.indexOf('#', pos)) !== -1) {
    const rest = lower.slice(pos + 1);
    let matched = null;
    for (const entry of tagCatalog) {
      if (rest.startsWith(entry.lower)) {
        matched = entry.tag;
        break;
      }
      // 末尾 '!' 省略表記（例: #アソビ★まわり隊）の許容
      if (entry.noBang && rest.startsWith(entry.noBang)) {
        matched = entry.tag;
        break;
      }
    }
    if (matched) {
      found.add(matched);
      pos += 1 + matched.length;
      continue;
    }
    // 2) 辞書外のフォールバック
    const fm = /^([^\s、。・「」〈〉\[\]()（）【】にをはがでのへとやもか]+)/.exec(text.slice(pos + 1));
    if (fm && fm[1].length >= 2) {
      const canon = tagCanonMap.get(fm[1].toLowerCase()) || fm[1];
      found.add(canon);
    }
    pos += 1;
  }
  return [...found];
}

/** テキスト内の色参照を抽出（例: '青ホロメン', '白エール', '[緑青黄]'） */
function extractRefColors(text) {
  if (!text) return [];
  const out = new Set();
  const bracketRe = /\[([白緑赤青紫黄]+)\]/g;
  let m;
  while ((m = bracketRe.exec(text)) !== null) {
    for (const ch of m[1]) if (COLORS.includes(ch)) out.add(ch);
  }
  for (const col of COLORS) {
    if (text.includes(`${col}エール`) || text.includes(`${col}ホロメン`) || text.includes(`${col}の`)) {
      out.add(col);
    }
  }
  return [...out];
}

/** サポートカードの汎用役割分類（カード番号ハードコードを避け、テキスト構造から判定） */
function classifySupport(card, fullText, refNames, refTags) {
  const flags = {
    drawStaffLimited: false,
    drawCount: 0,
    refreshDraw: false,
    searchLimited: false,
    pcItem: false,
    pcDebutStage: false,
    pcUnlimitedDebut: false,
    pcArchiveRecycle: false,
    disruptSwap: false,
    disruptForceCollab: false,
    bloomAccel: false,
    genericSupport: false,
    synergyLocked: false,
  };
  if (card.kind !== CardKind.SUPPORT) return flags;

  const name = card.name || '';
  const hasSpecificLock = /^このカードは、/.test(fullText) && (
    refTags.length > 0
    || refNames.length > 0
    || /ホロメン全員が/.test(fullText)
  );
  // 自分のアーカイブ/手札枚数条件だけの前置は汎用ロックではない
  const isTagNameCondition = (refTags.length > 0 || refNames.length > 0) && (
    /なければ使えない|時にしか使えない|でなければ|がいるなら/.test(fullText)
  );
  flags.synergyLocked = hasSpecificLock || isTagNameCondition;

  // パソコン系アイテム
  if (card.supportType === 'アイテム' && name.includes('パソコン')) {
    flags.pcItem = true;
    if (/Debutホロメン.*ステージに出す/.test(fullText)) {
      if (fullText.includes('デッキに何枚でも入れられる')) {
        flags.pcUnlimitedDebut = true;
      } else {
        flags.pcDebutStage = true;
      }
    }
    if (/アーカイブのホロメン.*デッキに戻/.test(fullText)) {
      flags.pcArchiveRecycle = true;
    }
  }

  // 手札リフレッシュ（全戻し＋N枚ドロー）
  const refMatch = /手札すべてをデッキに戻してシャッフルする.*?(?:自分の)?デッキを(\d+)枚引/.exec(fullText);
  if (refMatch) {
    flags.refreshDraw = true;
    flags.drawCount = Math.max(flags.drawCount, Number(refMatch[1]));
  }

  // 通常ドロー枚数
  const drawMatch = /自分のデッキを(\d+)枚引/.exec(fullText);
  if (drawMatch) {
    flags.drawCount = Math.max(flags.drawCount, Number(drawMatch[1]));
  }

  // 汎用ドロー LIMITED（スタッフ/イベント）
  if (card.limited && !flags.synergyLocked && (flags.drawCount >= 3 || flags.refreshDraw)) {
    flags.drawStaffLimited = true;
  }

  // 汎用サーチ / トップ閲覧 LIMITED
  if (
    card.limited
    && !flags.synergyLocked
    && /自分のデッキ(?:から|の上から)/.test(fullText)
    && /(?:Debut|1st|2nd|LIMITED)/.test(fullText)
    && /手札に加える/.test(fullText)
  ) {
    flags.searchLimited = true;
  }

  // 妨害系（じゃあ敵だね / 凸待ち相当）
  if (/相手のセンターホロメンとバックホロメン1人を交代/.test(fullText)) {
    flags.disruptSwap = true;
  }
  if (/相手のコラボホロメンがいない時.*バックホロメン1人をコラボポジション/.test(fullText)) {
    flags.disruptForceCollab = true;
  }

  // 二段Bloom加速（ブルームステージ相当）
  if (/もう1回Bloomできる/.test(fullText) && !flags.synergyLocked) {
    flags.bloomAccel = true;
  }

  flags.genericSupport = !flags.synergyLocked && (
    flags.drawStaffLimited
    || flags.searchLimited
    || flags.pcItem
    || flags.disruptSwap
    || flags.disruptForceCollab
    || flags.bloomAccel
  );

  return flags;
}

/** 1カードの特徴量を抽出 */
function buildCardFeatures(card, tagCatalog, tagCanonMap) {
  const fullText = collectFullText(card);
  const refNames = extractRefNames(fullText);
  const refTags = extractRefTags(textWithoutSpaces(fullText), tagCatalog, tagCanonMap);
  const refColors = extractRefColors(fullText);
  const tags = Array.isArray(card.tags) ? [...card.tags] : [];
  // FLOW / GLOW の分割表記を統合タグとしても扱えるようにする
  if (tags.includes('FLOW') && tags.includes('GLOW') && !tags.includes('FLOW GLOW')) {
    tags.push('FLOW GLOW');
  }

  const artColors = {};
  let colorlessArtCost = 0;
  let artPower = 0;
  for (const art of card.arts || []) {
    if ((art.dmg || 0) > artPower) artPower = art.dmg || 0;
    for (const col of art.cost || []) {
      if (col === COLORLESS) {
        colorlessArtCost++;
      } else if (COLORS.includes(col)) {
        artColors[col] = (artColors[col] || 0) + 1;
      }
    }
  }

  return {
    number: card.number,
    kind: card.kind,
    category: categoryOf(card),
    supportType: card.supportType || null,
    limited: Boolean(card.limited),
    bloomLevel: card.bloomLevel || null,
    buzz: Boolean(card.buzz),
    unlimited: hasUnlimitedInDeck(card),
    colors: cardColorsOf(card),
    colorless: isColorlessCard(card),
    names: cardNamesOf(card),
    tags,
    tagLowers: tags.map((t) => t.toLowerCase()),
    refNames,
    refTags,
    refTagLowers: refTags.map((t) => t.toLowerCase()),
    refColors,
    artColors,
    colorlessArtCost,
    artPower,
    setPrefix: setPrefixOf(card.number),
    flags: classifySupport(card, fullText, refNames, refTags),
  };
}

/** #FLOW GLOW 等の空白入りタグ検索を補助しつつ元テキストを返す */
function textWithoutSpaces(text) {
  return text || '';
}

/** CardLibrary から解析済みインデックスを構築（WeakMap でメモ化） */
function getLibraryIndex(lib) {
  if (_indexCache.has(lib)) return _indexCache.get(lib);

  const validCards = [];
  for (const card of lib.byNumber.values()) {
    if (!card || isExcludedTeachingCard(card)) continue;
    const num = cardNumberOf(card);
    if (!num) continue;
    validCards.push(card);
  }
  validCards.sort((a, b) => a.number.localeCompare(b.number));

  // タグ辞書収集
  const tagSet = new Set();
  for (const card of validCards) {
    if (Array.isArray(card.tags)) {
      for (const t of card.tags) {
        if (t) tagSet.add(t);
      }
      if (card.tags.includes('FLOW') && card.tags.includes('GLOW')) {
        tagSet.add('FLOW GLOW');
      }
    }
  }
  const tagCatalog = [...tagSet]
    .map((tag) => ({
      tag,
      lower: tag.toLowerCase(),
      noBang: tag.endsWith('！') || tag.endsWith('!') ? tag.slice(0, -1).toLowerCase() : null,
    }))
    .sort((a, b) => b.lower.length - a.lower.length || a.tag.localeCompare(b.tag));
  const tagCanonMap = new Map(tagCatalog.map((e) => [e.lower, e.tag]));

  const oshis = new Map();
  const cheersByColor = new Map();
  const cheerCandidatesByColor = new Map();
  const mainCards = [];
  const mainByNumber = new Map();
  const features = new Map();
  const evolByName = new Map();
  const variantCountByKey = new Map(); // name|color|bloomLevel -> 同名同色同レベルのカード種数（バリアント数バイアス補正用）
  const tagFreq = new Map(); // tagLower -> 該当メインカード数（IDF算出用）
  const nameToTags = new Map(); // holomenName -> Map<tagLower, count>

  for (const card of validCards) {
    const feat = buildCardFeatures(card, tagCatalog, tagCanonMap);
    features.set(card.number, feat);

    if (card.kind === CardKind.OSHI) {
      oshis.set(card.number, card);
      continue;
    }
    if (card.kind === CardKind.CHEER) {
      const col = card.color;
      if (col) {
        if (!cheerCandidatesByColor.has(col)) cheerCandidatesByColor.set(col, []);
        cheerCandidatesByColor.get(col).push(card);
      }
      continue;
    }

    mainCards.push(card);
    mainByNumber.set(card.number, card);

    if (card.kind === CardKind.HOLOMEN) {
      const colKey = feat.colors.length > 0 ? feat.colors[0] : (feat.colorless ? COLORLESS : 'none');
      for (const nm of feat.names) {
        if (!evolByName.has(nm)) evolByName.set(nm, []);
        evolByName.get(nm).push(card);
        const vKey = `${nm}|${colKey}|${feat.bloomLevel || ''}`;
        variantCountByKey.set(vKey, (variantCountByKey.get(vKey) || 0) + 1);
        if (!nameToTags.has(nm)) nameToTags.set(nm, new Map());
        const tmap = nameToTags.get(nm);
        for (const tl of feat.tagLowers) {
          tmap.set(tl, (tmap.get(tl) || 0) + 1);
        }
      }
    }

    for (const tl of new Set(feat.tagLowers)) {
      tagFreq.set(tl, (tagFreq.get(tl) || 0) + 1);
    }
  }

  // 代表エールカード（基本エール hY0* を優先）を選定
  for (const [col, list] of cheerCandidatesByColor.entries()) {
    list.sort((a, b) => {
      const aBasic = /^hY0\d+-001$/.test(a.number) ? 0 : (a.name.endsWith('エール') ? 1 : 2);
      const bBasic = /^hY0\d+-001$/.test(b.number) ? 0 : (b.name.endsWith('エール') ? 1 : 2);
      if (aBasic !== bBasic) return aBasic - bBasic;
      return a.number.localeCompare(b.number);
    });
    cheersByColor.set(col, list[0]);
  }

  const index = {
    tagCatalog,
    tagCanonMap,
    oshis,
    cheersByColor,
    hasColorlessCheer: cheersByColor.has(COLORLESS),
    mainCards,
    mainByNumber,
    features,
    evolByName,
    variantCountByKey,
    tagFreq,
    nameToTags,
  };
  _indexCache.set(lib, index);
  return index;
}

/** 観測マップをプレーンオブジェクト（number/color -> 非負整数）に正規化 */
function normalizeCountMap(raw) {
  const out = {};
  if (!raw) return out;
  const entries = raw instanceof Map ? raw.entries() : Object.entries(raw);
  for (const [k, v] of entries) {
    const n = Math.floor(Number(v) || 0);
    if (k && n > 0) out[k] = n;
  }
  return out;
}

/** テンプレートデッキのカード構成を { [number]: count } に正規化 */
function normalizeTemplateCards(rawCards, lib) {
  const out = {};
  if (!rawCards) return out;
  if (Array.isArray(rawCards)) {
    for (const item of rawCards) {
      const id = typeof item === 'string' ? item : (item?.number || item?.id);
      if (!id) continue;
      const num = lib?.get(id)?.number || id.split('_')[0];
      if (num && num !== 'null') out[num] = (out[num] || 0) + 1;
    }
    return out;
  }
  for (const [k, v] of Object.entries(rawCards)) {
    const count = Math.floor(Number(v) || 0);
    if (count <= 0) continue;
    const card = lib?.getByNumber(k) || lib?.get(k);
    const num = card?.number || k.split('_')[0];
    if (num && num !== 'null') out[num] = (out[num] || 0) + count;
  }
  return out;
}

/** タグがアーキタイプ識別向けか（広すぎる地域タグ等を除外） */
function isSpecificTag(tag, canonMap) {
  if (!tag) return false;
  const canon = canonMap.get(tag.toLowerCase()) || tag;
  return !BROAD_TAGS.has(canon) && !BROAD_TAGS.has(tag);
}

/** ソフトマックス（数値安定化・決定論的） */
function softmax(items, scoreFn) {
  if (items.length === 0) return [];
  let maxS = -Infinity;
  const scores = items.map((it) => {
    const s = scoreFn(it);
    if (s > maxS) maxS = s;
    return s;
  });
  let sum = 0;
  const exps = scores.map((s) => {
    const e = Math.exp(Math.max(-30, s - maxS));
    sum += e;
    return e;
  });
  return items.map((it, i) => ({ item: it, score: scores[i], probability: sum > 0 ? exps[i] / sum : 0 }));
}

export class BeliefState {
  /**
   * @param {import('../cards.js').CardLibrary} lib
   * @param {object} [opts]
   */
  constructor(lib, opts = {}) {
    if (!lib || !lib.byNumber) {
      throw new Error('BeliefState: 有効な CardLibrary が必要です');
    }
    this.lib = lib;
    this.index = getLibraryIndex(lib);
    this.rules = opts.deckRules || lib.deckRules || DEFAULT_DECK_RULES;
    this.registry = opts.registry || null;
    this.profiles = Array.isArray(opts.profiles)
      ? opts.profiles.filter((p) => !p._disabled)
      : PROFILES.filter((p) => !p._disabled);
    this.deckTemplates = this._normalizeTemplates(opts.deckTemplates || []);

    // プロファイル間でのシグネチャ共有数（排他的なカードほど識別力を高くする）
    this._sigOwnerCount = new Map();
    for (const pr of this.profiles) {
      for (const num of pr.signature || []) {
        this._sigOwnerCount.set(num, (this._sigOwnerCount.get(num) || 0) + 1);
      }
    }

    this.oshiCard = null;
    this.oshiNumber = null;
    this.observedOppCards = {};
    this.observedOppCheers = {};
    this.defaultUnknownMain = opts.unknownMainCount ?? null;
    this.defaultUnknownCheer = opts.unknownCheerCount ?? null;

    this._posteriorCache = null;
    this.update(opts);
  }

  _normalizeTemplates(rawList) {
    const out = [];
    for (const tpl of rawList) {
      if (!tpl) continue;
      const cards = normalizeTemplateCards(tpl.cards || tpl.deck, this.lib);
      const oshiRaw = Array.isArray(tpl.oshi) ? tpl.oshi : (tpl.oshi ? [tpl.oshi] : []);
      const oshi = oshiRaw.map((x) => (typeof x === 'string' ? (this.lib.get(x)?.number || x.split('_')[0]) : x?.number)).filter(Boolean);
      const cheers = normalizeCountMap(tpl.cheers || tpl.yell);
      out.push({
        key: tpl.key || tpl.name || `tpl_${out.length}`,
        name: tpl.name || tpl.key || `template_${out.length}`,
        oshi,
        cards,
        cheers,
      });
    }
    return out;
  }

  /** 推し・観測カード・観測エールを更新する（KnowledgeTracker 互換） */
  update(opts = {}) {
    if ('oshiCard' in opts || 'oshi' in opts || 'oshiNumber' in opts) {
      const ref = opts.oshiCard ?? opts.oshi ?? opts.oshiNumber;
      this._setOshi(ref);
    }
    if (opts.knowledge) {
      this.observedOppCards = normalizeCountMap(opts.knowledge.observedOppCards);
      this.observedOppCheers = normalizeCountMap(opts.knowledge.observedOppCheers);
    }
    if ('observedOppCards' in opts) {
      this.observedOppCards = normalizeCountMap(opts.observedOppCards);
    }
    if ('observedOppCheers' in opts) {
      this.observedOppCheers = normalizeCountMap(opts.observedOppCheers);
    }
    if ('unknownMainCount' in opts) {
      this.defaultUnknownMain = opts.unknownMainCount ?? null;
    }
    if ('unknownCheerCount' in opts) {
      this.defaultUnknownCheer = opts.unknownCheerCount ?? null;
    }
    this._posteriorCache = null;
    return this;
  }

  _setOshi(ref) {
    if (!ref) {
      this.oshiCard = null;
      this.oshiNumber = null;
      return;
    }
    if (typeof ref === 'string') {
      const card = this.index.oshis.get(ref) || this.lib.getByNumber(ref) || this.lib.get(ref);
      this.oshiCard = card || null;
      this.oshiNumber = card?.number || ref.split('_')[0] || null;
      return;
    }
    const num = cardNumberOf(ref);
    this.oshiCard = this.index.oshis.get(num) || ref;
    this.oshiNumber = num;
  }

  /** メインカード観測を追加記録する */
  observeCard(numberOrCard, count = 1) {
    const num = typeof numberOrCard === 'string'
      ? (this.lib.getByNumber(numberOrCard)?.number || this.lib.get(numberOrCard)?.number || numberOrCard)
      : cardNumberOf(numberOrCard);
    if (!num) return this;
    const card = this.index.mainByNumber.get(num);
    if (!card) return this; // 推し/エール/除外カードはメイン観測に含めない
    this.observedOppCards[num] = (this.observedOppCards[num] || 0) + Math.max(0, Math.floor(count));
    if (this.observedOppCards[num] === 0) delete this.observedOppCards[num];
    this._posteriorCache = null;
    return this;
  }

  /** エール観測を追加記録する */
  observeCheer(colorOrCard, count = 1) {
    const col = typeof colorOrCard === 'string' ? colorOrCard : colorOrCard?.color;
    if (!col) return this;
    this.observedOppCheers[col] = (this.observedOppCheers[col] || 0) + Math.max(0, Math.floor(count));
    if (this.observedOppCheers[col] === 0) delete this.observedOppCheers[col];
    this._posteriorCache = null;
    return this;
  }

  /** カード番号の残り採用可能上限枚数を返す（ルール厳守） */
  getRemainCap(number) {
    const card = this.index.mainByNumber.get(number);
    if (!card) return 0;
    const banned = this.rules.banned || {};
    if (banned[number]) return 0;
    const obs = this.observedOppCards[number] || 0;
    const limit1 = this.rules.limit1 || {};
    if (limit1[number]) return Math.max(0, 1 - obs);
    const feat = this.index.features.get(number);
    if (feat?.unlimited) return Infinity;
    const maxCopies = this.rules.maxCopies ?? 4;
    return Math.max(0, maxCopies - obs);
  }

  /** 推しの特徴量＋同名ホロメンから推定したタグ集合を取得 */
  _getOshiContext() {
    if (!this.oshiCard) {
      return {
        card: null,
        number: null,
        names: [],
        colors: [],
        refNames: [],
        refTags: [],
        refTagLowers: [],
        refColors: [],
        inferredTags: [],
        inferredTagLowers: [],
        setPrefix: '',
      };
    }
    const feat = this.index.features.get(this.oshiCard.number)
      || buildCardFeatures(this.oshiCard, this.index.tagCatalog, this.index.tagCanonMap);
    const names = feat.names;
    const inferredSet = new Set();
    // 推しカード自体は tags: null のため、同名ホロメン（同色優先）の固有タグを補完
    for (const nm of names) {
      const tmap = this.index.nameToTags.get(nm);
      if (!tmap) continue;
      for (const [tl] of tmap.entries()) {
        const canon = this.index.tagCanonMap.get(tl) || tl;
        if (isSpecificTag(canon, this.index.tagCanonMap)) {
          inferredSet.add(canon);
        }
      }
    }
    const inferredTags = [...inferredSet];
    return {
      card: this.oshiCard,
      number: this.oshiCard.number,
      names,
      colors: feat.colors,
      refNames: feat.refNames,
      refTags: feat.refTags,
      refTagLowers: feat.refTagLowers,
      refColors: feat.refColors,
      inferredTags,
      inferredTagLowers: inferredTags.map((t) => t.toLowerCase()),
      setPrefix: feat.setPrefix,
    };
  }

  /** 観測カード群の集計サマリ（矛盾検知・進化ライン・シナジー元・エール要求色） */
  _summarizeObserved(oshiCtx) {
    const obsEntries = [];
    let totalObservedMain = 0;
    const obsCatCounts = { Debut: 0, '1st': 0, '2nd': 0, Spot: 0, support: 0 };
    const obsHolomenNames = new Set();
    const obsHolomenColors = new Set();
    let obsMatchesOshiLine = 0;
    let obsNonOshiDistinctLines = 0;
    const nonOshiNamesSeen = new Set();
    let obsUnlimitedDebutCount = 0;
    let obsTotalDebutCount = 0;

    const synNames = new Set();
    const synTagLowers = new Set();
    const synNumbers = new Set();
    const obsDirectTagLowers = new Set();
    const obsRefTagLowers = new Set();
    const obsSetColors = new Map(); // setPrefix -> Set<color>

    for (const [num, count] of Object.entries(this.observedOppCards)) {
      const card = this.index.mainByNumber.get(num);
      const feat = this.index.features.get(num);
      if (!card || !feat || count <= 0) continue;

      obsEntries.push({ number: num, count, card, feat });
      totalObservedMain += count;
      obsCatCounts[feat.category] = (obsCatCounts[feat.category] || 0) + count;

      if (feat.unlimited && feat.category === 'Debut') {
        obsUnlimitedDebutCount += count;
      }
      if (feat.category === 'Debut') obsTotalDebutCount += count;

      if (card.kind === CardKind.HOLOMEN) {
        let matchesOshi = false;
        for (const nm of feat.names) {
          obsHolomenNames.add(nm);
          if (oshiCtx.names.includes(nm) || oshiCtx.refNames.includes(nm)) {
            matchesOshi = true;
          }
        }
        if (matchesOshi) {
          obsMatchesOshiLine += count;
        } else if (!feat.colorless || feat.bloomLevel !== 'Spot') {
          const rep = card.name;
          if (!nonOshiNamesSeen.has(rep)) {
            nonOshiNamesSeen.add(rep);
            obsNonOshiDistinctLines++;
          }
        }
        for (const col of feat.colors) {
          obsHolomenColors.add(col);
          if (!obsSetColors.has(feat.setPrefix)) obsSetColors.set(feat.setPrefix, new Set());
          obsSetColors.get(feat.setPrefix).add(col);
        }
      }

      // テキスト内参照＋カード定義 ai.synergyWith の収集
      for (const rn of feat.refNames) synNames.add(rn);
      for (const rt of feat.refTagLowers) {
        obsRefTagLowers.add(rt);
        synTagLowers.add(rt);
      }
      for (const tl of feat.tagLowers) {
        const canon = this.index.tagCanonMap.get(tl) || tl;
        if (isSpecificTag(canon, this.index.tagCanonMap)) {
          obsDirectTagLowers.add(tl);
        }
      }
      const aiHint = this.registry?.get(num)?.ai;
      if (aiHint?.synergyWith) {
        for (const nm of aiHint.synergyWith.names || []) synNames.add(nm);
        for (const tg of aiHint.synergyWith.tags || []) synTagLowers.add(tg.replace(/^#/, '').toLowerCase());
        for (const sn of aiHint.synergyWith.numbers || []) synNumbers.add(sn);
      }
    }

    const totalObservedCheers = Object.values(this.observedOppCheers).reduce((s, n) => s + n, 0);
    const oshiLineContradicted = obsEntries.some((e) => e.card.kind === CardKind.HOLOMEN)
      && obsMatchesOshiLine === 0
      && (obsNonOshiDistinctLines >= 1 && (obsCatCounts.Debut + obsCatCounts['1st'] + obsCatCounts['2nd']) >= 2);

    return {
      obsEntries,
      totalObservedMain,
      totalObservedCheers,
      obsCatCounts,
      obsHolomenNames,
      obsHolomenColors,
      obsMatchesOshiLine,
      obsNonOshiDistinctLines,
      obsUnlimitedDebutCount,
      obsTotalDebutCount,
      oshiLineContradicted,
      synNames,
      synTagLowers,
      synNumbers,
      obsDirectTagLowers,
      obsRefTagLowers,
      obsSetColors,
    };
  }

  /** プロファイル（＋generic 仮説）の事後分布を計算 */
  _computeProfilePosterior(oshiCtx, obsSum) {
    const hypotheses = [];
    let anyOshiMatched = false;
    const profiles = this.profiles.filter((pr) => !pr.requireOshi || pr.oshi?.includes(oshiCtx.number));

    for (const pr of profiles) {
      const oshiMatched = Boolean(oshiCtx.number && (pr.oshi || []).includes(oshiCtx.number));
      if (oshiMatched) anyOshiMatched = true;

      let score = oshiMatched ? 4.5 : -0.5;
      const matchedSignature = [];
      const lineNames = new Set();
      const lineColors = new Set();
      for (const l of pr.lines || []) {
        for (const nm of l.names || []) lineNames.add(nm);
        for (const col of l.colors || []) lineColors.add(col);
      }
      const sigSet = new Set(pr.signature || []);
      const keySet = new Set(pr.keyCards || []);

      // 観測カードとの整合・矛盾評価
      const seenLineGroups = new Set();
      let offProfileHolomenPenalty = 0;

      for (const { number, count, card, feat } of obsSum.obsEntries) {
        const owners = this._sigOwnerCount.get(number) || 1;
        // 他プロファイルと共有されない排他的カードほど高い識別力を持つ
        const exclusivity = 1 + 0.7 / owners;

        if (sigSet.has(number)) {
          matchedSignature.push(number);
          score += 3.3 * exclusivity + 0.25 * Math.min(count - 1, 2);
        } else if (keySet.has(number)) {
          score += 2.2 * exclusivity;
        }

        if (card.kind === CardKind.HOLOMEN) {
          let lineIdx = -1;
          for (let i = 0; i < (pr.lines || []).length; i++) {
            const ln = pr.lines[i];
            if (feat.names.some((nm) => (ln.names || []).includes(nm))) {
              lineIdx = i;
              break;
            }
          }
          if (lineIdx >= 0) {
            const ln = pr.lines[lineIdx];
            const colorOk = feat.colorless || (ln.colors || []).length === 0
              || feat.colors.some((col) => (ln.colors || []).includes(col));
            if (colorOk) {
              if (!seenLineGroups.has(lineIdx)) {
                seenLineGroups.add(lineIdx);
                // 特にサブライン（2ライン目）の一致はアーキタイプ識別の決定打
                score += lineIdx > 0 ? 3.8 : 0.8;
              }
              if (!sigSet.has(number) && !keySet.has(number)) {
                score += feat.bloomLevel === '2nd' ? 1.4 : (feat.bloomLevel === '1st' ? 0.9 : 0.35);
              }
            } else {
              // 同名でも色違いのカード（例: 青ラミィ vs 黄ラミィ、赤ルイDebutタッチは軽微）
              score -= feat.bloomLevel === 'Debut' ? 0.15 : 1.1;
            }
          } else if (!(feat.colorless && feat.bloomLevel === 'Spot')) {
            // プロファイルに含まれない別ホロメンを観測 → 矛盾ペナルティ
            const p = feat.bloomLevel === '2nd' ? 2.6 : (feat.bloomLevel === '1st' ? 2.1 : 1.3);
            offProfileHolomenPenalty += p;
          }
        }
      }
      score -= Math.min(offProfileHolomenPenalty, 8.0);

      // 観測エールとの色整合
      for (const [col, cnt] of Object.entries(this.observedOppCheers)) {
        if (col === COLORLESS || cnt <= 0) continue;
        if (lineColors.has(col)) {
          score += lineColors.size > 1 ? 1.4 * Math.min(cnt, 3) : 0.4 * Math.min(cnt, 2);
        } else if (lineColors.size > 0) {
          score -= 1.8 * Math.min(cnt, 3);
        }
      }

      // 多数観測しても第2ラインが全く見えない場合、単一ライン型をわずかに優先（塩ルイ/月ルイ vs るい単）
      if ((pr.lines || []).length > 1 && seenLineGroups.size === 1 && obsSum.obsEntries.length >= 4) {
        score -= 0.7;
      }

      hypotheses.push({
        profile: pr,
        key: pr.key,
        name: pr.name,
        matchedSignature,
        rawScore: score,
      });
    }

    // generic（未登録プロファイル／新弾／改造デッキ）仮説
    let genericScore = anyOshiMatched ? 1.2 : 5.2;
    if (obsSum.oshiLineContradicted) genericScore += 2.0;
    // 未登録新弾セットのカードが観測されたら generic を優位化
    const knownProfileCards = new Set();
    for (const pr of profiles) {
      for (const n of pr.signature || []) knownProfileCards.add(n);
      for (const n of pr.keyCards || []) knownProfileCards.add(n);
    }
    let unknownCardHits = 0;
    for (const e of obsSum.obsEntries) {
      if (!knownProfileCards.has(e.number) && /^(?:hBP09|hBP10|hEB01|hSD2\d)/.test(e.number)) {
        unknownCardHits++;
      }
    }
    genericScore += unknownCardHits * 1.4;

    hypotheses.push({
      profile: null,
      key: 'generic',
      name: '汎用推定（テキスト・色・タグ）',
      matchedSignature: [],
      rawScore: genericScore,
    });

    const normed = softmax(hypotheses, (h) => h.rawScore);
    return normed
      .map((x) => ({
        profile: x.item.profile,
        key: x.item.key,
        name: x.item.name,
        score: Number(x.score.toFixed(4)),
        probability: x.probability,
        matchedSignature: x.item.matchedSignature,
      }))
      .sort((a, b) => b.probability - a.probability || a.key.localeCompare(b.key));
  }

  /** オプションで渡されたデッキテンプレートの事後重み */
  _computeTemplatePosterior(oshiCtx, obsSum) {
    if (this.deckTemplates.length === 0) return [];
    const scored = softmax(this.deckTemplates, (tpl) => {
      let s = 0;
      if (oshiCtx.number && tpl.oshi.includes(oshiCtx.number)) s += 4.5;
      for (const { number, count } of obsSum.obsEntries) {
        const tc = tpl.cards[number] || 0;
        if (tc > 0) s += 2.2 + 0.35 * Math.min(count, tc);
        else s -= 0.7;
      }
      for (const [col, cnt] of Object.entries(this.observedOppCheers)) {
        const tc = tpl.cheers[col] || 0;
        if (tc > 0) s += 0.6 * Math.min(cnt, tc);
        else s -= 1.0 * Math.min(cnt, 3);
      }
      return s;
    });
    return scored.map((x) => ({ template: x.item, probability: x.probability }));
  }

  /** エール色分布のディリクレ平滑化事後分布 */
  _computeCheerPosterior(oshiCtx, obsSum, profilePosterior) {
    const activeColors = [...COLORS];
    if (this.index.hasColorlessCheer || (this.observedOppCheers[COLORLESS] || 0) > 0) {
      activeColors.push(COLORLESS);
    }

    const priorAlpha = {};
    for (const col of activeColors) priorAlpha[col] = 0.22;

    // 1) 推し色プライア（観測が明確に矛盾していれば減衰）
    const totalObsCheers = obsSum.totalObservedCheers;
    const oshiCheerObs = oshiCtx.colors.reduce((s, c) => s + (this.observedOppCheers[c] || 0), 0);
    let oshiCheerWeight = 2.6;
    if (totalObsCheers >= 3 && oshiCheerObs === 0) oshiCheerWeight *= 0.15;
    else if (obsSum.oshiLineContradicted) oshiCheerWeight *= 0.25;
    if (oshiCtx.colors.length > 0) {
      const share = oshiCheerWeight / oshiCtx.colors.length;
      for (const col of oshiCtx.colors) {
        if (col in priorAlpha) priorAlpha[col] += share;
      }
    }

    // 2) プロファイル事後分布からの色プライア
    for (const prEntry of profilePosterior) {
      if (!prEntry.profile || prEntry.probability < 0.01) continue;
      const colorCounts = new Map();
      const lines = prEntry.profile.lines || [];
      for (let i = 0; i < lines.length; i++) {
        const weight = i === 0 ? 1.0 : 0.7;
        for (const col of lines[i].colors || []) {
          colorCounts.set(col, (colorCounts.get(col) || 0) + weight);
        }
      }
      const totalW = [...colorCounts.values()].reduce((s, v) => s + v, 0);
      if (totalW > 0) {
        for (const [col, cw] of colorCounts.entries()) {
          if (col in priorAlpha) priorAlpha[col] += 4.6 * prEntry.probability * (cw / totalW);
        }
      }
    }

    // 3) 観測ホロメンのアーツ要求色（＋カード色）からの需要反映
    let colorlessArtDemand = 0;
    for (const { count, card, feat } of obsSum.obsEntries) {
      if (card.kind !== CardKind.HOLOMEN) continue;
      const mult = Math.min(count, 4);
      const artCols = Object.entries(feat.artColors);
      const artColSum = artCols.reduce((s, [, v]) => s + v, 0);
      if (artColSum > 0) {
        for (const [col, v] of artCols) {
          if (col in priorAlpha) priorAlpha[col] += 1.6 * mult * (v / artColSum);
        }
      }
      colorlessArtDemand += feat.colorlessArtCost * mult;
      if (feat.colors.length > 0) {
        const cShare = (0.75 * mult) / feat.colors.length;
        for (const col of feat.colors) {
          if (col in priorAlpha) priorAlpha[col] += cShare;
        }
      }
    }

    // 4) 観測エールのディリクレ事後更新: postAlpha[c] = priorAlpha[c] + obs[c]
    const postAlpha = {};
    let sumAlpha = 0;
    for (const col of activeColors) {
      const obs = this.observedOppCheers[col] || 0;
      // 観測されたエール色の強い情報量を反映（無色存在の有無もそのまま反映）
      postAlpha[col] = priorAlpha[col] + obs * 1.4;
      sumAlpha += postAlpha[col];
    }

    const probs = {};
    for (const col of activeColors) {
      probs[col] = sumAlpha > 0 ? postAlpha[col] / sumAlpha : 0;
    }
    if (!(COLORLESS in probs)) probs[COLORLESS] = 0;

    return {
      activeColors,
      hasColorlessCheer: activeColors.includes(COLORLESS),
      colorlessArtDemand,
      priorAlpha,
      postAlpha,
      probs,
    };
  }

  /** 全メインカードの事後重み・残り上限を計算しキャッシュする */
  _ensurePosterior() {
    if (this._posteriorCache) return this._posteriorCache;

    const oshiCtx = this._getOshiContext();
    const obsSum = this._summarizeObserved(oshiCtx);
    const profilePosterior = this._computeProfilePosterior(oshiCtx, obsSum);
    const templatePosterior = this._computeTemplatePosterior(oshiCtx, obsSum);
    const cheerPosterior = this._computeCheerPosterior(oshiCtx, obsSum, profilePosterior);

    // プロファイル由来スコアを高速ルックアップに展開
    const profKeyBonus = new Map();
    const profSigBonus = new Map();
    const profLineTargets = []; // [{ names:Set, colors:Set, prob }]
    for (const entry of profilePosterior) {
      if (!entry.profile || entry.probability < 0.005) continue;
      for (const n of entry.profile.keyCards || []) {
        profKeyBonus.set(n, (profKeyBonus.get(n) || 0) + 14.0 * entry.probability);
      }
      for (const n of entry.profile.signature || []) {
        profSigBonus.set(n, (profSigBonus.get(n) || 0) + 12.0 * entry.probability);
      }
      for (let li = 0; li < (entry.profile.lines || []).length; li++) {
        const ln = entry.profile.lines[li];
        profLineTargets.push({
          names: new Set(ln.names || []),
          colors: new Set(ln.colors || []),
          prob: entry.probability,
          lineIdx: li,
        });
      }
    }

    // テンプレート由来スコア
    const tplBonus = new Map();
    for (const tp of templatePosterior) {
      if (tp.probability < 0.005) continue;
      for (const [num, cnt] of Object.entries(tp.template.cards)) {
        tplBonus.set(num, (tplBonus.get(num) || 0) + Math.min(cnt, 4) * 4.0 * tp.probability);
      }
    }

    // フレンドリーパソコン用に、無制限 Debut が強力候補かどうかの判定
    const hasUnlimitedEvidence = obsSum.obsUnlimitedDebutCount > 0 || obsSum.obsTotalDebutCount >= 10;

    // 観測済みホロメンの名称・色・レベル情報を事前集計（進化ライン補完の高速化）
    const obsByName = new Map(); // name -> [{ count, card, feat }]
    for (const e of obsSum.obsEntries) {
      if (e.card.kind !== CardKind.HOLOMEN) continue;
      for (const nm of e.feat.names) {
        if (!obsByName.has(nm)) obsByName.set(nm, []);
        obsByName.get(nm).push(e);
      }
    }

    const weights = new Map(); // number -> number
    const remainCaps = new Map(); // number -> number | Infinity
    const oshiPriorScale = obsSum.oshiLineContradicted ? 0.25 : 1.0;

    for (const card of this.index.mainCards) {
      const num = card.number;
      const remainCap = this.getRemainCap(num);
      remainCaps.set(num, remainCap);
      if (remainCap <= 0) {
        weights.set(num, 0);
        continue;
      }

      const feat = this.index.features.get(num);
      const obs = this.observedOppCards[num] || 0;

      // 1) 微小なベース事前重み（未観測の無関係カードは低く保ち S/N 比を高める）
      let w = 0.05;
      if (card.kind === CardKind.HOLOMEN) {
        w = feat.bloomLevel === 'Debut' ? 0.08
          : feat.bloomLevel === '1st' ? 0.07
          : feat.bloomLevel === '2nd' ? 0.06 : 0.04;
      } else if (feat.flags.synergyLocked) {
        w = 0.008;
      }

      // 任意 ai.roleTags（CardLibrary/EffectRegistry 連携）
      const aiHint = this.registry?.get(num)?.ai;
      if (aiHint?.roleTags?.length) {
        if (aiHint.roleTags.includes('search') || aiHint.roleTags.includes('draw')) w += 0.6;
        if (aiHint.roleTags.includes('disrupt') || aiHint.roleTags.includes('finisher')) w += 0.4;
      }

      // 2) 汎用必須サポートの事前重み
      if (card.kind === CardKind.SUPPORT) {
        const fl = feat.flags;
        if (fl.pcDebutStage) w += 5.5;
        if (fl.pcArchiveRecycle) w += 2.6;
        if (fl.pcUnlimitedDebut) w += hasUnlimitedEvidence ? 4.2 : 1.3;
        if (fl.pcItem && !fl.pcDebutStage && !fl.pcArchiveRecycle && !fl.pcUnlimitedDebut) w += 1.8;
        if (fl.drawStaffLimited) {
          w += fl.refreshDraw ? 3.2 : (fl.drawCount >= 3 ? 5.0 : 3.2);
        }
        if (fl.searchLimited) w += 3.2;
        if (fl.disruptSwap) w += 3.4;
        if (fl.disruptForceCollab) w += 1.8;
        if (fl.bloomAccel) w += 1.5;
      }

      // 3) 推しホロメン事前重み（未登録新弾でもテキスト・色・タグ解析で高精度推定）
      if (oshiCtx.card) {
        if (card.kind === CardKind.HOLOMEN) {
          const matchesOshiName = feat.names.some(
            (nm) => oshiCtx.names.includes(nm) || oshiCtx.refNames.includes(nm),
          );
          if (matchesOshiName) {
            const colorMatch = feat.colorless
              || oshiCtx.colors.length === 0
              || feat.colors.some((col) => oshiCtx.colors.includes(col));
            if (colorMatch) {
              let ow = feat.bloomLevel === '2nd' ? 12.0
                : feat.bloomLevel === '1st' ? 11.0
                : feat.bloomLevel === 'Debut' ? 10.0 : 4.0;
              // 推しと同一セット（例: hBP09-007 黄ラミィ × hBP09-077..083）を優先
              if (oshiCtx.setPrefix && feat.setPrefix === oshiCtx.setPrefix) ow += 3.5;
              // 推しの参照 #タグ / 〈名称〉 と同じギミックをテキストに含むカード（新弾専用ライン）
              if (feat.refTagLowers.some((rt) => oshiCtx.refTagLowers.includes(rt))) ow += 3.2;
              if (feat.refNames.some((rn) => oshiCtx.refNames.includes(rn) && !oshiCtx.names.includes(rn))) ow += 2.2;
              w += ow * oshiPriorScale;
            } else {
              // 同名だが別色（例: 赤ルイDebutタッチは少量許容、別色2ndは低重み）
              w += (feat.bloomLevel === 'Debut' ? 1.8 : 0.5) * oshiPriorScale;
            }
          } else if (
            feat.tagLowers.some((tl) => oshiCtx.refTagLowers.includes(tl))
            || (feat.colors.some((col) => oshiCtx.colors.includes(col))
              && feat.tagLowers.some((tl) => oshiCtx.inferredTagLowers.includes(tl) && (this.index.tagFreq.get(tl) || 999) <= 25))
          ) {
            w += 1.2 * oshiPriorScale;
          }
        } else {
          // サポートカード × 推しシナジー
          let sw = 0;
          if (feat.names.some((nm) => oshiCtx.refNames.includes(nm))) {
            sw += 11.0; // 例: ノエルの〈牛丼〉、莉々華の〈限界飯〉、こよりの〈こよりの助手くん〉
          }
          if (feat.tagLowers.some((tl) => oshiCtx.refTagLowers.includes(tl))) {
            sw += 11.0; // 例: ラミィの #ラミィのお酒、アキの #恐竜、カエラの #カエラ'sアームズ
          }
          if (feat.refNames.some((rn) => oshiCtx.names.includes(rn))) {
            sw += feat.setPrefix === oshiCtx.setPrefix ? 8.5 : 5.0; // 例: 〈ルイ友〉、〈雪民〉
          }
          if (feat.refTagLowers.some((rt) => oshiCtx.refTagLowers.includes(rt))) {
            sw += 6.0;
          } else if (feat.refTagLowers.some((rt) => oshiCtx.inferredTagLowers.includes(rt))) {
            sw += 4.2; // 例: #秘密結社holoX 参照の〈山田ルイ54世〉
          }
          if (sw > 0) w += sw * (obsSum.oshiLineContradicted ? 0.5 : 1.0);
        }
      }

      // バリアント数バイアス補正（同キャラ同色同レベルの収録種数が多いほど未確認バリアントの単体配分を抑える）
      let variantFactor = 1.0;
      if (card.kind === CardKind.HOLOMEN && obs === 0 && !profSigBonus.has(num) && !profKeyBonus.has(num)) {
        const colKey = feat.colors.length > 0 ? feat.colors[0] : (feat.colorless ? COLORLESS : 'none');
        const vCnt = this.index.variantCountByKey.get(`${card.name}|${colKey}|${feat.bloomLevel || ''}`) || 1;
        variantFactor = 1 / Math.pow(Math.max(1, vCnt / 2), 0.75);
      }

      // 4) プロファイル事後分布による重み加算
      let matchedProfLineProb = 0;
      const isProfCore = profSigBonus.has(num) || profKeyBonus.has(num);
      if (profKeyBonus.has(num)) w += profKeyBonus.get(num);
      if (profSigBonus.has(num)) w += profSigBonus.get(num);
      if (card.kind === CardKind.HOLOMEN && profLineTargets.length > 0) {
        let lineW = 0;
        for (const lt of profLineTargets) {
          if (!feat.names.some((nm) => lt.names.has(nm))) continue;
          const colorOk = feat.colorless || lt.colors.size === 0
            || feat.colors.some((col) => lt.colors.has(col));
          if (!colorOk) continue;
          matchedProfLineProb += lt.prob;
          const lvl = feat.bloomLevel === '2nd' ? 9.5
            : feat.bloomLevel === '1st' ? 8.5
            : feat.bloomLevel === 'Debut' ? 8.0 : 3.0;
          // 複数ライン型プロファイルの未確認・非シグネチャのサブライン別型への過剰配分を抑える
          const subDamp = (lt.lineIdx > 0 && obs === 0 && !isProfCore) ? 0.55 : 1.0;
          lineW += lvl * lt.prob * subDamp;
        }
        w += lineW * variantFactor;
      }

      // 5) テンプレート事後分布（オプション指定時）
      if (tplBonus.has(num)) w += tplBonus.get(num);

      // 6) 観測済みカードのベイズ更新
      // 6a) 進化ライン補完（2nd観測→Debut/1stブースト、Debut複数観測→1st/2ndブースト）
      // ※高確信プロファイルが既に同ラインを覆っている場合、未確認の別型バリアントへの過剰希釈を抑える
      if (card.kind === CardKind.HOLOMEN) {
        let evoBoost = 0;
        const seenObs = new Set();
        // 高確信プロファイルが既に同ラインを覆っている場合、進化補完の二重加算・未確認別型への拡散を抑える
        const unconfirmedOffCore = (obs === 0 && !isProfCore && matchedProfLineProb >= 0.4) ? 0.35 : 1.0;
        const profDamp = (obs > 0 ? 0.35 : 1.0) * (1.0 - 0.55 * Math.min(1.0, matchedProfLineProb)) * unconfirmedOffCore;
        for (const nm of feat.names) {
          const list = obsByName.get(nm);
          if (!list) continue;
          for (const oe of list) {
            if (seenObs.has(oe.number) || oe.number === num) continue;
            seenObs.add(oe.number);
            const sameCol = feat.colorless || oe.feat.colorless
              || feat.colors.some((col) => oe.feat.colors.includes(col));
            const colorFactor = sameCol ? 1.0 : 0.16;
            const scale = 1 + 0.45 * Math.min(oe.count - 1, 3);
            const sameSet = feat.setPrefix === oe.feat.setPrefix ? 1.55 : 0.6;
            const sharedRef = feat.refTagLowers.some((rt) => oe.feat.refTagLowers.includes(rt)) ? 1.35 : 1.0;

            let raw = 0;
            if (oe.feat.bloomLevel === '2nd') {
              // 2ndが見えたら対応する Debut/1st を強く補完。別の未観測2ndへの拡散は抑える
              raw = feat.bloomLevel === '1st' ? 11.0
                : feat.bloomLevel === 'Debut' ? 9.8
                : feat.bloomLevel === '2nd' ? 0.9 : 0.8;
            } else if (oe.feat.bloomLevel === '1st') {
              raw = feat.bloomLevel === '2nd' ? 11.0
                : feat.bloomLevel === 'Debut' ? 8.8
                : feat.bloomLevel === '1st' ? 1.2 : 0.8;
            } else if (oe.feat.bloomLevel === 'Debut') {
              raw = feat.bloomLevel === '2nd' ? 10.5
                : feat.bloomLevel === '1st' ? 9.2
                : feat.bloomLevel === 'Debut' ? 1.4 : 0.8;
            }
            evoBoost += raw * scale * colorFactor * sameSet * sharedRef * profDamp * variantFactor;
          }
        }
        w += Math.min(evoBoost, 32.0);
      }

      // 6b) 観測カードの参照名称・参照タグ・ai.synergyWith によるシナジーブースト
      let synBoost = 0;
      if (obsSum.synNumbers.has(num)) synBoost += 10.0;
      if (feat.names.some((nm) => obsSum.synNames.has(nm))) synBoost += 7.5;
      // 参照タグは出現カード数(IDF)で重み付けし、#秘密結社holoX 等の広域ユニットタグによる無関係キャラ拡散を防ぐ
      for (const tl of feat.tagLowers) {
        if (obsSum.synTagLowers.has(tl)) {
          const freq = this.index.tagFreq.get(tl) || 999;
          if (freq <= 12) synBoost += 7.5;
          else if (freq <= 30) synBoost += 2.2;
          else if (obsSum.obsHolomenColors.size === 0 || feat.colors.some((c) => obsSum.obsHolomenColors.has(c))) {
            synBoost += 0.5;
          }
        }
      }
      // 観測されたテーマタグ（出現カード数 <= 12 の狭域タグ）を参照・共有するカード
      for (const tl of feat.refTagLowers) {
        if (obsSum.obsDirectTagLowers.has(tl)) {
          const freq = this.index.tagFreq.get(tl) || 999;
          synBoost += freq <= 12 ? 7.0 : (freq <= 45 ? 3.5 : 1.2);
        }
      }
      for (const tl of feat.tagLowers) {
        if (obsSum.obsDirectTagLowers.has(tl)) {
          const freq = this.index.tagFreq.get(tl) || 999;
          if (freq <= 12) synBoost += 6.5;
        }
      }
      // 観測ホロメン名を参照するサポート（例: シオン/ムーナ/アキ/ラミィ専用サポート）
      if (card.kind === CardKind.SUPPORT && feat.refNames.some((rn) => obsSum.obsHolomenNames.has(rn))) {
        synBoost += 5.5;
      }
      // 観測ホロメンと同セット・同色のカードに穏やかな補完
      if (card.kind === CardKind.HOLOMEN && obsSum.obsSetColors.has(feat.setPrefix)) {
        const cols = obsSum.obsSetColors.get(feat.setPrefix);
        if (feat.colors.some((col) => cols.has(col))) synBoost += 0.6;
      }
      w += Math.min(synBoost, 22.0);

      // 6c) 既に観測された実採用カードの残り同名枚数継続（デッキ採用確定札を未確認バリアントより優遇）
      if (obs > 0) {
        const cont = card.kind === CardKind.HOLOMEN
          ? (feat.bloomLevel === '2nd' ? 8.0 : feat.bloomLevel === '1st' ? 7.0 : 6.5)
          : 6.5;
        const mult = feat.unlimited ? (1 + 0.65 * Math.min(obs, 12)) : (1 + 0.2 * Math.min(obs - 1, 2));
        w = w * 1.45 + cont * mult;
      }

      weights.set(num, Math.max(0, w));
    }

    this._posteriorCache = {
      oshiCtx,
      obsSum,
      profilePosterior,
      templatePosterior,
      cheerPosterior,
      weights,
      remainCaps,
    };
    return this._posteriorCache;
  }

  /** カテゴリ別の残り目標枚数（観測状況＋無制限Debut検出に応じてソフト調整） */
  _computeCategoryTargets(obsSum, unknownMainCount) {
    const base = { ...DEFAULT_CATEGORY_TARGETS };
    // 大量の Debut（無制限Debut 等）が観測されていたら目標配分を動的に寄せる
    if (obsSum.obsUnlimitedDebutCount >= 4 || obsSum.obsTotalDebutCount >= 12) {
      const extraDebut = Math.min(18, Math.max(obsSum.obsUnlimitedDebutCount, obsSum.obsTotalDebutCount - 8));
      base.Debut += extraDebut;
      base.support = Math.max(4, base.support - Math.round(extraDebut * 0.65));
      base['1st'] = Math.max(4, base['1st'] - Math.round(extraDebut * 0.25));
      base['2nd'] = Math.max(2, base['2nd'] - Math.round(extraDebut * 0.1));
    }
    const rem = {};
    let remSum = 0;
    for (const cat of Object.keys(base)) {
      const v = Math.max(cat === 'Spot' ? 0 : 1, base[cat] - (obsSum.obsCatCounts[cat] || 0));
      rem[cat] = v;
      remSum += v;
    }
    const out = {};
    for (const cat of Object.keys(rem)) {
      out[cat] = remSum > 0 ? (rem[cat] / remSum) * unknownMainCount : 0;
    }
    return out;
  }

  /** 残り未知メイン枚数を解決 */
  _resolveUnknownMainCount(override) {
    if (override != null) return Math.max(0, Math.floor(override));
    if (this.defaultUnknownMain != null) return Math.max(0, Math.floor(this.defaultUnknownMain));
    const totalObs = Object.values(this.observedOppCards).reduce((s, n) => s + n, 0);
    return Math.max(0, (this.rules.sizes?.main ?? DECK_SIZE) - totalObs);
  }

  /** 残り未知エール枚数を解決 */
  _resolveUnknownCheerCount(override) {
    if (override != null) return Math.max(0, Math.floor(override));
    if (this.defaultUnknownCheer != null) return Math.max(0, Math.floor(this.defaultUnknownCheer));
    const totalObs = Object.values(this.observedOppCheers).reduce((s, n) => s + n, 0);
    return Math.max(0, (this.rules.sizes?.cheer ?? CHEER_DECK_SIZE) - totalObs);
  }

  /** アーキタイプ／プロファイルの事後確率リストを返す */
  getProfilePosterior() {
    return this._ensurePosterior().profilePosterior.map((x) => ({
      ...x,
      matchedSignature: [...x.matchedSignature],
    }));
  }

  /** エール色分布の推定結果を返す */
  predictCheerDistribution({ unknownCheerCount } = {}) {
    const post = this._ensurePosterior();
    const totalUnknownCheer = this._resolveUnknownCheerCount(unknownCheerCount);
    const expectedCounts = {};
    for (const [col, prob] of Object.entries(post.cheerPosterior.probs)) {
      expectedCounts[col] = prob * totalUnknownCheer;
    }
    return {
      totalUnknownCheer,
      totalObservedCheer: post.obsSum.totalObservedCheers,
      hasColorlessCheer: post.cheerPosterior.hasColorlessCheer,
      colorlessArtDemand: post.cheerPosterior.colorlessArtDemand,
      probs: { ...post.cheerPosterior.probs },
      expectedCounts,
    };
  }

  /** カテゴリ内で上限を守りながら期待枚数をウォーターフィリング配分 */
  _allocateExpectedCopies(post, totalUnknownMain) {
    const catTargets = this._computeCategoryTargets(post.obsSum, totalUnknownMain);
    const expected = new Map();
    const cats = ['Debut', '1st', '2nd', 'Spot', 'support'];

    for (const cat of cats) {
      const target = catTargets[cat] || 0;
      if (target <= 0) continue;
      let pool = this.index.mainCards.filter(
        (c) => this.index.features.get(c.number).category === cat
          && (post.remainCaps.get(c.number) || 0) > 0
          && (post.weights.get(c.number) || 0) > 0,
      );
      let remaining = target;
      for (let iter = 0; iter < 6 && remaining > 1e-6 && pool.length > 0; iter++) {
        const wSum = pool.reduce((s, c) => s + post.weights.get(c.number), 0);
        if (wSum <= 0) break;
        let overflow = 0;
        const nextPool = [];
        for (const c of pool) {
          const cap = post.remainCaps.get(c.number);
          const cur = expected.get(c.number) || 0;
          const room = cap === Infinity ? remaining : (cap - cur);
          const add = remaining * (post.weights.get(c.number) / wSum);
          if (add >= room - 1e-9) {
            expected.set(c.number, cur + room);
            overflow += add - room;
          } else {
            expected.set(c.number, cur + add);
            nextPool.push(c);
          }
        }
        remaining = overflow;
        pool = nextPool;
      }
    }

    // 合計誤差を微調整（totalUnknownMain と厳密一致）
    let totalExp = 0;
    for (const v of expected.values()) totalExp += v;
    if (totalExp > 0 && Math.abs(totalExp - totalUnknownMain) > 1e-4) {
      const scale = totalUnknownMain / totalExp;
      for (const [num, v] of expected.entries()) {
        const cap = post.remainCaps.get(num);
        expected.set(num, cap === Infinity ? v * scale : Math.min(cap, v * scale));
      }
    }
    return { expected, catTargets };
  }

  /** 未観測カードの期待採用枚数・包含確率・上位候補を返す（診断・脅威評価用API） */
  predictCardProbabilities({ unknownMainCount, unknownCheerCount, topN = 30 } = {}) {
    const post = this._ensurePosterior();
    const totalUnknownMain = this._resolveUnknownMainCount(unknownMainCount);
    const { expected, catTargets } = this._allocateExpectedCopies(post, totalUnknownMain);
    const limit1 = this.rules.limit1 || {};

    const byNumber = {};
    const list = [];
    for (const card of this.index.mainCards) {
      const num = card.number;
      const feat = this.index.features.get(num);
      const remainCap = post.remainCaps.get(num) ?? 0;
      const obs = this.observedOppCards[num] || 0;
      const weight = post.weights.get(num) || 0;
      const expCopies = expected.get(num) || 0;

      // 採用期待枚数から「少なくとも1枚未公開領域に存在する確率」を近似
      let probAtLeastOne = 0;
      if (remainCap > 0 && expCopies > 0) {
        const m = Number.isFinite(remainCap) ? remainCap : Math.max(1, Math.ceil(expCopies * 2));
        const pEach = Math.min(0.999999, expCopies / m);
        probAtLeastOne = 1 - Math.pow(1 - pEach, m);
      }

      const entry = {
        number: num,
        name: card.name,
        kind: card.kind,
        category: feat.category,
        supportType: feat.supportType,
        bloomLevel: feat.bloomLevel,
        color: card.color,
        unlimited: feat.unlimited,
        isLimit1: Boolean(limit1[num]),
        observed: obs,
        remainCap,
        weight,
        expectedCopies: expCopies,
        probAtLeastOne,
      };
      byNumber[num] = entry;
      list.push(entry);
    }

    list.sort((a, b) => (
      b.expectedCopies - a.expectedCopies
      || b.weight - a.weight
      || a.number.localeCompare(b.number)
    ));

    return {
      totalUnknownMain,
      totalObservedMain: post.obsSum.totalObservedMain,
      byNumber,
      topCandidates: list.slice(0, topN),
      byCategory: catTargets,
      profiles: this.getProfilePosterior(),
      cheers: this.predictCheerDistribution({ unknownCheerCount }),
    };
  }

  /** 指定カード番号1種の推定情報を返す */
  getCardProbability(number, opts = {}) {
    const pred = this.predictCardProbabilities({ ...opts, topN: 0 });
    return pred.byNumber[number] || null;
  }

  /**
   * 決定化用の無矛盾サンプリング API
   * - 残存上限（通常4 / 制限1 / 禁止0 / unlimitedInDeck 無制限）を100%厳守
   * - デッキバランス（Debut/1st/2nd/support）へのソフト制約付き重み付き非復元抽出
   * - Math.random() 不使用（シード付き rng 必須推奨）
   */
  sampleHiddenPool({ unknownMainCount, unknownCheerCount, rng, seed } = {}) {
    const rand = typeof rng === 'function' ? rng : createRng(seed ?? 1);
    const post = this._ensurePosterior();
    const targetMain = this._resolveUnknownMainCount(unknownMainCount);
    const targetCheer = this._resolveUnknownCheerCount(unknownCheerCount);
    const catTargets = this._computeCategoryTargets(post.obsSum, targetMain);

    // 決定論的順序で候補配列を構築
    const candidates = [];
    for (const card of this.index.mainCards) {
      const cap = post.remainCaps.get(card.number) || 0;
      const w = post.weights.get(card.number) || 0;
      if (cap > 0 && w > 0) {
        candidates.push({
          card,
          number: card.number,
          feat: this.index.features.get(card.number),
          baseWeight: w,
          remainCap: cap,
          drawn: 0,
        });
      }
    }

    const main = [];
    const mainCounts = {};
    const categoryCounts = { Debut: 0, '1st': 0, '2nd': 0, Spot: 0, support: 0 };
    const effWeights = new Float64Array(candidates.length);
    let truncated = false;

    for (let slot = 0; slot < targetMain; slot++) {
      let totalW = 0;
      for (let i = 0; i < candidates.length; i++) {
        const item = candidates[i];
        if (item.drawn >= item.remainCap) {
          effWeights[i] = 0;
          continue;
        }
        const cat = item.feat.category;
        const t = catTargets[cat] || 0;
        const need = t - categoryCounts[cat];

        // ソフトなデッキバランス倍率
        let catMult = 1.0;
        if (need > 0) {
          catMult = 1.0 + 1.25 * Math.min(2.0, need / Math.max(1.0, t));
        } else if (need < -2) {
          catMult = 0.35;
        }

        // 同一カードを重ね引きしすぎない逓減（無制限Debutは緩やかに許容）
        let copyMult = 1.0;
        if (item.drawn > 0) {
          copyMult = item.feat.unlimited
            ? Math.pow(0.88, item.drawn)
            : (item.drawn === 1 ? 0.85 : item.drawn === 2 ? 0.68 : 0.48);
        }

        const ew = item.baseWeight * catMult * copyMult;
        effWeights[i] = ew;
        totalW += ew;
      }

      if (totalW <= 0) {
        truncated = true;
        break;
      }

      let r = rand() * totalW;
      let chosen = null;
      for (let i = 0; i < candidates.length; i++) {
        const ew = effWeights[i];
        if (ew <= 0) continue;
        r -= ew;
        if (r <= 0) {
          chosen = candidates[i];
          break;
        }
      }
      if (!chosen) {
        for (let i = candidates.length - 1; i >= 0; i--) {
          if (effWeights[i] > 0) { chosen = candidates[i]; break; }
        }
      }
      if (!chosen) {
        truncated = true;
        break;
      }

      chosen.drawn++;
      // 物理カード1枚ごとに独立オブジェクト（浅いコピー）
      main.push({ ...chosen.card });
      mainCounts[chosen.number] = (mainCounts[chosen.number] || 0) + 1;
      categoryCounts[chosen.feat.category]++;
    }

    // エールデッキのサンプリング（ディリクレ平滑化後の色確率に基づく）
    const cheerColors = post.cheerPosterior.activeColors.filter(
      (col) => this.index.cheersByColor.has(col),
    );
    const cheerWeights = cheerColors.map((col) => post.cheerPosterior.probs[col] || 0);
    const cheerWeightSum = cheerWeights.reduce((s, v) => s + v, 0);

    const cheers = [];
    const cheerCounts = {};
    if (cheerColors.length > 0 && cheerWeightSum > 0) {
      for (let i = 0; i < targetCheer; i++) {
        let r = rand() * cheerWeightSum;
        let col = cheerColors[cheerColors.length - 1];
        for (let j = 0; j < cheerColors.length; j++) {
          r -= cheerWeights[j];
          if (r <= 0) {
            col = cheerColors[j];
            break;
          }
        }
        const rep = this.index.cheersByColor.get(col);
        cheers.push({ ...rep });
        cheerCounts[col] = (cheerCounts[col] || 0) + 1;
      }
    }

    return {
      main,
      cheers,
      meta: {
        profileKey: post.profilePosterior[0]?.key || 'generic',
        mainCounts,
        cheerCounts,
        categoryCounts,
        truncated: truncated || main.length !== targetMain || cheers.length !== targetCheer,
      },
    };
  }
}

/** BeliefState 生成ヘルパー */
export function createBeliefState(lib, opts = {}) {
  return new BeliefState(lib, opts);
}
