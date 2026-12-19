/**
 * 効果テキストコンパイラ (Phase 3-A / 設計書 §3.5)
 *
 * 手書き定義（cards/<番号>.js）が無いカードの効果テキストを定型パターンに分解し、
 * matchers.js / actions.js（EffectContext 高レベルAPI）の組み合わせとして自動実装する。
 *
 * 安全原則:
 *   - スキル枠（ブルーム/コラボ/サポート/アーツ/装着/推しスキル）単位で、その枠の
 *     全文を解釈できた場合のみ実装する。1文でも解釈できなければその枠は「未実装」
 *     のまま（誤った動作をするより、動かない方が安全）。
 *   - すべての色・名前・Bloomレベル比較は matchers.js / engine ヘルパーに統一。
 *   - デッキサーチ等は actions.js 経由で 4.1.2.3 (optional: true)・Q751 強制シャッフル・
 *     ステージ上限6・保存則・KnowledgeTracker 通知を自動保証する。
 */

import { archiveHoloPower } from '../zones.js';
import {
  checkAreaGuard,
  hasBloomLevel,
  hasColorCard,
  hasColorHolomem,
  matchCard,
  nameIs,
  normalizeTag,
  parseZoneGuard,
  getCheerEffectiveColors,
  getEffectiveCheerCount,
} from './matchers.js';

// ---------- テキスト正規化 ----------

const COLOR_LIST = ['白', '緑', '赤', '青', '紫', '黄'];
const Z2H = { '０': '0', '１': '1', '２': '2', '３': '3', '４': '4', '５': '5', '６': '6', '７': '7', '８': '8', '９': '9' };

function normalize(text) {
  return (text || '')
    .replace(/[０-９]/g, (c) => Z2H[c])
    .replace(/:/g, '：')
    .replace(/［/g, '[')
    .replace(/］/g, ']')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, '')
    .trim();
}

/** 先頭の [領域限定] / [ターンに1回] プレフィックスを抽出・除去 */
function extractPrefixes(text) {
  let rest = normalize(text);
  let zones = null;
  let oncePerTurn = false;
  let changed = true;
  while (changed) {
    changed = false;
    const zg = parseZoneGuard(rest);
    if (zg.zones) {
      zones = zg.zones;
      rest = zg.text;
      changed = true;
      continue;
    }
    if (rest.startsWith('[ターンに1回]')) {
      oncePerTurn = true;
      rest = rest.slice('[ターンに1回]'.length);
      changed = true;
    }
  }
  return { zones, oncePerTurn, text: rest };
}

/** 文に分割（。区切り。「：」を含む文はサイコロ/コスト構文として丸ごと1要素） */
function sentences(text) {
  const flat = normalize(text).replace(/\n+/g, '');
  const out = [];
  let buf = '';
  let inColon = false;
  for (const part of flat.split('。')) {
    if (!part) continue;
    if (inColon) {
      buf += part + '。';
      continue;
    }
    if (part.includes('：')) {
      inColon = true;
      buf = part + '。';
      continue;
    }
    out.push(part);
  }
  if (buf) out.push(buf.replace(/。$/, ''));
  return out;
}

/** 末尾/途中の「ターンに1回しか使えない」制限文かどうか */
const ONCE_PER_TURN_RX = /^自分の(?:ブルームエフェクト|コラボエフェクト|ギフト|〈.+?〉)(?:「.*?」)?はターンに1回しか使えない$/;

/** 条件語尾の揺れ統一（〜の時、 / 〜なら、 / 〜で、） */
const COND_END = '(?:の時|時|なら)';

// ---------- フィルタ/対象のパーサ ----------

/**
 * 単一仕様文字列から CardMatchSpec（または述語）を構築する内部ヘルパー。
 * distinctBy / excludeStageNames 等のメタ情報も返す。
 */
export function parseCardFilterMeta(spec) {
  spec = (spec || '').trim();
  if (spec.startsWith('[') && spec.endsWith(']')) spec = spec.slice(1, -1);
  spec = spec.replace(/^、|、$/g, '').trim();
  const mods = [];
  let distinctBy = null;
  let rest = spec;
  let changed = true;
  while (changed) {
    changed = false;
    let m;
    if ((m = /^#(\S+?)を持つ(.*)$/.exec(rest))) {
      const tag = normalizeTag(m[1]);
      mods.push((c) => (c.tags || []).includes(tag));
      rest = m[2];
      changed = true;
    } else if ((m = /^カード名に「(.+?)」を含む(.*)$/.exec(rest))) {
      const part = m[1];
      mods.push((c) => (c.name || '').includes(part));
      rest = m[2];
      changed = true;
    } else if ((m = /^ギフトを持つ(.*)$/.exec(rest))) {
      mods.push((c, ctx) => matchCard(ctx, c, { hasGift: true }));
      rest = m[1];
      changed = true;
    } else if ((m = /^コラボエフェクトを持つ(.*)$/.exec(rest))) {
      mods.push((c, ctx) => matchCard(ctx, c, { hasCollabEffect: true }));
      rest = m[1];
      changed = true;
    } else if ((m = /^ブルームエフェクトを持つ(.*)$/.exec(rest))) {
      mods.push((c, ctx) => matchCard(ctx, c, { hasBloomEffect: true }));
      rest = m[1];
      changed = true;
    } else if ((m = /^エクストラを持つ(.*)$/.exec(rest))) {
      mods.push((c, ctx) => matchCard(ctx, c, { hasExtra: true }));
      rest = m[1];
      changed = true;
    } else if ((m = /^エクストラ「このホロメンはデッキに何枚でも入れられる」を持つ(.*)$/.exec(rest))) {
      mods.push((c) => !!c.unlimitedInDeck);
      rest = m[1];
      changed = true;
    } else if ((m = /^異なるカード名の(.*)$/.exec(rest))) {
      distinctBy = 'name';
      rest = m[1];
      changed = true;
    } else if ((m = /^自分のステージのホロメン全員と異なるカード名の(.*)$/.exec(rest))) {
      mods.push((c, ctx) => {
        if (!ctx) return true;
        return !ctx.holomems('self').some((e) => e.top?.name === c.name);
      });
      rest = m[1];
      changed = true;
    } else if ((m = /^Buzz以外の(.*)$/.exec(rest))) {
      mods.push((c) => !c.buzz);
      rest = m[1];
      changed = true;
    } else if ((m = /^Debut以外の(.*)$/.exec(rest))) {
      mods.push((c, ctx) => !hasBloomLevel(ctx?.engine, c, 'Debut'));
      rest = m[1];
      changed = true;
    } else if ((m = /^(1st|2nd)以上の(.*)$/.exec(rest))) {
      const minLv = m[1];
      mods.push((c, ctx) => matchCard(ctx, c, { minLevel: minLv }));
      rest = m[2];
      changed = true;
    } else if ((m = /^自分の推しホロメンと同じカード名の(.*)$/.exec(rest))) {
      mods.push((c, ctx) => !!ctx?.player?.oshi && matchCard(ctx, c, { sameNameAs: 'oshi' }));
      rest = m[1];
      changed = true;
    } else if ((m = /^自分の推しホロメンと同色の(.*)$/.exec(rest))) {
      mods.push((c, ctx) => !!ctx?.player?.oshi && matchCard(ctx, c, { sameColorAs: 'oshi' }));
      rest = m[1];
      changed = true;
    } else if ((m = /^(Debut|1st|2nd|Spot)ホロメンの(.*)$/.exec(rest))) {
      const lv = m[1];
      mods.push((c, ctx) => c.kind === 'holomen' && hasBloomLevel(ctx?.engine, c, lv));
      rest = m[2];
      changed = true;
    } else if ((m = /^(Debut|1st|2nd|Spot)(?=〈|\[)(.*)$/.exec(rest))) {
      const lv = m[1];
      mods.push((c, ctx) => c.kind === 'holomen' && hasBloomLevel(ctx?.engine, c, lv));
      rest = m[2];
      changed = true;
    } else if ((m = /^\[([^\]]+)\]$/.exec(rest))) {
      rest = m[1];
      changed = true;
    } else if ((m = /^(白|緑|赤|青|紫|黄)の(.*)$/.exec(rest))) {
      const color = m[1];
      mods.push((c, ctx) => hasColorCard(ctx?.engine, c, color));
      rest = m[2];
      changed = true;
    } else if ((m = /^LIMITEDの(.*)$/.exec(rest))) {
      mods.push((c) => !!c.limited);
      rest = m[1];
      changed = true;
    } else if ((m = /^自分の〈([^〉]+)〉以外の(.*)$/.exec(rest)) || (m = /^〈([^〉]+)〉以外の(.*)$/.exec(rest))) {
      const name = m[1];
      mods.push((c, ctx) => !nameIs(ctx?.engine, c, name));
      rest = m[2];
      changed = true;
    }
  }

  const parts = rest.split('か').map((p) => p.trim()).filter(Boolean);
  const preds = [];
  for (const part of parts) {
    let m;
    if ((m = /^〈([^〉]+)〉$/.exec(part))) {
      const name = m[1];
      preds.push((c, ctx) => nameIs(ctx?.engine, c, name));
    } else if ((m = /^(白|緑|赤|青|紫|黄)エール$/.exec(part))) {
      const color = m[1];
      preds.push((c) => c.kind === 'cheer' && c.color === color);
    } else if (part === 'エール') {
      preds.push((c) => c.kind === 'cheer');
    } else if ((m = /^(Debut|1st|2nd|Spot)ホロメン$/.exec(part))) {
      const lv = m[1];
      preds.push((c, ctx) => c.kind === 'holomen' && hasBloomLevel(ctx?.engine, c, lv));
    } else if ((m = /^(白|緑|赤|青|紫|黄)ホロメン$/.exec(part))) {
      const color = m[1];
      preds.push((c, ctx) => c.kind === 'holomen' && hasColorCard(ctx?.engine, c, color));
    } else if (part === 'Buzzホロメン') {
      preds.push((c) => c.kind === 'holomen' && !!c.buzz);
    } else if (part === 'ホロメン') {
      preds.push((c) => c.kind === 'holomen');
    } else if (['ツール', 'マスコット', 'ファン', 'アイテム', 'イベント', 'スタッフ'].includes(part)) {
      preds.push((c) => c.kind === 'support' && c.supportType === part);
    } else if (part === 'サポートカード' || part === 'サポート') {
      preds.push((c) => c.kind === 'support');
    } else if (part === 'カード') {
      preds.push(() => true);
    } else if (part) {
      return null;
    }
  }
  if (preds.length === 0 && mods.length === 0) return null;
  const orPred = preds.length > 0 ? (c, ctx) => preds.some((p) => p(c, ctx)) : () => true;
  const fn = (c, ctx) => orPred(c, ctx) && mods.every((mod) => mod(c, ctx));
  Object.defineProperty(fn, '_distinctBy', { value: distinctBy, enumerable: false });
  return { filter: fn, distinctBy, raw: spec };
}

/**
 * カード条件のパーサ（後方互換: (card, ctx) => bool を返す。解釈不能なら null）
 */
export function parseCardFilter(spec) {
  const meta = parseCardFilterMeta(spec);
  return meta ? meta.filter : null;
}

/** `[AとB]` や `Debutホロメンの[〈A〉と〈B〉]` を spec 配列に分解 */
function parseEachSpecs(rawSpec) {
  let prefix = '';
  let inner = rawSpec.trim();
  const pm = /^([^[]*)\[(.+?)\](.*)$/.exec(inner);
  if (!pm) return null;
  prefix = pm[1].trim();
  inner = pm[2].trim();
  const suffix = pm[3].trim();
  const items = inner.split('と').map((p) => p.trim()).filter(Boolean);
  if (items.length < 2) return null;
  const specs = [];
  for (const item of items) {
    const f = parseCardFilter(`${prefix}${item}${suffix}`);
    if (!f) return null;
    specs.push({ match: f, count: 1 });
  }
  return specs;
}

/**
 * 自分のホロメン対象のパーサ。
 * 戻り値: { make: (ctx) => (entry) => bool } / null
 */
export function parseSelfTarget(spec) {
  spec = (spec || '').trim().replace(/(?:1人|全員)$/, '').trim();
  let m;
  if (/^(?:自分の)?センターホロメンかコラボホロメン$/.test(spec) ||
      /^(?:自分の)?\[?センターホロメンとコラボホロメン\]?$/.test(spec) ||
      /^(?:自分の)?ステージの\[?センターホロメンとコラボホロメン\]?$/.test(spec)) {
    return { make: () => (e) => e.pos.zone === 'center' || e.pos.zone === 'collab' };
  }
  if (/^(?:自分の)?センターホロメン$/.test(spec)) {
    return { make: () => (e) => e.pos.zone === 'center' };
  }
  if (/^(?:自分の)?コラボホロメン$/.test(spec)) {
    return { make: () => (e) => e.pos.zone === 'collab' };
  }
  if (/^(?:自分の)?バックホロメン$/.test(spec)) {
    return { make: () => (e) => e.pos.zone === 'back' };
  }
  if ((m = /^(?:自分の)?(白|緑|赤|青|紫|黄)センターホロメン$/.exec(spec))) {
    const color = m[1];
    return { make: (ctx) => (e) => e.pos.zone === 'center' && hasColorHolomem(ctx?.engine, e.holomem, color) };
  }
  if ((m = /^(?:自分の)?(白|緑|赤|青|紫|黄)ホロメン$/.exec(spec))) {
    const color = m[1];
    return { make: (ctx) => (e) => hasColorHolomem(ctx?.engine, e.holomem, color) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?(Debut|1st|2nd|Spot)ホロメン$/.exec(spec))) {
    const lv = m[1];
    return { make: (ctx) => (e) => hasBloomLevel(ctx?.engine, e.holomem, lv) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?(1st|2nd)以上のホロメン$/.exec(spec))) {
    const minLv = m[1];
    return { make: (ctx) => (e) => matchCard(ctx, e.top, { minLevel: minLv }, { holomem: e.holomem }) };
  }
  if (spec === 'このホロメン') {
    return { make: (ctx) => (e) => e.holomem === ctx.sourceHolomem };
  }
  if (/^(?:自分の)?(?:ステージの)?ホロメン$/.test(spec)) {
    return { make: () => () => true };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?お休みしている〈(.+?)〉$/.exec(spec))) {
    const name = m[1];
    return { make: (ctx) => (e) => !!e.holomem.rested && nameIs(ctx?.engine, e.top, name) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?〈(.+?)〉以外の#(\S+?)を持つ(?:自分の)?ホロメン$/.exec(spec))) {
    const name = m[1];
    const tag = normalizeTag(m[2]);
    return { make: (ctx) => (e) => !nameIs(ctx?.engine, e.top, name) && (e.top.tags || []).includes(tag) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?#(\S+?)を持つ(?:自分の)?(Debut|1st|2nd|Spot)?ホロメン$/.exec(spec))) {
    const tag = normalizeTag(m[1]);
    const lv = m[2] || null;
    return { make: (ctx) => (e) => (e.top.tags || []).includes(tag) && (!lv || hasBloomLevel(ctx?.engine, e.holomem, lv)) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?〈(.+?)〉$/.exec(spec))) {
    const name = m[1];
    return { make: (ctx) => (e) => nameIs(ctx?.engine, e.top, name) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?他の#(\S+?)を持つ(Debut|1st|2nd|Spot)?ホロメン$/.exec(spec))) {
    const tag = normalizeTag(m[1]);
    const lv = m[2] || null;
    return { make: (ctx) => (e) => e.holomem !== ctx.sourceHolomem && (e.top.tags || []).includes(tag) && (!lv || hasBloomLevel(ctx?.engine, e.holomem, lv)) };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?他の〈(.+?)〉$/.exec(spec))) {
    const name = m[1];
    return { make: (ctx) => (e) => e.holomem !== ctx.sourceHolomem && nameIs(ctx?.engine, e.top, name) };
  }
  if (/^(?:自分の)?(?:ステージの)?他のホロメン$/.test(spec)) {
    return { make: (ctx) => (e) => e.holomem !== ctx.sourceHolomem };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?異なるカード名の#(\S+?)を持つ(Debut|1st|2nd|Spot)?ホロメン$/.exec(spec))) {
    const tag = normalizeTag(m[1]);
    const lv = m[2] || null;
    return { make: (ctx) => (e) => (e.top.tags || []).includes(tag) && (!lv || hasBloomLevel(ctx?.engine, e.holomem, lv)), distinctBy: 'name' };
  }
  if ((m = /^(?:自分の)?(?:ステージの)?ギフトを持つホロメン$/.exec(spec))) {
    return { make: (ctx) => (e) => matchCard(ctx, e.top, { hasGift: true }, { holomem: e.holomem }) };
  }
  return null;
}

/**
 * 相手のホロメン対象のパーサ（特殊ダメージ等）。
 * 戻り値: { filter, choice, all, count? } / null
 */
export function parseOppTarget(spec) {
  spec = (spec || '').trim();
  let m;
  if ((m = /^相手の(センター|コラボ)ホロメン$/.exec(spec))) {
    const zone = m[1] === 'センター' ? 'center' : 'collab';
    return { filter: () => (e) => e.pos.zone === zone, choice: false };
  }
  if (/^相手のセンターホロメンかバックホロメン(1人|どちらか)?$/.test(spec)) {
    return { filter: () => (e) => e.pos.zone === 'center' || e.pos.zone === 'back', choice: true };
  }
  if (/^相手のセンターホロメンかコラボホロメン(1人|どちらか)?$/.test(spec)) {
    return { filter: () => (e) => e.pos.zone === 'center' || e.pos.zone === 'collab', choice: true };
  }
  if (/^相手のセンターホロメンとコラボホロメン$/.test(spec)) {
    return { filter: () => (e) => e.pos.zone === 'center' || e.pos.zone === 'collab', choice: false, all: true };
  }
  if ((m = /^相手のDebut以外のバックホロメン(\d+)人$/.exec(spec))) {
    return { filter: (ctx) => (e) => e.pos.zone === 'back' && !hasBloomLevel(ctx?.engine, e.holomem, 'Debut'), choice: true, count: Number(m[1]) };
  }
  if ((m = /^相手のDebut以外のホロメン(\d+)人$/.exec(spec))) {
    return { filter: (ctx) => (e) => !hasBloomLevel(ctx?.engine, e.holomem, 'Debut'), choice: true, count: Number(m[1]) };
  }
  if ((m = /^相手のバックホロメン(\d+)人$/.exec(spec))) {
    return { filter: () => (e) => e.pos.zone === 'back', choice: true, count: Number(m[1]) };
  }
  if (/^相手のバックホロメン全員$/.test(spec)) {
    return { filter: () => (e) => e.pos.zone === 'back', choice: false, all: true };
  }
  if ((m = /^相手のHPが(\d+)以上減っているバックホロメン1人$/.exec(spec))) {
    const n = Number(m[1]);
    return { filter: () => (e) => e.pos.zone === 'back' && e.holomem.damage >= n, choice: true };
  }
  if (/^相手のホロメン(1人)?$/.test(spec)) {
    return { filter: () => () => true, choice: true };
  }
  return null;
}

/** 「このアーツの対象が〜」の対象条件パーサ (パターン6) */
function parseArtTargetCond(spec) {
  const s = (spec || '').replace(/^、/, '').replace(/^相手の/, '').trim();
  let m;
  if (s === 'コラボホロメン') return (ctx, entry) => entry.pos.zone === 'collab';
  if (s === 'センターホロメン') return (ctx, entry) => entry.pos.zone === 'center';
  if (s === 'バックホロメン') return (ctx, entry) => entry.pos.zone === 'back';
  if ((m = /^(1st|2nd)以上の(コラボ|センター|バック)?ホロメン$/.exec(s))) {
    const minLv = m[1];
    const zone = m[2] === 'コラボ' ? 'collab' : m[2] === 'センター' ? 'center' : m[2] === 'バック' ? 'back' : null;
    return (ctx, entry) => (!zone || entry.pos.zone === zone) && matchCard(ctx, entry.top, { minLevel: minLv }, { holomem: entry.holomem });
  }
  if ((m = /^(Debut|1st|2nd|Spot)ホロメン$/.exec(s))) {
    const lv = m[1];
    return (ctx, entry) => hasBloomLevel(ctx?.engine, entry.holomem, lv);
  }
  if (s === 'Debut以外のホロメン') return (ctx, entry) => !hasBloomLevel(ctx?.engine, entry.holomem, 'Debut');
  if (s === 'HPが減っているホロメン') return (_, entry) => (entry.holomem.damage || 0) > 0;
  if ((m = /^バトンタッチに必要な無色が(\d+)つ以上のホロメン$/.exec(s))) {
    const n = Number(m[1]);
    return (ctx, entry) => (ctx.batonCostCount ? ctx.batonCostCount(entry.holomem, '無色') : 0) >= n;
  }
  if ((m = /^(白|緑|赤|青|紫|黄)ホロメン$/.exec(s))) {
    const col = m[1];
    return (ctx, entry) => hasColorHolomem(ctx?.engine, entry.holomem, col);
  }
  if ((m = /^#(\S+?)を持つホロメン$/.exec(s))) {
    const tag = normalizeTag(m[1]);
    return (_, entry) => (entry.top.tags || []).includes(tag);
  }
  if ((m = /^〈(.+?)〉$/.exec(s))) {
    const name = m[1];
    return (ctx, entry) => nameIs(ctx?.engine, entry.top, name);
  }
  return null;
}

/** 装着物チェック条件（「このホロメンに〜が付いている/付いていない」パターン14） */
function parseAttachedCheck(spec) {
  const s = (spec || '').trim();
  let m;
  if ((m = /^(白|緑|赤|青|紫|黄)?エール$/.exec(s))) {
    const color = m[1] || null;
    return (ctx, h) => {
      if (!h) return false;
      return (h.cheers || []).some((ch) => !color || getCheerEffectiveColors(ctx, h, ch).has(color));
    };
  }
  if (['ツール', 'マスコット', 'ファン'].includes(s)) {
    return (_, h) => !!h?.attachments?.some((a) => a.supportType === s);
  }
  if ((m = /^〈(.+?)〉$/.exec(s))) {
    const name = m[1];
    return (ctx, h) => !!h?.attachments?.some((a) => nameIs(ctx?.engine, a, name));
  }
  if ((m = /^#(\S+?)を持つ(ツール|マスコット|ファン)$/.exec(s))) {
    const tag = normalizeTag(m[1]);
    const st = m[2];
    return (_, h) => !!h?.attachments?.some((a) => a.supportType === st && (a.tags || []).includes(tag));
  }
  return null;
}

// ---------- 文 → ステップ ----------

/** 無視してよい注釈文（カード情報側で処理済みのもの） */
const IGNORABLE = [
  /^LIMITED：ターンに1枚しか使えない$/,
  /^(ツール|マスコット)は、自分のホロメン1人につき1枚だけ付けられる$/,
];

/** サイコロの条件節のパーサ: '奇数' '偶数' '3以下' '4以上' '3か5か6' '1' */
function parseDiceCond(spec) {
  let m;
  if (spec === '奇数') return (v) => v % 2 === 1;
  if (spec === '偶数') return (v) => v % 2 === 0;
  if ((m = /^(\d+)以下$/.exec(spec))) { const n = Number(m[1]); return (v) => v <= n; }
  if ((m = /^(\d+)以上$/.exec(spec))) { const n = Number(m[1]); return (v) => v >= n; }
  if (/^\d+(か\d+)*$/.test(spec)) {
    const set = new Set(spec.split('か').map(Number));
    return (v) => set.has(v);
  }
  return null;
}

/** サーチ系ステップが内部でシャッフルを行う場合、直後の重複シャッフル（および条件外シャッフル暴発）を除去 */
const DECK_SEARCH_KINDS = new Set(['searchToHand', 'searchToHandEach', 'searchToStage', 'searchToStageEach', 'searchAttach']);
const CHEER_SEARCH_KINDS = new Set(['cheerDeckSearchTo']);
const STATIC_COND_KINDS = new Set(['ifFirstTurnGoingSecond', 'ifFirstTurnAndOshiName', 'ifOshiName', 'ifOshiColorAndName', 'ifOshiColor']);

function stripRedundantShuffles(steps) {
  const out = [];
  for (const st of steps) {
    const prev = out[out.length - 1];
    const prevInner = prev?.kind === 'conditional' ? prev.step : prev;
    if (st.kind === 'shuffleDeck' && prevInner && DECK_SEARCH_KINDS.has(prevInner.kind)) continue;
    if (st.kind === 'shuffleCheerDeck' && prevInner && CHEER_SEARCH_KINDS.has(prevInner.kind)) continue;
    out.push(st);
  }
  return out;
}

/** 複数サブ文をステップ配列へコンパイル */
function compileSubSentences(text) {
  const subSteps = [];
  for (const sub of text.split('。').filter(Boolean)) {
    const stp = compileSentence(sub);
    if (!stp) return null;
    if (stp.kind === 'modifyPrevNoLife') {
      const prev = subSteps[subSteps.length - 1];
      if (!prev || prev.kind !== 'specialDamage') return null;
      prev.noLife = true;
      continue;
    }
    if (stp.kind === 'ignore') continue;
    if (stp.kind === 'oncePerTurnMarker') {
      subSteps.push(stp);
      continue;
    }
    subSteps.push(stp);
  }
  return stripRedundantShuffles(subSteps);
}

/**
 * 条件前置節をステップに包む（パターン3/4/5/6/10/14 共通化）
 */
function parseLeadingCondition(s) {
  let m;
  // パターン4: 自分が後攻で最初のターン（なら/時）
  if ((m = new RegExp(`^自分が後攻で最初のターン${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifFirstTurnGoingSecond', rest: m[1] };
  }
  // 複合: 自分が後攻で最初のターンで、自分の推しホロメンが...
  if ((m = new RegExp(`^自分が後攻で最初のターンで、自分の推しホロメンが〈([^〉]+)〉${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifFirstTurnAndOshiName', name: m[1], rest: m[2] };
  }
  // パターン5: 自分の推しホロメンが(色)の〈X〉 / 〈X〉 / 色がAかB (なら/時)
  if ((m = new RegExp(`^自分の推しホロメンが(白|緑|赤|青|紫|黄)の〈([^〉]+)〉${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifOshiColorAndName', color: m[1], name: m[2], rest: m[3] };
  }
  if ((m = new RegExp(`^自分の推しホロメンが〈([^〉]+)〉${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifOshiName', name: m[1], rest: m[2] };
  }
  if ((m = new RegExp(`^自分の推しホロメンの色が((?:白|緑|赤|青|紫|黄)(?:か(?:白|緑|赤|青|紫|黄))*)${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifOshiColor', colors: m[1].split('か'), rest: m[2] };
  }
  // パターン6: このアーツの対象が〜（なら/時）
  if ((m = new RegExp(`^このアーツの対象が、?(.+?)${COND_END}、(.+)$`).exec(s))) {
    const check = parseArtTargetCond(m[1]);
    if (check) return { kind: 'ifArtTarget', check, rest: m[2] };
  }
  // パターン10: ステージのエール枚数比較 / ライフ比較 / エールN枚以上 / アーカイブ枚数
  if ((m = new RegExp(`^自分のステージのエールの?枚数が相手より(少ない|多い)${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifCompareStageCheers', cmp: m[1] === '少ない' ? 'lt' : 'gt', rest: m[2] };
  }
  if ((m = new RegExp(`^自分のライフが相手より(少ない|多い)${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifCompareLife', cmp: m[1] === '少ない' ? 'lt' : 'gt', rest: m[2] };
  }
  if ((m = new RegExp(`^自分のステージに(白|緑|赤|青|紫|黄)?エールが(\\d+)枚以上ある${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifStageCheerCount', color: m[1] || null, n: Number(m[2]), rest: m[3] };
  }
  if ((m = new RegExp(`^自分のアーカイブに(.+?)が(\\d+)枚以上ある${COND_END}、(.+)$`).exec(s))) {
    const filter = parseCardFilter(m[1]);
    if (filter) return { kind: 'ifArchiveCount', filter, n: Number(m[2]), rest: m[3] };
  }
  // パターン14: このホロメンに(色)?エールがN枚以上 / 何かが付いている / 付いていない
  if ((m = new RegExp(`^このホロメンに(白|緑|赤|青|紫|黄)?エールが(\\d+)枚以上付いている${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifSelfCheerCount', color: m[1] || null, n: Number(m[2]), rest: m[3] };
  }
  if ((m = new RegExp(`^このホロメンに(.+?)が付いている${COND_END}、(.+)$`).exec(s))) {
    const check = parseAttachedCheck(m[1]);
    if (check) return { kind: 'ifSelfAttachedCheck', check, negate: false, rest: m[2] };
  }
  if ((m = new RegExp(`^このホロメンに(.+?)が付いていない${COND_END}、(.+)$`).exec(s))) {
    const check = parseAttachedCheck(m[1]);
    if (check) return { kind: 'ifSelfAttachedCheck', check, negate: true, rest: m[2] };
  }
  // 既存互換 + なら揺れ統一
  if ((m = new RegExp(`^自分のセンターホロメンが#(\\S+?)を持つ${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifCenterTag', tag: normalizeTag(m[1]), rest: m[2] };
  }
  if ((m = new RegExp(`^自分のステージに(?:ホロメンの)?〈([^〉]+)〉がいる${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifStageName', name: m[1], rest: m[2] };
  }
  if ((m = new RegExp(`^自分のステージに(.+?)がいる${COND_END}、(.+)$`).exec(s))) {
    const target = parseSelfTarget(m[1]);
    if (target) return { kind: 'ifStageTarget', target, rest: m[2] };
  }
  if ((m = new RegExp(`^このターンに自分がサポートカードを使っていた${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifUsedSupport', rest: m[1] };
  }
  if ((m = new RegExp(`^自分のステージにエールが(\\d+)色以上ある${COND_END}、(.+)$`).exec(s))) {
    return { kind: 'ifStageCheerColors', n: Number(m[1]), rest: m[2] };
  }
  return null;
}

/**
 * 1文をステップに変換。解釈できなければ null。
 */
export function compileSentence(s) {
  let m;
  s = normalize(s).replace(/^その後、/, '').replace(/^次に、/, '').replace(/^さらに、/, '');
  if (!s) return { kind: 'ignore' };
  if (IGNORABLE.some((rx) => rx.test(s))) return { kind: 'ignore' };
  if (ONCE_PER_TURN_RX.test(s)) return { kind: 'oncePerTurnMarker' };

  // --- 条件付き実行（パターン3/4/5/6/10/14） ---
  const cond = parseLeadingCondition(s);
  if (cond) {
    const sub = compileSentence(cond.rest);
    if (!sub || sub.kind === 'ignore') return null;
    const { rest, ...condMeta } = cond;
    return { kind: 'conditional', cond: condMeta, step: sub };
  }

  // --- サイコロ構文（文全体） ---
  if ((m = /^サイコロを(\d+)回(振る|振れる)：(.+)$/.exec(s))) {
    const optional = m[2] === '振れる';
    const tail = m[3];
    let dm;
    if ((dm = /^出た目の(合計)?数1につき、このアーツ\+(\d+)$/.exec(tail.replace(/。$/, '')))) {
      return { kind: 'diceArtBonusPer', rolls: Number(m[1]), per: Number(dm[2]), optional };
    }
    const branches = [];
    const re = /(奇数|偶数|\d+以上|\d+以下|\d+(?:か\d+)*)の時、((?:(?!(?:奇数|偶数|\d+以上|\d+以下|\d+(?:か\d+)*)の時、).)+?)(?=。(?:奇数|偶数|\d+以上|\d+以下|\d+(?:か\d+)*)の時、|。?$)/g;
    let bm;
    let consumed = 0;
    while ((bm = re.exec(tail))) {
      const dcond = parseDiceCond(bm[1]);
      if (!dcond) return null;
      const subSteps = compileSubSentences(bm[2]);
      if (!subSteps) return null;
      branches.push({ cond: dcond, steps: subSteps.filter((st) => st.kind !== 'oncePerTurnMarker'), label: bm[1] });
      consumed = re.lastIndex;
    }
    if (branches.length === 0) return null;
    if (tail.slice(consumed).replace(/。/g, '').length > 0) return null;
    return { kind: 'diceBranch', rolls: Number(m[1]), optional, branches };
  }

  // --- 任意アーカイブコスト構文（パターン11） ---
  if ((m = /^(.+?)をアーカイブできる：(.+)$/.exec(s))) {
    const cost = parseArchiveCost(m[1]);
    if (!cost) return null;
    const subSteps = compileSubSentences(m[2]);
    if (!subSteps || subSteps.length === 0) return null;
    return { kind: 'optionalCost', cost, steps: subSteps };
  }

  // アーカイブした枚数スケール（コスト後続文）
  if ((m = /^アーカイブしたカード1枚につき、このアーツ\+(\d+)$/.exec(s))) {
    return { kind: 'artBonusPerPaid', per: Number(m[1]) };
  }
  if ((m = /^アーカイブしたカード1枚につき、自分のデッキを(\d+)枚引く$/.exec(s))) {
    return { kind: 'drawPerPaid', per: Number(m[1]) };
  }

  // このアーツ+N
  if ((m = /^このアーツ\+(\d+)$/.exec(s))) {
    return { kind: 'artBonusFlat', n: Number(m[1]) };
  }

  // パターン9: ドロー＆デッキ上/下戻し
  if ((m = /^自分のデッキを(\d+)枚引(?:き|いた後)、手札(\d+)枚を(好きな順で)?デッキの(上|下)に戻す$/.exec(s))) {
    return { kind: 'drawThenReturn', draw: Number(m[1]), count: Number(m[2]), order: !!m[3], dest: m[4] === '上' ? 'top' : 'bottom' };
  }
  // 手札のみデッキ上/下戻し
  if ((m = /^(?:自分の)?手札(\d+)枚を(好きな順で)?デッキの(上|下)に戻す$/.exec(s))) {
    return { kind: 'returnHandToDeck', count: Number(m[1]), order: !!m[2], dest: m[3] === '上' ? 'top' : 'bottom' };
  }

  // ドロー（後続アーカイブ付き含む）
  if ((m = /^自分のデッキを(\d+)枚引いた後、手札(\d+)枚をアーカイブする$/.exec(s))) {
    return { kind: 'drawThenArchive', draw: Number(m[1]), archive: Number(m[2]) };
  }
  if ((m = /^自分のデッキを(\d+)枚引く$/.exec(s))) {
    return { kind: 'draw', n: Number(m[1]) };
  }
  if ((m = /^手札(\d+)枚をアーカイブする$/.exec(s))) {
    return { kind: 'archiveHand', n: Number(m[1]) };
  }
  // シャッフル
  if (/^(そして)?デッキをシャッフルする$/.test(s)) return { kind: 'shuffleDeck' };
  if (/^(そして)?エールデッキをシャッフルする$/.test(s)) return { kind: 'shuffleCheerDeck' };

  // パターン8: 複数条件「1枚ずつ」サーチ → 手札 / ステージ
  if ((m = /^自分のデッキから、?(.+?)1枚ずつを?(?:公開し、?)?手札に加える$/.exec(s))) {
    const specs = parseEachSpecs(m[1]);
    if (!specs) return null;
    return { kind: 'searchToHandEach', specs };
  }
  if ((m = /^自分のデッキから、?(.+?)1枚ずつを?(?:公開し、?)?ステージに出す$/.exec(s))) {
    const specs = parseEachSpecs(m[1]);
    if (!specs) return null;
    return { kind: 'searchToStageEach', specs };
  }

  // デッキサーチ → 手札 / 付ける / ステージ
  if ((m = /^自分のデッキから、?(.+?)(\d+)枚を?(?:公開し、?)?手札に加える$/.exec(s))) {
    const meta = parseCardFilterMeta(m[1]);
    if (!meta) return null;
    return { kind: 'searchToHand', filter: meta.filter, distinctBy: meta.distinctBy, n: Number(m[2]) };
  }
  if ((m = /^自分のデッキから、?(.+?)(\d+)枚を?(?:公開し、?)?(.+?)に付ける$/.exec(s))) {
    const meta = parseCardFilterMeta(m[1]);
    const target = parseSelfTarget(m[3]);
    if (!meta || !target) return null;
    return { kind: 'searchAttach', filter: meta.filter, n: Number(m[2]), target };
  }
  if ((m = /^自分のデッキから、?(.+?)(\d+)枚を?(?:公開し、?)?ステージに出す$/.exec(s))) {
    const meta = parseCardFilterMeta(m[1]);
    if (!meta) return null;
    return { kind: 'searchToStage', filter: meta.filter, n: Number(m[2]) };
  }

  // ホロパワー積載
  if ((m = /^自分のデッキの上から(\d+)枚をホロパワーにする$/.exec(s))) {
    return { kind: 'millToHoloPower', n: Number(m[1]) };
  }

  // エールデッキの上から送る（パターン12 割り振り対応）
  if ((m = /^自分のエールデッキの上から(\d+)枚を、?(.+?)に(割り振って)?送る$/.exec(s))) {
    const target = parseSelfTarget(m[2]);
    if (!target) return null;
    return { kind: 'cheerDeckTopTo', n: Number(m[1]), target, distribute: !!m[3] };
  }
  // エールデッキからサーチして送る（同色条件・パターン12 割り振り対応）
  if ((m = /^自分のエールデッキから、?(.+?)(?:(\d+)(?:～(\d+))?)枚を?公開し、?(.+?)に(割り振って)?送る$/.exec(s))) {
    let cheerFilter = parseCardFilter(m[1]);
    if (!cheerFilter) {
      const cm = /^(?:自分の)?(?:#(\S+?)を持つ)?ホロメン1人と同色のエール$/.exec(m[1]);
      if (!cm) return null;
      const tag = cm[1] ? normalizeTag(cm[1]) : null;
      cheerFilter = (c, ctx) => {
        if (c.kind !== 'cheer' || !ctx || !c.color || c.color === '無色') return false;
        return ctx.holomems('self', (e) => !tag || (e.top.tags || []).includes(tag))
          .some((e) => hasColorHolomem(ctx.engine, e.holomem, c.color));
      };
    }
    const target = parseSelfTarget(m[4]);
    if (!target) return null;
    const min = Number(m[2]);
    const max = m[3] ? Number(m[3]) : min;
    return { kind: 'cheerDeckSearchTo', filter: cheerFilter, min, n: max, target, distribute: !!m[5] };
  }

  // パターン12: アーカイブのエールN～M枚を割り振って送る/送れる
  if ((m = /^自分のアーカイブの(.*?エール)を?(\d+)～(\d+)枚を?(?:選び、?)?(.+?)に割り振って送(る|れる)$/.exec(s))) {
    const cheerFilter = parseCardFilter(m[1]);
    const target = parseSelfTarget(m[4]);
    if (!cheerFilter || !target) return null;
    return { kind: 'archiveCheerTo', n: Number(m[3]), min: Number(m[2]), each: false, distribute: true, target, cheerFilter, optional: m[5] === 'れる' };
  }
  if ((m = /^自分のアーカイブの(.*?エール)(\d+)枚を?(?:選び、?)?(.+?)に割り振って送(る|れる)$/.exec(s))) {
    const cheerFilter = parseCardFilter(m[1]);
    const target = parseSelfTarget(m[3]);
    if (!cheerFilter || !target) return null;
    return { kind: 'archiveCheerTo', n: Number(m[2]), min: Number(m[2]), each: false, distribute: true, target, cheerFilter, optional: m[4] === 'れる' };
  }
  // アーカイブのエールを送る
  if ((m = /^自分のアーカイブの(.+?)(\d+)枚(ずつ)?を、?(.+?)に送(る|れる)$/.exec(s))) {
    const cheerFilter = parseCardFilter(m[1]);
    const target = parseSelfTarget(m[4]);
    if (!cheerFilter || !target) return null;
    return { kind: 'archiveCheerTo', n: Number(m[2]), each: !!m[3], target, cheerFilter, optional: m[5] === 'れる' };
  }
  // アーカイブのエールを1～M人に1枚ずつ送る
  if ((m = /^自分のアーカイブの(.*?エール)を(.+?)(\d+)～(\d+)人に1枚ずつ送(る|れる)$/.exec(s))) {
    const cheerFilter = parseCardFilter(m[1]);
    const target = parseSelfTarget(m[2]);
    if (!cheerFilter || !target) return null;
    return { kind: 'archiveCheerTo', n: Number(m[4]), min: Number(m[3]), each: true, target, cheerFilter, optional: m[5] === 'れる' };
  }
  if ((m = /^自分のアーカイブのエール(\d+)～(\d+)枚をエールデッキに戻(す|せる)$/.exec(s))) {
    return { kind: 'archiveCheerToCheerDeck', min: Number(m[1]), max: Number(m[2]), optional: m[3] === 'せる' };
  }

  // アーカイブからカードを手札に戻す
  if ((m = /^自分のアーカイブの(.+?)(\d+)(?:～(\d+))?枚を手札に戻(す|せる)$/.exec(s))) {
    const filter = parseCardFilter(m[1]);
    if (!filter) return null;
    return { kind: 'archiveToHand', filter, min: Number(m[2]), n: Number(m[3] || m[2]), optional: m[4] === 'せる' };
  }
  // アーカイブのツール等をホロメンに付ける（パターン12 割り振り対応）
  if ((m = /^自分のアーカイブの(.+?)(\d+)(?:～(\d+))?枚を?(?:選び、?)?(.+?)に(割り振って)?付け(る|られる)$/.exec(s))) {
    const filter = parseCardFilter(m[1]);
    const target = parseSelfTarget(m[4]);
    if (!filter || !target) return null;
    return { kind: 'archiveAttach', filter, min: Number(m[2]), n: Number(m[3] || m[2]), target, distribute: !!m[5], optional: m[6] === 'られる' };
  }

  // 特殊ダメージ
  if ((m = /^(相手の.+?)に特殊ダメージ(\d+)を与える(（ダウンしても相手のライフは減らない）)?$/.exec(s))) {
    const target = parseOppTarget(m[1]);
    if (!target) return null;
    return { kind: 'specialDamage', target, n: Number(m[2]), noLife: !!m[3] };
  }
  if (/^ただし、ダウンしても相手のライフは減らない$/.test(s)) {
    return { kind: 'modifyPrevNoLife' };
  }
  if ((m = /^(相手の.+?)をダウンさせる(（ダウンしても相手のライフは減らない）)?$/.exec(s))) {
    const target = parseOppTarget(m[1]);
    if (!target) return null;
    return { kind: 'forceDown', target, noLife: !!m[2] };
  }

  // HP回復
  if ((m = /^(.+?)(\d+)人のHP(\d+)回復(する)?$/.exec(s))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return { kind: 'healChoose', target, count: Number(m[2]), amount: Number(m[3]) };
  }
  if ((m = /^このホロメンのHP(\d+)回復$/.exec(s))) {
    return { kind: 'healSelf', amount: Number(m[1]) };
  }
  if ((m = /^(.+?)のHPすべて回復$/.exec(s))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return { kind: 'healAllChoose', target };
  }

  // 残りHPをNにする
  if ((m = /^相手のセンターホロメンの残りHPを(\d+)にする$/.exec(s))) {
    return { kind: 'setOppCenterRemainHp', n: Number(m[1]) };
  }

  // デッキの上からN枚を見る系
  if ((m = /^自分のデッキの上から(\d+)枚を見る$/.exec(s))) {
    return { kind: 'lookTop', n: Number(m[1]) };
  }
  if ((m = /^その中から、?(.+?)1枚ずつを?(?:公開し、?)?手札に加える$/.exec(s))) {
    const specs = parseEachSpecs(m[1]);
    if (!specs) return null;
    return { kind: 'pickFromLookedEach', specs, upTo: true };
  }
  if ((m = /^その中から、?(.+?)(\d+)枚(まで)?を?(公開し、?)?手札に加える$/.exec(s))) {
    const filter = parseCardFilter(m[1]);
    if (!filter) return null;
    // 4.1.2.3: 非公開領域（デッキ上N枚）の条件付き選択は「見つからなかったことにする」を許可
    const isUnconditional = m[1].trim() === 'カード';
    return {
      kind: 'pickFromLooked',
      filter,
      n: Number(m[2]),
      upTo: !!m[3] || !isUnconditional,
      rawUpTo: !!m[3],
      revealPicked: !!m[4],
    };
  }
  if ((m = /^その中から、?(.+?)を好きな枚数公開し、?公開したホロメンを手札に加える$/.exec(s))) {
    const spec = m[1].replace(/と/g, 'か');
    const filter = parseCardFilter(spec);
    if (!filter) return null;
    return { kind: 'pickFromLooked', filter, n: 99, upTo: true };
  }
  if (/^そして残ったカードを好きな順でデッキの下に戻す$/.test(s)) return { kind: 'lookedToBottom' };
  if (/^そして残ったカードを好きな順でデッキの上に戻す$/.test(s)) return { kind: 'lookedToTop' };
  if (/^そして残ったカードをアーカイブする$/.test(s)) return { kind: 'lookedToArchive' };

  // 交代
  if (/^自分のセンターホロメンとお休みしていないバックホロメン1人を交代させる$/.test(s)) {
    return { kind: 'swapOwnCenterWithBack', activeOnly: true };
  }
  if (/^相手のセンターホロメンとバックホロメン1人を交代させる$/.test(s)) {
    return { kind: 'swapOppCenterWithBack' };
  }

  // エールの付け替え（パターン12 割り振り対応）
  if ((m = /^自分のステージのエール(\d+)(?:～(\d+))?枚を?(?:選び、?)?(.+?)に(割り振って)?付け替え(る|られる)$/.exec(s))) {
    const target = parseSelfTarget(m[3]);
    if (!target) return null;
    return {
      kind: 'moveStageCheer',
      min: m[2] ? Number(m[1]) : Number(m[1]),
      n: Number(m[2] || m[1]),
      target,
      distribute: !!m[4],
      optional: m[5] === 'られる',
    };
  }

  // ターン中のアーツ修正
  if ((m = /^このターンの間、(.+?)のアーツ\+(\d+)$/.exec(s))) {
    const single = /1人$/.test(m[1].trim());
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return { kind: 'turnArtsPlus', target, n: Number(m[2]), single };
  }
  if ((m = new RegExp(`^(.+?)が#(\\S+?)を持つ${COND_END}、(.+?)のアーツ\\+(\\d+)$`).exec(s))) {
    const condTarget = parseSelfTarget(m[1]);
    const target = parseSelfTarget(m[3]);
    if (!condTarget || !target) return null;
    return { kind: 'turnArtsPlusCond', condTarget, condTag: normalizeTag(m[2]), target, n: Number(m[4]) };
  }

  return null;
}

/** アーカイブコストのパーサ（パターン11 拡張） */
function parseArchiveCost(spec) {
  let m;
  if ((m = /^自分の手札(?:の(.+?))?(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    const filter = m[1] ? parseCardFilter(m[1]) : null;
    if (m[1] && !filter) return null;
    return { kind: 'hand', filter, min: Number(m[2]), max: Number(m[3] || m[2]) };
  }
  if ((m = /^自分のデッキの上から(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    return { kind: 'deckTop', min: Number(m[1]), max: Number(m[2] || m[1]) };
  }
  if ((m = /^自分のホロパワー(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    return { kind: 'holoPower', min: Number(m[1]), max: Number(m[2] || m[1]) };
  }
  if ((m = /^自分のステージの(?:\[?(.+?)\]?)?エール(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    let filter = null;
    if (m[1]) {
      filter = parseCardFilter(`[${m[1]}エール]`.replace('[[', '[').replace(']]', ']'));
      if (!filter) return null;
    }
    return { kind: 'stageCheer', min: Number(m[2]), max: Number(m[3] || m[2]), filter };
  }
  if ((m = /^このホロメンに?付いている?(?:\[?(.+?)\]?)?エール(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    let filter = null;
    if (m[1]) {
      filter = parseCardFilter(`[${m[1]}エール]`.replace('[[', '[').replace(']]', ']'));
      if (!filter) return null;
    }
    return { kind: 'selfCheer', min: Number(m[2]), max: Number(m[3] || m[2]), n: Number(m[3] || m[2]), filter };
  }
  if ((m = /^このホロメンの(?:\[?(.+?)\]?)?エール(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    let filter = null;
    if (m[1]) {
      filter = parseCardFilter(`[${m[1]}エール]`.replace('[[', '[').replace(']]', ']'));
      if (!filter) return null;
    }
    return { kind: 'selfCheer', min: Number(m[2]), max: Number(m[3] || m[2]), n: Number(m[3] || m[2]), filter };
  }
  if ((m = /^このホロメンの\[(.+?)\](\d+)(?:～(\d+))?枚$/.exec(spec))) {
    const filter = parseCardFilter(m[1]);
    if (!filter) return null;
    return { kind: 'selfCheer', min: Number(m[2]), max: Number(m[3] || m[2]), n: Number(m[3] || m[2]), filter };
  }
  if ((m = /^自分の#(\S+?)を持つホロメンのエール(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    return { kind: 'taggedCheer', tag: normalizeTag(m[1]), min: Number(m[2]), max: Number(m[3] || m[2]), n: Number(m[3] || m[2]) };
  }
  if ((m = /^このホロメンに重なっている(?:(Debut|1st|2nd)ホロメン|ホロメン)(\d+)(?:～(\d+))?枚$/.exec(spec))) {
    const level = m[1] || null;
    return { kind: 'stacked', level, min: Number(m[2]), max: Number(m[3] || m[2]), n: Number(m[3] || m[2]) };
  }
  return null;
}

/** 条件オブジェクトを評価 */
function evalCondition(ctx, cond) {
  switch (cond.kind) {
    case 'ifFirstTurnGoingSecond':
      return ctx.isFirstTurnGoingSecond();
    case 'ifFirstTurnAndOshiName':
      return ctx.isFirstTurnGoingSecond() && nameIs(ctx.engine, ctx.player.oshi, cond.name);
    case 'ifOshiName':
      return nameIs(ctx.engine, ctx.player.oshi, cond.name);
    case 'ifOshiColorAndName':
      return !!ctx.player.oshi && hasColorCard(ctx.engine, ctx.player.oshi, cond.color) && nameIs(ctx.engine, ctx.player.oshi, cond.name);
    case 'ifOshiColor':
      return !!ctx.player.oshi && cond.colors.some((col) => hasColorCard(ctx.engine, ctx.player.oshi, col));
    case 'ifArtTarget': {
      if (!ctx.artTarget) return false;
      const entry = ctx.holomems('opp').find((e) => e.holomem === ctx.artTarget);
      return !!entry && cond.check(ctx, entry);
    }
    case 'ifCompareStageCheers': {
      const selfC = ctx.holomems('self').reduce((sum, e) => sum + getEffectiveCheerCount(ctx, e.holomem), 0);
      const oppC = ctx.holomems('opp').reduce((sum, e) => sum + getEffectiveCheerCount(ctx, e.holomem), 0);
      return cond.cmp === 'lt' ? selfC < oppC : selfC > oppC;
    }
    case 'ifCompareLife':
      return cond.cmp === 'lt'
        ? ctx.player.life.length < ctx.opponent.life.length
        : ctx.player.life.length > ctx.opponent.life.length;
    case 'ifStageCheerCount': {
      const total = ctx.holomems('self').reduce((sum, e) => sum + getEffectiveCheerCount(
        ctx, e.holomem, (ch) => !cond.color || getCheerEffectiveColors(ctx, e.holomem, ch).has(cond.color)), 0);
      return total >= cond.n;
    }
    case 'ifArchiveCount':
      return ctx.player.archive.filter((c) => cond.filter(c, ctx)).length >= cond.n;
    case 'ifSelfCheerCount': {
      const h = ctx.sourceHolomem;
      if (!h) return false;
      const total = getEffectiveCheerCount(
        ctx, h, (ch) => !cond.color || getCheerEffectiveColors(ctx, h, ch).has(cond.color));
      return total >= cond.n;
    }
    case 'ifSelfAttachedCheck': {
      const ok = cond.check(ctx, ctx.sourceHolomem);
      return cond.negate ? !ok : ok;
    }
    case 'ifCenterTag':
      return !!ctx.player.center && (ctx.player.center.stack[0].tags || []).includes(cond.tag);
    case 'ifStageName':
      return ctx.holomems('self', (e) => nameIs(ctx.engine, e.top, cond.name)).length > 0;
    case 'ifStageTarget':
      return ctx.holomems('self', cond.target.make(ctx)).length > 0;
    case 'ifUsedSupport':
      return !!ctx.player.usedSupportThisTurn;
    case 'ifStageCheerColors':
      return ctx.ownStageCheerColors().length >= cond.n;
    default:
      return false;
  }
}

/** 文の列をステップ列へ（全文成功時のみ） */
export function compileSteps(text) {
  const { text: stripped } = extractPrefixes(text);
  const list = sentences(stripped);
  if (list.length === 0) return null;
  const steps = [];
  for (const s of list) {
    const step = compileSentence(s);
    if (!step) return null;
    if (step.kind === 'modifyPrevNoLife') {
      const prev = steps[steps.length - 1];
      if (!prev || prev.kind !== 'specialDamage') return null;
      prev.noLife = true;
      continue;
    }
    if (step.kind === 'oncePerTurnMarker') continue;
    if (step.kind !== 'ignore') steps.push(step);
  }
  const cleaned = stripRedundantShuffles(steps);
  const hasLook = cleaned.some((st) => st.kind === 'lookTop');
  const usesLook = cleaned.some((st) => st.kind === 'pickFromLooked' || st.kind === 'pickFromLookedEach' || st.kind === 'lookedToBottom' || st.kind === 'lookedToTop' || st.kind === 'lookedToArchive');
  if (usesLook && !hasLook) return null;
  if (hasLook && !cleaned.some((st) => st.kind === 'lookedToBottom' || st.kind === 'lookedToTop' || st.kind === 'lookedToArchive')) return null;
  return cleaned.length > 0 ? cleaned : null;
}

/** compileSteps 結果＋ゾーン/ターン1回メタ情報を返す内部ヘルパー */
function compileStepsWithMeta(text) {
  const { zones, oncePerTurn: prefixOnce, text: stripped } = extractPrefixes(text);
  const list = sentences(stripped);
  if (list.length === 0) return null;
  const steps = [];
  let oncePerTurn = prefixOnce;
  for (const s of list) {
    const step = compileSentence(s);
    if (!step) return null;
    if (step.kind === 'oncePerTurnMarker') {
      oncePerTurn = true;
      continue;
    }
    if (step.kind === 'modifyPrevNoLife') {
      const prev = steps[steps.length - 1];
      if (!prev || prev.kind !== 'specialDamage') return null;
      prev.noLife = true;
      continue;
    }
    if (step.kind !== 'ignore') steps.push(step);
  }
  const cleaned = stripRedundantShuffles(steps);
  const hasLook = cleaned.some((st) => st.kind === 'lookTop');
  const usesLook = cleaned.some((st) => st.kind === 'pickFromLooked' || st.kind === 'pickFromLookedEach' || st.kind === 'lookedToBottom' || st.kind === 'lookedToTop' || st.kind === 'lookedToArchive');
  if (usesLook && !hasLook) return null;
  if (hasLook && !cleaned.some((st) => st.kind === 'lookedToBottom' || st.kind === 'lookedToTop' || st.kind === 'lookedToArchive')) return null;
  if (cleaned.length === 0) return null;
  return { steps: cleaned, zones, oncePerTurn };
}

// ---------- ステップ実行（actions.js 高レベルAPI委譲） ----------

const RUNNERS = {
  *draw(ctx, step) { ctx.draw(step.n); },
  *drawPerPaid(ctx, step, state) {
    const paid = state.costPaid || 0;
    if (paid > 0) ctx.draw(paid * step.per);
  },
  *drawThenArchive(ctx, step) {
    ctx.draw(step.draw);
    yield* ctx.payCost({ type: 'hand', count: step.archive, ability: false });
  },
  *drawThenReturn(ctx, step) {
    ctx.draw(step.draw);
    yield* ctx.returnCardsToDeck({
      from: 'hand',
      count: step.count,
      dest: step.dest,
      order: step.order,
    });
  },
  *returnHandToDeck(ctx, step) {
    yield* ctx.returnCardsToDeck({
      from: 'hand',
      count: step.count,
      dest: step.dest,
      order: step.order,
    });
  },
  *archiveHand(ctx, step) {
    yield* ctx.payCost({ type: 'hand', count: step.n, ability: false });
  },
  *shuffleDeck(ctx) { ctx.shuffleDeck(); },
  *shuffleCheerDeck(ctx) { ctx.shuffleCheerDeck(); },

  *searchToHand(ctx, step) {
    yield* ctx.searchDeckToHand({
      match: step.filter,
      count: step.n,
      distinctBy: step.distinctBy || null,
      reveal: true,
      shuffle: true,
    });
  },
  *searchToHandEach(ctx, step) {
    yield* ctx.searchDeckToHandEach({
      specs: step.specs,
      reveal: true,
      shuffle: true,
    });
  },
  *searchToStageEach(ctx, step) {
    for (const sp of step.specs) {
      yield* ctx.searchDeckToStage({ match: sp.match, count: sp.count, shuffle: false, reveal: true });
    }
    ctx.shuffleDeck();
  },
  *searchAttach(ctx, step) {
    yield* ctx.searchDeckToAttach({
      match: step.filter,
      target: step.target.make(ctx),
      count: step.n,
      reveal: true,
      shuffle: true,
    });
  },
  *searchToStage(ctx, step) {
    yield* ctx.searchDeckToStage({
      match: step.filter,
      count: step.n,
      reveal: true,
      shuffle: true,
    });
  },

  *millToHoloPower(ctx, step) { ctx.millToHoloPower(step.n); },

  *cheerDeckTopTo(ctx, step) {
    const targetFilter = step.target.make(ctx);
    for (let i = 0; i < step.n; i++) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: targetFilter,
        title: 'エールデッキの上から送る先のホロメンを選択',
      });
      if (!entry) break;
      ctx.sendCheerFromCheerDeckTop(entry.holomem);
    }
  },
  *cheerDeckSearchTo(ctx, step) {
    yield* ctx.searchCheerDeckAndSend({
      match: step.filter,
      target: step.target.make(ctx),
      min: step.min ?? step.n,
      max: step.n,
      distribute: !!step.distribute,
      reveal: true,
      shuffle: true,
    });
  },
  *archiveCheerTo(ctx, step) {
    yield* ctx.sendCheerFromArchive({
      match: step.cheerFilter,
      target: step.target.make(ctx),
      min: step.min ?? (step.optional ? 0 : step.n),
      max: step.n,
      eachTarget: !!step.each,
      distribute: !!step.distribute,
      optional: !!step.optional,
    });
  },
  *archiveCheerToCheerDeck(ctx, step) {
    yield* ctx.returnCheerToCheerDeckBottom({
      from: 'archive',
      min: step.optional ? 0 : (step.min ?? 1),
      max: step.max,
      optional: step.optional,
    });
  },
  *archiveToHand(ctx, step) {
    yield* ctx.recoverArchiveToHand({
      match: step.filter,
      min: step.min ?? (step.optional ? 0 : step.n),
      max: step.n,
      optional: !!step.optional,
    });
  },
  *archiveAttach(ctx, step) {
    yield* ctx.recoverArchiveToAttach({
      match: step.filter,
      target: step.target.make(ctx),
      min: step.min ?? (step.optional ? 0 : step.n),
      max: step.n,
      distribute: !!step.distribute,
      optional: !!step.optional,
    });
  },

  *specialDamage(ctx, step) {
    const filter = step.target.filter(ctx);
    yield* ctx.dealSpecialDamageTo({
      target: filter,
      side: 'opp',
      amount: step.n,
      count: step.target.count || 1,
      select: step.target.all ? 'all' : (step.target.choice ? 'choose' : 'unique'),
      noLifeOnDown: !!step.noLife,
    });
  },
  *forceDown(ctx, step) {
    const filter = step.target.filter(ctx);
    const entry = yield ctx.chooseHolomem({
      side: 'opp', filter, title: 'ダウンさせる相手ホロメンを選択',
    });
    if (entry) ctx.forceDown(entry, { noLifeOnDown: step.noLife });
  },

  *healChoose(ctx, step) {
    yield* ctx.healHolomems({
      target: step.target.make(ctx),
      amount: step.amount,
      count: step.count,
      select: 'choose',
    });
  },
  *healSelf(ctx, step) {
    yield* ctx.healHolomems({ amount: step.amount, select: 'self' });
  },
  *healAllChoose(ctx, step) {
    const filter = step.target.make(ctx);
    const entry = yield ctx.chooseHolomem({
      side: 'self', filter: (e) => filter(e) && e.holomem.damage > 0,
      title: 'HPをすべて回復するホロメンを選択',
    });
    if (entry) ctx.healAll(entry.holomem);
  },
  *setOppCenterRemainHp(ctx, step) {
    const center = ctx.opponent.center;
    if (!center) return;
    const eff = ctx.engine.effectiveHp(center);
    if (eff - center.damage > step.n) {
      center.damage = eff - step.n;
      ctx.log(`相手のセンターホロメンの残りHPを${step.n}にした（累計${center.damage}/${eff}）`);
    }
  },

  *lookTop(ctx, step, state) {
    state.looked = ctx.lookTopDeck(step.n);
  },
  *pickFromLooked(ctx, step, state) {
    const pool = state.looked || [];
    const rev = step.revealPicked !== false;
    for (let i = 0; i < step.n; i++) {
      const candidates = pool.filter((c) => step.filter(c, ctx));
      if (candidates.length === 0) break;
      const picked = yield ctx.chooseCard({
        cards: candidates, title: '手札に加えるカードを選択',
        optional: step.upTo, skipLabel: step.rawUpTo ? '加えない' : '見つからなかったことにする', displayCards: pool,
      });
      if (!picked) break;
      pool.splice(pool.indexOf(picked), 1);
      if (rev) ctx.flashReveal(picked);
      ctx.addToHand(picked, { reveal: rev });
    }
  },
  *pickFromLookedEach(ctx, step, state) {
    const pool = state.looked || [];
    for (const sp of step.specs) {
      const candidates = pool.filter((c) => sp.match(c, ctx));
      if (candidates.length === 0) continue;
      const picked = yield ctx.chooseCard({
        cards: candidates, title: '手札に加えるカードを選択',
        optional: step.upTo, skipLabel: '加えない', displayCards: pool,
      });
      if (!picked) continue;
      pool.splice(pool.indexOf(picked), 1);
      ctx.addToHand(picked);
    }
  },
  *lookedToBottom(ctx, step, state) {
    const pool = state.looked || [];
    if (pool.length > 0) {
      const ordered = yield* ctx.orderCardsFlow(pool, 'デッキの下に戻す順番');
      ctx.deckToBottom(ordered);
      ctx.log(`残り${ordered.length}枚をデッキの下に戻した`);
    }
    state.looked = [];
  },
  *lookedToTop(ctx, step, state) {
    const pool = state.looked || [];
    if (pool.length > 0) {
      const ordered = yield* ctx.orderCardsFlow(pool, 'デッキの上に戻す順番');
      ctx.deckToTop(ordered);
      ctx.log(`残り${ordered.length}枚をデッキの上に戻した`);
    }
    state.looked = [];
  },
  *lookedToArchive(ctx, step, state) {
    const pool = state.looked || [];
    for (const card of pool) {
      ctx._unreveal(card);
      ctx.player.archive.push(card);
    }
    if (pool.length > 0) {
      ctx.recordDeckArchive(pool.length);
      ctx.log(`残り${pool.length}枚をアーカイブした`);
    }
    state.looked = [];
  },

  *swapOwnCenterWithBack(ctx, step) {
    yield* ctx.swapStage(
      'self',
      (e) => e.pos.zone === 'center',
      (e) => e.pos.zone === 'back' && (!step.activeOnly || !e.holomem.rested),
    );
  },
  *swapOppCenterWithBack(ctx) {
    yield* ctx.swapStage(
      'opp',
      (e) => e.pos.zone === 'center',
      (e) => e.pos.zone === 'back',
    );
  },

  *moveStageCheer(ctx, step) {
    yield* ctx.moveCheers({
      to: step.target.make(ctx),
      min: step.min ?? (step.optional ? 0 : step.n),
      max: step.n,
      distribute: !!step.distribute,
      optional: !!step.optional,
    });
  },

  *turnArtsPlus(ctx, step) {
    yield* ctx.addTurnBuff({
      target: step.target.make(ctx),
      select: step.single ? 'choose' : 'all',
      kind: 'artsPlus',
      amount: step.n,
      description: `このターンの間、対象のアーツ+${step.n}`,
    });
  },
  *turnArtsPlusCond(ctx, step) {
    const owner = ctx.playerIdx;
    const engine = ctx.engine;
    const condFilter = step.condTarget.make(ctx);
    const targetFilter = step.target.make(ctx);
    ctx.addTurnModifier({
      kind: 'artsPlus', amount: step.n, ownerIdx: owner,
      match: (h) => {
        const p = engine.state.players[owner];
        const condOk = engine._stagePositions(p).some((q) => {
          const hh = engine._holomemAt(p, q);
          return condFilter({ pos: q, holomem: hh, top: hh.stack[0] }) &&
            (hh.stack[0].tags || []).includes(step.condTag);
        });
        if (!condOk) return false;
        const pos = engine._stagePositions(p).find((q) => engine._holomemAt(p, q) === h);
        if (!pos) return false;
        return targetFilter({ pos, holomem: h, top: h.stack[0] });
      },
      description: `このターンの間、条件付きでアーツ+${step.n}`,
    });
  },

  *diceBranch(ctx, step, state) {
    yield* ctx.rollDiceFlow({
      count: step.rolls,
      optional: step.optional,
      branches: step.branches.map((br) => ({
        test: br.cond,
        *run(c) {
          for (const sub of br.steps) yield* RUNNERS[sub.kind](c, sub, state);
        },
      })),
    });
  },
  *diceArtBonusPer(ctx, step) {
    yield* ctx.rollDiceFlow({
      count: step.rolls,
      optional: step.optional,
      perSum: (c, sum) => { c.addArtBonus(sum * step.per, `出た目合計${sum}`); },
    });
  },

  *optionalCost(ctx, step, state) {
    const cost = step.cost;
    let res = { paid: false, count: 0 };
    if (cost.kind === 'hand') {
      res = yield* ctx.payCost({ type: 'hand', match: cost.filter, min: cost.min, max: cost.max, optional: true });
    } else if (cost.kind === 'deckTop') {
      if (ctx.player.deck.length < cost.min) return;
      const ok = yield ctx.confirm(`デッキの上から${cost.min}枚をアーカイブして発動しますか？`);
      if (!ok) return;
      const take = Math.min(cost.max, ctx.player.deck.length);
      const removed = ctx.player.deck.splice(0, take);
      ctx.player.archive.push(...removed);
      ctx.recordDeckArchive(removed.length);
      res = { paid: removed.length >= cost.min, count: removed.length };
    } else if (cost.kind === 'holoPower') {
      res = yield* ctx.payCost({ type: 'holoPower', min: cost.min, max: cost.max, optional: true });
    } else if (cost.kind === 'selfCheer') {
      res = yield* ctx.payCost({ type: 'selfCheer', match: cost.filter, min: cost.min ?? cost.n, max: cost.max ?? cost.n, optional: true });
    } else if (cost.kind === 'stageCheer') {
      res = yield* ctx.payCost({ type: 'stageCheer', match: cost.filter, min: cost.min, max: cost.max, optional: true });
    } else if (cost.kind === 'taggedCheer') {
      res = yield* ctx.payCost({
        type: 'stageCheer',
        from: (e) => (e.top.tags || []).includes(cost.tag),
        min: cost.min ?? cost.n,
        max: cost.max ?? cost.n,
        optional: true,
      });
    } else if (cost.kind === 'stacked') {
      res = yield* ctx.payCost({
        type: 'stackedLower',
        match: cost.level ? (c, cctx) => hasBloomLevel(cctx?.engine, c, cost.level) : null,
        min: cost.min ?? cost.n,
        max: cost.max ?? cost.n,
        optional: true,
      });
    }
    if (!res.paid) return;
    state.costPaid = res.count;
    yield* runStepsWithLookMerge(ctx, step.steps.filter((sub) => sub.kind !== 'oncePerTurnMarker'), state);
  },

  *conditional(ctx, step, state) {
    if (evalCondition(ctx, step.cond)) {
      yield* RUNNERS[step.step.kind](ctx, step.step, state);
    }
  },
  *artBonusFlat(ctx, step) {
    ctx.addArtBonus(step.n);
  },
  *artBonusPerPaid(ctx, step, state) {
    const paid = state.costPaid || 0;
    if (paid > 0) ctx.addArtBonus(paid * step.per, `アーカイブ${paid}枚`);
  },
};

function* runStepsWithLookMerge(ctx, steps, state) {
  let i = 0;
  while (i < steps.length) {
    const s0 = steps[i];
    // 連続する lookTop + pickFromLooked(Each) + lookedToBottom/Top/Archive を lookTopDeckAndPick へ統合
    if (s0.kind === 'lookTop' && i + 2 < steps.length &&
        (steps[i + 1].kind === 'pickFromLooked' || steps[i + 1].kind === 'pickFromLookedEach') &&
        (steps[i + 2].kind === 'lookedToBottom' || steps[i + 2].kind === 'lookedToTop' || steps[i + 2].kind === 'lookedToArchive')) {
      const s1 = steps[i + 1];
      const s2 = steps[i + 2];
      const restDest = s2.kind === 'lookedToBottom' ? 'bottom' : (s2.kind === 'lookedToTop' ? 'top' : 'archive');
      if (s1.kind === 'pickFromLookedEach') {
        yield* ctx.lookTopDeckAndPick({
          count: s0.n,
          specs: s1.specs,
          each: true,
          upTo: s1.upTo,
          dest: 'hand',
          rest: restDest,
        });
      } else {
        yield* ctx.lookTopDeckAndPick({
          count: s0.n,
          pick: s1.n,
          upTo: s1.upTo,
          match: s1.filter,
          dest: 'hand',
          rest: restDest,
          revealPicked: s1.revealPicked ?? true,
          skipLabel: s1.rawUpTo ? '加えない' : '見つからなかったことにする',
        });
      }
      i += 3;
      continue;
    }
    yield* RUNNERS[s0.kind](ctx, s0, state);
    i += 1;
  }
}

function makeRun(steps) {
  return function* run(ctx) {
    yield* runStepsWithLookMerge(ctx, steps, {});
  };
}

// ---------- アーツの dmgBonus ----------

function compileArtSentence(s) {
  s = normalize(s);
  let m;
  // パターン10: ステージ存在条件（なら/時）
  if ((m = new RegExp(`^自分のステージに(.+?)がいる${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const inner = m[1].replace(/^ホロメンの/, '');
    const n = Number(m[2]);
    let nm;
    if ((nm = /^〈(.+?)〉$/.exec(inner))) {
      const name = nm[1];
      return { bonus: (ctx) => (ctx.holomems('self', (e) => nameIs(ctx.engine, e.top, name)).length > 0 ? n : 0) };
    }
    const target = parseSelfTarget(inner);
    if (!target) return null;
    return { bonus: (ctx) => (ctx.holomems('self', target.make(ctx)).length > 0 ? n : 0) };
  }
  // パターン5: 推し条件付きアーツ+N
  if ((m = new RegExp(`^自分の推しホロメンが〈([^〉]+)〉${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const name = m[1]; const n = Number(m[2]);
    return { bonus: (ctx) => (nameIs(ctx.engine, ctx.player.oshi, name) ? n : 0) };
  }
  if ((m = new RegExp(`^自分の推しホロメンの色が((?:白|緑|赤|青|紫|黄)(?:か(?:白|緑|赤|青|紫|黄))*)${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const cols = m[1].split('か'); const n = Number(m[2]);
    return { bonus: (ctx) => (ctx.player.oshi && cols.some((col) => hasColorCard(ctx.engine, ctx.player.oshi, col)) ? n : 0) };
  }
  // パターン6: このアーツの対象が〜（なら/時）、このアーツ+N
  if ((m = new RegExp(`^このアーツの対象が、?(.+?)${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const check = parseArtTargetCond(m[1]);
    if (!check) return null;
    const n = Number(m[2]);
    return {
      bonus: (ctx) => {
        if (!ctx.artTarget) return 0;
        const entry = ctx.holomems('opp').find((e) => e.holomem === ctx.artTarget);
        return entry && check(ctx, entry) ? n : 0;
      },
    };
  }
  // パターン10: ステージのエール色/枚数/比較
  if ((m = new RegExp(`^自分のステージにエールが(\\d+)色以上ある${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const colors = Number(m[1]); const n = Number(m[2]);
    return { bonus: (ctx) => (ctx.ownStageCheerColors().length >= colors ? n : 0) };
  }
  if ((m = new RegExp(`^自分のステージに(白|緑|赤|青|紫|黄)?エールが(\\d+)枚以上ある${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const color = m[1] || null; const need = Number(m[2]); const n = Number(m[3]);
    return {
      bonus: (ctx) => {
        const cnt = ctx.holomems('self').reduce((sum, e) => sum + getEffectiveCheerCount(
          ctx, e.holomem, (ch) => !color || getCheerEffectiveColors(ctx, e.holomem, ch).has(color)), 0);
        return cnt >= need ? n : 0;
      },
    };
  }
  if ((m = new RegExp(`^自分のステージのエールの?枚数が相手より(少ない|多い)${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const lt = m[1] === '少ない'; const n = Number(m[2]);
    return {
      bonus: (ctx) => {
        const selfC = ctx.holomems('self').reduce((sum, e) => sum + getEffectiveCheerCount(ctx, e.holomem), 0);
        const oppC = ctx.holomems('opp').reduce((sum, e) => sum + getEffectiveCheerCount(ctx, e.holomem), 0);
        return (lt ? selfC < oppC : selfC > oppC) ? n : 0;
      },
    };
  }
  if ((m = /^自分のステージのエール1色につき、このアーツ\+(\d+)$/.exec(s))) {
    const n = Number(m[1]);
    return { bonus: (ctx) => ctx.ownStageCheerColors().length * n };
  }
  if ((m = /^このホロメンの(白|緑|赤|青|紫|黄)?エール1枚につき、このアーツ\+(\d+)$/.exec(s))) {
    const color = m[1] || null; const n = Number(m[2]);
    return {
      bonus: (ctx) => getEffectiveCheerCount(
        ctx, ctx.sourceHolomem, (ch) => !color || getCheerEffectiveColors(ctx, ctx.sourceHolomem, ch).has(color)) * n,
    };
  }
  if ((m = /^このホロメンに付いている〈([^〉]+)〉1枚につき、このアーツ\+(\d+)$/.exec(s))) {
    const name = m[1]; const n = Number(m[2]);
    return { bonus: (ctx) => (ctx.sourceHolomem?.attachments.filter((a) => nameIs(ctx.engine, a, name)).length || 0) * n };
  }
  if ((m = /^自分のステージの異なるカード名の(.+?)1人につき、このアーツ\+(\d+)$/.exec(s))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    const n = Number(m[2]);
    return {
      bonus: (ctx) => new Set(ctx.holomems('self', target.make(ctx)).map((e) => e.top.name)).size * n,
    };
  }
  if ((m = /^自分の#(\S+?)を持つホロメン1人につき、このアーツ\+(\d+)$/.exec(s))) {
    const tag = normalizeTag(m[1]); const n = Number(m[2]);
    return { bonus: (ctx) => ctx.holomems('self', (e) => (e.top.tags || []).includes(tag)).length * n };
  }
  if ((m = /^自分のアーカイブの(.+?)1枚につき、このアーツ\+(\d+)$/.exec(s))) {
    const filter = parseCardFilter(m[1]);
    if (!filter) return null;
    const n = Number(m[2]);
    return { bonus: (ctx) => ctx.player.archive.filter((c) => filter(c, ctx)).length * n };
  }
  // パターン14: このホロメンに(ツール/マスコット/ファン/色エール/〈X〉)が付いている(時|なら)、このアーツ+N
  if ((m = new RegExp(`^このホロメンに(.+?)が付いている${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const check = parseAttachedCheck(m[1]);
    if (!check) return null;
    const n = Number(m[2]);
    return { bonus: (ctx) => (check(ctx, ctx.sourceHolomem) ? n : 0) };
  }
  if ((m = new RegExp(`^このターンに自分がサポートカードを使っていた${COND_END}、このアーツ\\+(\\d+)$`).exec(s))) {
    const n = Number(m[1]);
    return { bonus: (ctx) => (ctx.player.usedSupportThisTurn ? n : 0) };
  }
  if ((m = /^このアーツ\+(\d+)$/.exec(s))) {
    return { step: { kind: 'artBonusFlat', n: Number(m[1]) } };
  }
  const step = compileSentence(s);
  return step ? { step } : null;
}

function compileArt(text) {
  const { zones, oncePerTurn, text: stripped } = extractPrefixes(text);
  const list = sentences(stripped);
  if (list.length === 0) return null;
  const bonuses = [];
  const steps = [];
  for (const s of list) {
    const r = compileArtSentence(s);
    if (!r) return null;
    if (r.bonus) bonuses.push(r.bonus);
    else if (r.step) {
      if (r.step.kind === 'modifyPrevNoLife') {
        const prev = steps[steps.length - 1];
        if (!prev || prev.kind !== 'specialDamage') return null;
        prev.noLife = true;
        continue;
      }
      if (r.step.kind !== 'ignore' && r.step.kind !== 'oncePerTurnMarker') steps.push(r.step);
    }
  }
  const def = {};
  // [領域限定] はアーツ自体の使用禁止ではなく効果/dmgBonus の発動のみを制限する（13.5 / hBP09-018 準拠）。
  if (oncePerTurn) def.oncePerTurn = true;
  if (bonuses.length > 0) {
    def.dmgBonus = (ctx) => {
      if (zones && !checkAreaGuard(ctx, zones)) return 0;
      return bonuses.reduce((sum, b) => sum + b(ctx), 0);
    };
  }
  if (steps.length > 0) {
    const innerRun = makeRun(steps);
    def.run = zones
      ? function* (ctx) {
        if (!checkAreaGuard(ctx, zones)) return;
        yield* innerRun(ctx);
      }
      : innerRun;
  }
  return (def.dmgBonus || def.run) ? def : null;
}

// ---------- 装着カード（ツール/マスコット/ファン） ----------

function composeNumeric(prev, fn) {
  return prev ? (...args) => prev(...args) + fn(...args) : fn;
}

function compileAttached(text) {
  const blocks = normalize(text).split(/\n+/).map((b) => b.trim()).filter(Boolean);
  const attached = {};
  const def = {};
  let tainted = false;
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i].replace(/^■/, '').replace(/。$/, '');
    let m;
    if (IGNORABLE.some((rx) => rx.test(b)) || /^[ 　]*$/.test(b)) { i++; continue; }
    if ((m = /^この(マスコット|ツール|ファン)が付いているホロメンのアーツ\+(\d+)$/.exec(b))) {
      const n = Number(m[2]);
      attached.artsPlus = composeNumeric(attached.artsPlus, () => n);
      i++; continue;
    }
    if ((m = /^この(マスコット|ツール|ファン)が付いているホロメンのHP\+(\d+)$/.exec(b))) {
      const n = Number(m[2]);
      attached.hpPlus = composeNumeric(attached.hpPlus, () => n);
      i++; continue;
    }
    if ((m = /^この(マスコット|ツール|ファン)が付いているホロメンが受けるダメージ([+-])(\d+)$/.exec(b))) {
      const delta = (m[2] === '-' ? -1 : 1) * Number(m[3]);
      attached.damageDelta = composeNumeric(attached.damageDelta, () => delta);
      i++; continue;
    }
    if ((m = /^この(マスコット|ツール|ファン)が付いているホロメンがセンターポジションかコラボポジションで受けるダメージ([+-])(\d+)$/.exec(b))) {
      const delta = (m[2] === '-' ? -1 : 1) * Number(m[3]);
      attached.damageDelta = composeNumeric(attached.damageDelta, (h, z) => (z === 'center' || z === 'collab' ? delta : 0));
      i++; continue;
    }
    if ((m = /^この(マスコット|ツール|ファン)が付いている#(\S+?)を持たないホロメンが受けるダメージ([+-])(\d+)$/.exec(b))) {
      const tag = normalizeTag(m[2]);
      const delta = (m[3] === '-' ? -1 : 1) * Number(m[4]);
      attached.damageDelta = composeNumeric(attached.damageDelta, (h) => ((h.stack[0].tags || []).includes(tag) ? 0 : delta));
      i++; continue;
    }
    if ((m = /^この(ファン|マスコット|ツール)が付いているホロメンが、相手のセンターホロメンに与える特殊ダメージ\+(\d+)$/.exec(b))) {
      const n = Number(m[2]);
      attached.specialDmgPlus = composeNumeric(attached.specialDmgPlus, (src, targetEntry) => (targetEntry.pos.zone === 'center' ? n : 0));
      i++; continue;
    }
    if ((m = /^このファンは、自分の〈(.+?)〉だけに付けられ、1人につき何枚でも付けられる$/.exec(b))) {
      const name = m[1];
      def.attachRule = { canAttach: (h, e) => nameIs(e, h.stack[0], name), unlimited: true };
      i++; continue;
    }
    if ((m = /^◆(1st以上の)?〈(.+?)〉に付いていたら能力追加$/.exec(b))) {
      const needLevel = !!m[1];
      const name = m[2];
      const hostOk = (h, e) =>
        nameIs(e, h.stack[0], name) &&
        (!needLevel || matchCard({ engine: e }, h.stack[0], { minLevel: '1st' }, { holomem: h }));
      const next = (blocks[i + 1] || '').replace(/^■/, '').replace(/。$/, '');
      const hm = /^この(マスコット|ツール|ファン)が付いているホロメンのHP\+(\d+)$/.exec(next);
      const am = /^この(マスコット|ツール|ファン)が付いているホロメンのアーツ\+(\d+)$/.exec(next);
      const dm = /^この(マスコット|ツール|ファン)が付いているホロメンが受けるダメージ([+-])(\d+)$/.exec(next);
      if (hm) {
        const n = Number(hm[2]);
        attached.hpPlus = composeNumeric(attached.hpPlus, (h, e) => (hostOk(h, e) ? n : 0));
        i += 2; continue;
      }
      if (am) {
        const n = Number(am[2]);
        attached.artsPlus = composeNumeric(attached.artsPlus, (h, e) => (hostOk(h, e) ? n : 0));
        i += 2; continue;
      }
      if (dm) {
        const delta = (dm[2] === '-' ? -1 : 1) * Number(dm[3]);
        attached.damageDelta = composeNumeric(attached.damageDelta, (h, z, e) => (hostOk(h, e) ? delta : 0));
        i += 2; continue;
      }
      tainted = true;
      i += 2; continue;
    }
    tainted = true;
    i++;
  }
  if (tainted) return def.attachRule ? { attachRule: def.attachRule } : null;
  if (Object.keys(attached).length === 0 && !def.attachRule) return null;
  if (Object.keys(attached).length > 0) def.attached = attached;
  return def;
}

// ---------- サポート（スタッフ/アイテム/イベント） ----------

/** 単一の前置条件句を canUse 関数へコンパイル (パターン13) */
function parseSupportPrecondClause(clause) {
  let m;
  if ((m = /^自分の手札がこのカードを含まずに(\d+)枚(以上|以下)$/.exec(clause))) {
    const n = Number(m[1]); const over = m[2] === '以上';
    return (ctx) => { const others = ctx.player.hand.length - 1; return over ? others >= n : others <= n; };
  }
  if ((m = /^自分のライフが(\d+)以下$/.exec(clause))) {
    const n = Number(m[1]);
    return (ctx) => ctx.player.life.length <= n;
  }
  if ((m = /^自分のライフが相手より(少ない|多い)$/.exec(clause))) {
    const lt = m[1] === '少ない';
    return (ctx) => (lt ? ctx.player.life.length < ctx.opponent.life.length : ctx.player.life.length > ctx.opponent.life.length);
  }
  if ((m = /^自分の推しホロメンが(白|緑|赤|青|紫|黄)の〈([^〉]+)〉$/.exec(clause))) {
    const col = m[1]; const name = m[2];
    return (ctx) => !!ctx.player.oshi && hasColorCard(ctx.engine, ctx.player.oshi, col) && nameIs(ctx.engine, ctx.player.oshi, name);
  }
  if ((m = /^自分の推しホロメンが(〈[^〉]+〉(?:か〈[^〉]+〉)*)$/.exec(clause))) {
    const names = [...m[1].matchAll(/〈([^〉]+)〉/g)].map((x) => x[1]);
    return (ctx) => names.some((n) => nameIs(ctx.engine, ctx.player.oshi, n));
  }
  if ((m = /^自分のステージのホロメン全員が(.+?)$/.exec(clause))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return (ctx) => {
      const hs = ctx.holomems('self');
      return hs.length > 0 && hs.every(target.make(ctx));
    };
  }
  if ((m = /^自分のコラボホロメンがいる$/.exec(clause))) {
    return (ctx) => !!ctx.player.collab;
  }
  if ((m = /^自分のセンターホロメンが(.+?)$/.exec(clause))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return (ctx) => {
      if (!ctx.player.center) return false;
      const entry = ctx.holomems('self').find((e) => e.pos.zone === 'center');
      return !!entry && target.make(ctx)(entry);
    };
  }
  if ((m = /^お互いのセンターホロメンが(.+?)$/.exec(clause))) {
    const target = parseSelfTarget(m[1]);
    if (!target) return null;
    return (ctx) => {
      const sEntry = ctx.holomems('self').find((e) => e.pos.zone === 'center');
      const oEntry = ctx.holomems('opp').find((e) => e.pos.zone === 'center');
      if (!sEntry || !oEntry) return false;
      const fn = target.make(ctx);
      return fn(sEntry) && fn(oEntry);
    };
  }
  if ((m = /^自分の前のターンに自分のホロメンがダウンしていた$/.exec(clause))) {
    return (ctx) => !!ctx.player.downedLastTurn;
  }
  return null;
}

/** 単一ステップがゲーム状態を変更し得るか (10.7.2.3.7 空振り判定用) */
function stepAntiWhiffCheck(step) {
  if (!step) return null;
  switch (step.kind) {
    case 'draw':
    case 'drawThenArchive':
    case 'drawThenReturn':
    case 'lookTop':
    case 'searchToHand':
    case 'searchToHandEach':
    case 'searchAttach':
    case 'millToHoloPower':
      return (ctx) => ctx.player.deck.length > 0;
    case 'searchToStage':
    case 'searchToStageEach':
      return (ctx) => ctx.player.deck.length > 0 && ctx.engine._stageCount(ctx.player) < 6;
    case 'cheerDeckTopTo':
    case 'cheerDeckSearchTo':
      return (ctx) => ctx.player.cheerDeck.length > 0 && ctx.holomems('self', step.target.make(ctx)).length > 0;
    case 'archiveToHand':
      return (ctx) => ctx.player.archive.some((c) => step.filter(c, ctx));
    case 'archiveCheerTo':
      return (ctx) =>
        ctx.player.archive.some((c) => step.cheerFilter(c, ctx)) &&
        ctx.holomems('self', step.target.make(ctx)).length > 0;
    case 'archiveCheerToCheerDeck':
      return (ctx) => ctx.player.archive.some((c) => c.kind === 'cheer');
    case 'archiveAttach':
      return (ctx) =>
        ctx.player.archive.some((c) => step.filter(c, ctx)) &&
        ctx.holomems('self', step.target.make(ctx)).length > 0;
    case 'healChoose':
    case 'healAllChoose':
      return (ctx) => ctx.holomems('self', (e) => step.target.make(ctx)(e) && (e.holomem.damage || 0) > 0).length > 0;
    case 'moveStageCheer':
      return (ctx) => {
        const hs = ctx.holomems('self');
        return hs.length >= 2 && hs.some((e) => e.holomem.cheers.length > 0) &&
          hs.some((e) => step.target.make(ctx)(e));
      };
    case 'turnArtsPlus':
      return (ctx) => ctx.holomems('self', step.target.make(ctx)).length > 0;
    case 'specialDamage':
    case 'forceDown':
      return (ctx) => ctx.holomems('opp', step.target.filter(ctx)).length > 0;
    default:
      return null;
  }
}

/** サポート空振り防止 canUse 自動生成 (パターン15 / 10.7.2.3.7) */
function buildAntiWhiffCanUse(steps) {
  if (!steps || steps.length === 0) return null;
  const checks = [];
  for (const st of steps) {
    if (st.kind === 'pickFromLooked' || st.kind === 'pickFromLookedEach' ||
        st.kind === 'lookedToBottom' || st.kind === 'lookedToTop' || st.kind === 'lookedToArchive') {
      continue;
    }
    const fn = stepAntiWhiffCheck(st);
    if (!fn) return null; // 未知ステップがある場合は過剰制限を避ける
    checks.push(fn);
  }
  if (checks.length === 0) return null;
  if (checks.length === 1) return checks[0];
  return (ctx) => checks.some((fn) => fn(ctx));
}

function combineCanUse(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (ctx) => !!a(ctx) && !!b(ctx);
}

function compileSupport(text, cardNumber = null) {
  let norm = normalize(text).replace(/\n+/g, '');
  let canUse = null;
  const preCosts = [];
  let m;

  // 強制コスト前置条件
  while (true) {
    if ((m = /^このカードは、自分のホロパワー(\d+)枚をアーカイブしなければ使えない。/.exec(norm))) {
      const n = Number(m[1]);
      canUse = combineCanUse(canUse, (ctx) => ctx.player.holoPower.length >= n);
      preCosts.push(function* (ctx) {
        yield* ctx.archiveHoloPowerTop(n);
      });
      norm = norm.slice(m[0].length);
      continue;
    }
    if ((m = /^このカードは、自分のステージのエール(\d+)枚をアーカイブしなければ使えない。/.exec(norm))) {
      const n = Number(m[1]);
      canUse = combineCanUse(canUse, (ctx) =>
        ctx.holomems('self').reduce((sum, e) => sum + e.holomem.cheers.length, 0) >= n);
      preCosts.push(function* (ctx) {
        yield* ctx.payCost({ type: 'stageCheer', count: n });
      });
      norm = norm.slice(m[0].length);
      continue;
    }
    // パターン13: 一般前置条件（で、による複合条件も分割チェック）
    if ((m = /^このカードは、(.+?)(?:で?なければ使えない|時にしか使えない|の時にしか使えない)。/.exec(norm))) {
      const clauses = m[1].split('で、').map((c) => c.trim()).filter(Boolean);
      let okAll = true;
      let combined = null;
      for (const cl of clauses) {
        const fn = parseSupportPrecondClause(cl);
        if (!fn) { okAll = false; break; }
        combined = combineCanUse(combined, fn);
      }
      if (!okAll || !combined) break;
      canUse = combineCanUse(canUse, combined);
      norm = norm.slice(m[0].length);
      continue;
    }
    break;
  }

  const compiled = compileStepsWithMeta(norm);
  if (!compiled) return null;
  const { steps, oncePerTurn } = compiled;

  // パターン15: サポート空振り防止 canUse 自動付与 (10.7.2.3.7)
  const antiWhiff = buildAntiWhiffCanUse(steps);
  canUse = combineCanUse(canUse, antiWhiff);

  if (oncePerTurn) {
    const key = `${cardNumber || 'support'}:oncePerTurn`;
    canUse = combineCanUse(canUse, (ctx) => !ctx.oncePerTurnUsed(key));
    const bodyRun = makeRun(steps);
    const def = {
      oncePerTurn: true,
      run: function* (ctx) {
        if (ctx.oncePerTurnUsed(key)) return;
        ctx.markOncePerTurn(key);
        for (const pre of preCosts) yield* pre(ctx);
        yield* bodyRun(ctx);
      },
    };
    if (canUse) def.canUse = canUse;
    return def;
  }

  const bodyRun = makeRun(steps);
  const def = {
    run: function* (ctx) {
      for (const pre of preCosts) yield* pre(ctx);
      yield* bodyRun(ctx);
    },
  };
  if (canUse) def.canUse = canUse;
  return def;
}

// ---------- 推しスキル ----------

function compileOshiSkill(skillText) {
  const norm = normalize(skillText).replace(/\n+/g, '');
  const m = /^\[ホロパワー：-?(\d+|X)(?:消費)?\](.*?)\[(ターンに1回|ゲームに1回)\](.+)$/.exec(norm);
  if (!m) return null;
  if (m[1] === 'X') return null;
  const body = m[4];
  if (/時に使える：/.test(body)) return null;
  const steps = compileSteps(body);
  if (!steps) return null;
  return { name: m[2], run: makeRun(steps) };
}

// ---------- カード全体のコンパイル ----------

/**
 * 正規化済みカード1種をコンパイルし、解釈できたスキル枠だけの定義を返す。
 * 1枠も解釈できなければ null。
 */
export function compileCard(card) {
  const def = {};

  for (const kw of card.keywords || []) {
    if (kw.subtype === 'ブルームエフェクト' || kw.subtype === 'コラボエフェクト') {
      const { zones, oncePerTurn: prefixOnce, text: stripped } = extractPrefixes(kw.text);
      let text = stripped;
      let guard = null;
      const gm = new RegExp(`^DebutからBloomした${COND_END}、(.*)$`).exec(text.replace(/\n/g, ''));
      if (gm && kw.subtype === 'ブルームエフェクト') {
        guard = (ctx) => hasBloomLevel(ctx?.engine, ctx.sourceHolomem?.stack?.[1], 'Debut');
        text = gm[1];
      }
      const compiled = compileStepsWithMeta(text);
      if (compiled) {
        const inner = makeRun(compiled.steps);
        const once = prefixOnce || compiled.oncePerTurn;
        const slot = kw.subtype === 'ブルームエフェクト' ? 'bloomEffect' : 'collabEffect';
        const optKey = `${card.number || 'card'}:${slot}:${kw.name || ''}`;
        const run = function* (ctx) {
          if (zones && !checkAreaGuard(ctx, zones)) {
            ctx.log('領域限定条件を満たしていない');
            return;
          }
          if (once && ctx.oncePerTurnUsed(optKey)) {
            ctx.log('ターンに1回制限により発動済み');
            return;
          }
          if (guard && !guard(ctx)) {
            ctx.log('発動条件を満たしていない');
            return;
          }
          if (once) ctx.markOncePerTurn(optKey);
          yield* inner(ctx);
        };
        const slotDef = { name: kw.name, run };
        if (zones) slotDef.zone = zones;
        if (once) slotDef.oncePerTurn = true;
        // ターン/推し条件のみのスキルや [ターンに1回] / DebutからBloomした時 は canUse でも事前ゲートし、
        // 条件外で《コラボエフェクト》ログや空トリガーが積まれないようにする。
        let slotCanUse = guard || null;
        if (compiled.steps.length > 0 && compiled.steps[0].kind === 'conditional'
            && STATIC_COND_KINDS.has(compiled.steps[0].cond.kind)
            && compiled.steps.every((st) => st.kind === 'shuffleDeck' || st.kind === 'shuffleCheerDeck' || st === compiled.steps[0])) {
          const condMeta = compiled.steps[0].cond;
          slotCanUse = combineCanUse(slotCanUse, (ctx) => evalCondition(ctx, condMeta));
        }
        if (once) slotCanUse = combineCanUse(slotCanUse, (ctx) => !ctx.oncePerTurnUsed(optKey));
        if (slotCanUse) slotDef.canUse = slotCanUse;
        def[slot] = slotDef;
      }
    }
  }

  if (card.kind === 'support' && card.supportText) {
    if (['ツール', 'マスコット', 'ファン'].includes(card.supportType)) {
      const attachedDef = compileAttached(card.supportText);
      if (attachedDef) Object.assign(def, attachedDef);
    } else {
      const supportDef = compileSupport(card.supportText, card.number);
      if (supportDef) def.support = supportDef;
    }
  }

  for (const art of card.arts || []) {
    if (!art.text) continue;
    const artDef = compileArt(art.text);
    if (artDef) {
      def.arts = def.arts || {};
      def.arts[art.name] = artDef;
    }
  }

  if (card.kind === 'oshi') {
    for (const skill of card.oshiSkills || []) {
      const compiled = compileOshiSkill(skill.text);
      if (compiled) {
        if (skill.sp) def.spOshiSkill = compiled;
        else def.oshiSkill = compiled;
      }
    }
  }

  if (Object.keys(def).length === 0) return null;
  def.number = card.number;
  def.autoCompiled = true;
  return def;
}
