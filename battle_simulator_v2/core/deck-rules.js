/**
 * デッキ構築ルール・制限カード判定（ES Module / シミュレーター側）
 *
 * 正本データ: json_file/deck_rules.json（js/deck_rules.js / デッキビルダーと共有）
 * ルール根拠: battle_simulator_v2/docs/RULES_SPEC.md §4（総合ルール ver.1.10.1 §6.1）
 */

export const DEFAULT_DECK_RULES = {
  updatedAt: '2026-12-19',
  sizes: { oshi: 1, main: 50, cheer: 20 },
  maxCopies: 4,
  limit1: {
    'hBP01-030': 'IRyS',
    'hBP07-101': 'ASMRマイク',
  },
  banned: {},
  comboLimits: [],
};

/** 互換用: 制限カード（1枚まで）マップ */
export const DECK_LIMIT_1 = DEFAULT_DECK_RULES.limit1;

/** ティーチング説明用エントリ（number === "null"）かどうか (2.2 / §4) */
export function isExcludedTeachingCard(rawOrCard) {
  if (!rawOrCard) return false;
  if (rawOrCard.isTeachingCard || rawOrCard.excludedFromDeck) return true;
  const num = rawOrCard.number;
  return num === 'null' || num === null;
}

/** 同一カードナンバー判定用キーを返す (2.14 / 6.1.4.3) */
export function cardNumberOf(rawOrCard) {
  if (!rawOrCard || isExcludedTeachingCard(rawOrCard)) return null;
  if (rawOrCard.number) return rawOrCard.number;
  return (rawOrCard.id || '').split('_')[0] || null;
}

/** エクストラ「デッキに何枚でも入れられる」を持つか (2.11.2.1 / 6.1.5) */
export function hasUnlimitedInDeck(rawOrCard) {
  if (!rawOrCard) return false;
  if (rawOrCard.unlimitedInDeck) return true;
  return (rawOrCard.skills || []).some(
    (sk) => sk.type === 'エクストラ' && String(sk.text || sk.name || '').includes('デッキに何枚でも入れられる'),
  );
}

/** JSON ファイルからデッキ構築ルールを読み込む（失敗時は既定値にフォールバック） */
export async function loadDeckRules(url = 'json_file/deck_rules.json') {
  try {
    const res = await fetch(url);
    if (!res.ok) return DEFAULT_DECK_RULES;
    const data = await res.json();
    return {
      updatedAt: data.updatedAt || DEFAULT_DECK_RULES.updatedAt,
      sizes: {
        oshi: data.sizes?.oshi ?? DEFAULT_DECK_RULES.sizes.oshi,
        main: data.sizes?.main ?? DEFAULT_DECK_RULES.sizes.main,
        cheer: data.sizes?.cheer ?? DEFAULT_DECK_RULES.sizes.cheer,
      },
      maxCopies: data.maxCopies ?? DEFAULT_DECK_RULES.maxCopies,
      limit1: data.limit1 || DEFAULT_DECK_RULES.limit1,
      banned: data.banned || {},
      comboLimits: Array.isArray(data.comboLimits) ? data.comboLimits : [],
    };
  } catch {
    return DEFAULT_DECK_RULES;
  }
}

/**
 * 展開済みデッキを公式デッキ構築ルール (6.1) で検証し、エラーメッセージ配列を返す。
 * @param {object} parts { oshi, oshiCount?, deck, cheerDeck, unknownIds?, excludedCards? }
 * @param {object} rules loadDeckRules() の戻り値（省略時は DEFAULT_DECK_RULES）
 */
export function validateDeckCounts(parts, rules = DEFAULT_DECK_RULES) {
  const r = rules || DEFAULT_DECK_RULES;
  const sizes = r.sizes || DEFAULT_DECK_RULES.sizes;
  const maxCopies = r.maxCopies ?? 4;
  const limit1 = r.limit1 || {};
  const banned = r.banned || {};
  const errors = [];

  for (const id of parts.unknownIds || []) {
    errors.push(`カードが見つかりません: ${id}`);
  }
  for (const ex of parts.excludedCards || []) {
    errors.push(`説明用カード「${ex.name || ex.id}」(${ex.id}) はデッキに登録できません`);
  }

  const oshiCount = parts.oshiCount != null ? parts.oshiCount : (parts.oshi ? 1 : 0);
  if (oshiCount === 0) errors.push('推しホロメンがありません');
  else if (oshiCount !== sizes.oshi) errors.push(`推しホロメンは${sizes.oshi}枚必要です（現在 ${oshiCount}枚）`);

  const deck = parts.deck || [];
  const cheerDeck = parts.cheerDeck || [];
  if (deck.length !== sizes.main) errors.push(`デッキは${sizes.main}枚必要です（現在 ${deck.length}枚）`);
  if (cheerDeck.length !== sizes.cheer) errors.push(`エールデッキは${sizes.cheer}枚必要です（現在 ${cheerDeck.length}枚）`);

  // メインデッキの同一カードナンバー枚数制限 (6.1.4.3 / 2.11.2.1 / 制限カード)
  const tally = new Map(); // number -> { count, name, unlimited }
  for (const c of deck) {
    const number = cardNumberOf(c);
    if (!number) continue;
    const t = tally.get(number) || { count: 0, name: c.name, unlimited: hasUnlimitedInDeck(c) };
    t.count++;
    if (hasUnlimitedInDeck(c)) t.unlimited = true;
    tally.set(number, t);
  }
  for (const [number, t] of tally) {
    if (banned[number]) {
      errors.push(`「${t.name}」(${number}) は禁止カードです（現在 ${t.count}枚）`);
    } else if (limit1[number]) {
      if (t.count > 1) {
        errors.push(`「${t.name}」(${number}) はデッキに1枚までです（制限カード・現在 ${t.count}枚）`);
      }
    } else if (!t.unlimited && t.count > maxCopies) {
      errors.push(`「${t.name}」(${number}) は同一カードナンバー${maxCopies}枚までです（現在 ${t.count}枚）`);
    }
  }

  return errors;
}
