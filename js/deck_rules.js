// 公式デッキ構築ルール共通バリデータ（デッキビルダー用・非ES Module）
// 正本データ: json_file/deck_rules.json（battle_simulator_v2/core/deck-rules.js と共有）
// ルール根拠: battle_simulator_v2/docs/RULES_SPEC.md §4（総合ルール ver.1.10.1 §6.1）
(function (global) {
  const DEFAULT_DECK_RULES = {
    updatedAt: "2026-12-19",
    sizes: { oshi: 1, main: 50, cheer: 20 },
    maxCopies: 4,
    limit1: {
      "hBP01-030": "IRyS",
      "hBP07-101": "ASMRマイク"
    },
    banned: {},
    comboLimits: []
  };

  function isTeachingCard(card) {
    if (!card) return false;
    return card.number === "null" || card.number === null;
  }

  function getCardNumber(card) {
    if (!card || isTeachingCard(card)) return null;
    if (card.number) return card.number;
    return (card.id || "").split("_")[0] || null;
  }

  function isUnlimitedInDeck(card) {
    if (!card) return false;
    if (card.unlimitedInDeck) return true;
    return (card.skills || []).some(
      (sk) => sk && sk.type === "エクストラ" && String(sk.text || sk.name || "").includes("デッキに何枚でも入れられる")
    );
  }

  function getCardCategory(card) {
    if (!card || isTeachingCard(card)) return "excluded";
    const type = card.card_type || "";
    if (type === "推しホロメン") return "oshi";
    if (type === "エール") return "cheer";
    if (type === "ホロメン" || type === "Buzzホロメン" || type.startsWith("サポート")) return "main";
    return "excluded";
  }

  function normalizeRules(rules) {
    const r = rules || DEFAULT_DECK_RULES;
    return {
      updatedAt: r.updatedAt || DEFAULT_DECK_RULES.updatedAt,
      sizes: {
        oshi: r.sizes && r.sizes.oshi != null ? r.sizes.oshi : DEFAULT_DECK_RULES.sizes.oshi,
        main: r.sizes && r.sizes.main != null ? r.sizes.main : DEFAULT_DECK_RULES.sizes.main,
        cheer: r.sizes && r.sizes.cheer != null ? r.sizes.cheer : DEFAULT_DECK_RULES.sizes.cheer
      },
      maxCopies: r.maxCopies != null ? r.maxCopies : DEFAULT_DECK_RULES.maxCopies,
      limit1: r.limit1 || DEFAULT_DECK_RULES.limit1,
      banned: r.banned || {},
      comboLimits: Array.isArray(r.comboLimits) ? r.comboLimits : []
    };
  }

  function getCopyLimit(card, rules) {
    const r = normalizeRules(rules);
    if (!card || isTeachingCard(card)) return 0;
    const cat = getCardCategory(card);
    if (cat === "excluded") return 0;
    if (cat === "oshi") return r.sizes.oshi;
    if (cat === "cheer") return Infinity;
    const num = getCardNumber(card);
    if (num && r.banned[num]) return 0;
    if (num && r.limit1[num]) return 1;
    if (isUnlimitedInDeck(card)) return Infinity;
    return r.maxCopies;
  }

  function countByNumber(deckIds, cardMap) {
    const tally = new Map();
    for (const id of deckIds || []) {
      const card = cardMap[id];
      if (!card || getCardCategory(card) !== "main") continue;
      const num = getCardNumber(card);
      if (!num) continue;
      const prev = tally.get(num) || { count: 0, name: card.name || num, unlimited: false };
      prev.count += 1;
      if (isUnlimitedInDeck(card)) prev.unlimited = true;
      tally.set(num, prev);
    }
    return tally;
  }

  function classifyDeck(deckIds, cardMap) {
    const counts = { oshi: 0, main: 0, cheer: 0, excluded: 0, unknown: 0 };
    for (const id of deckIds || []) {
      const card = cardMap[id];
      if (!card) {
        counts.unknown += 1;
        continue;
      }
      const cat = getCardCategory(card);
      if (cat === "oshi") counts.oshi += 1;
      else if (cat === "main") counts.main += 1;
      else if (cat === "cheer") counts.cheer += 1;
      else counts.excluded += 1;
    }
    return counts;
  }

  function canAddCard(deckIds, card, cardMap, rules) {
    const r = normalizeRules(rules);
    if (!card) return { ok: false, reason: "カード情報が見つかりません" };
    if (isTeachingCard(card)) {
      return { ok: false, reason: `説明用カード「${card.name}」はデッキに登録できません` };
    }
    const cat = getCardCategory(card);
    if (cat === "excluded") {
      return { ok: false, reason: `「${card.name}」はデッキに登録できないカード種別です` };
    }

    const counts = classifyDeck(deckIds, cardMap);
    if (cat === "oshi" && counts.oshi >= r.sizes.oshi) {
      return { ok: false, reason: `推しホロメンは${r.sizes.oshi}枚までです` };
    }
    if (cat === "cheer" && counts.cheer >= r.sizes.cheer) {
      return { ok: false, reason: `エールデッキは最大${r.sizes.cheer}枚までです` };
    }
    if (cat === "main") {
      if (counts.main >= r.sizes.main) {
        return { ok: false, reason: `メインデッキは最大${r.sizes.main}枚までです` };
      }
      const num = getCardNumber(card);
      const tally = countByNumber(deckIds, cardMap);
      const current = num && tally.has(num) ? tally.get(num).count : 0;
      const limit = getCopyLimit(card, r);
      if (limit === 0) {
        return { ok: false, reason: `「${card.name}」(${num}) は禁止カードのため入れられません` };
      }
      if (current >= limit) {
        if (num && r.limit1[num]) {
          return { ok: false, reason: `「${card.name}」(${num}) は制限カードのためデッキに1枚までです` };
        }
        return { ok: false, reason: `「${card.name}」(${num}) は同一カードナンバー${r.maxCopies}枚までです` };
      }
    }
    return { ok: true, reason: "" };
  }

  function validateDeck(deckIds, cardMap, rules) {
    const r = normalizeRules(rules);
    const counts = classifyDeck(deckIds, cardMap);
    const errors = [];
    const excludedSeen = new Set();
    const unknownSeen = new Set();

    for (const id of deckIds || []) {
      const card = cardMap[id];
      if (!card) {
        if (!unknownSeen.has(id)) {
          unknownSeen.add(id);
          errors.push(`不明なカードIDが含まれています: ${id}`);
        }
      } else if (isTeachingCard(card) || getCardCategory(card) === "excluded") {
        if (!excludedSeen.has(id)) {
          excludedSeen.add(id);
          errors.push(`説明用カード「${card.name || id}」(${id}) はデッキに登録できません`);
        }
      }
    }

    if (counts.oshi !== r.sizes.oshi) {
      errors.push(`推しホロメンはちょうど${r.sizes.oshi}枚必要です（現在 ${counts.oshi}枚）`);
    }
    if (counts.main !== r.sizes.main) {
      errors.push(`メインデッキはちょうど${r.sizes.main}枚必要です（現在 ${counts.main}枚）`);
    }
    if (counts.cheer !== r.sizes.cheer) {
      errors.push(`エールデッキはちょうど${r.sizes.cheer}枚必要です（現在 ${counts.cheer}枚）`);
    }

    const tally = countByNumber(deckIds, cardMap);
    for (const [num, info] of tally.entries()) {
      if (r.banned[num]) {
        errors.push(`「${info.name}」(${num}) は禁止カードです（現在 ${info.count}枚）`);
      } else if (r.limit1[num]) {
        if (info.count > 1) {
          errors.push(`「${info.name}」(${num}) は制限カードのため1枚までです（現在 ${info.count}枚）`);
        }
      } else if (!info.unlimited && info.count > r.maxCopies) {
        errors.push(`「${info.name}」(${num}) は同一カードナンバー${r.maxCopies}枚までです（現在 ${info.count}枚）`);
      }
    }

    return {
      valid: errors.length === 0,
      counts,
      errors,
      rules: r
    };
  }

  global.DeckRules = {
    DEFAULT_DECK_RULES,
    isTeachingCard,
    getCardNumber,
    isUnlimitedInDeck,
    getCardCategory,
    getCopyLimit,
    countByNumber,
    classifyDeck,
    canAddCard,
    validateDeck
  };
})(window);
