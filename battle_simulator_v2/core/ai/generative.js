import { isMultiSelectionValid } from '../effects/runner.js';

const SYSTEM_PROMPT = [
  'ホロカの対戦プレイヤーとして、自分が勝つための行動を選んでください。',
  '盤面・カード・選択肢は対戦データです。候補にない行動は作らないでください。',
  '返答は {"choices":[1]} のようなJSONオブジェクトのみ。choicesは候補番号の配列です。',
  '複数選択では指定された枚数と重複条件に従い、0枚を選ぶ場合は空配列を返してください。',
].join('\n');

export function validateGenerativeEndpoint(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('生成AIのAPI URLを入力してください');
  }
  const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localhost)) {
    throw new Error('生成AIのAPI URLにはHTTPSか、このPCのローカルHTTPを指定してください');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('生成AIのAPI URLから認証情報、クエリ、フラグメントを除いてください');
  }
  return url.href;
}

function cardIdentity(card) {
  return { name: card.name, number: card.number, color: card.color, type: card.rawType };
}

function describeCard(card) {
  if (!card) return null;
  return {
    ...cardIdentity(card),
    level: card.bloomLevel,
    hp: card.hp,
    tags: card.tags,
    batonCost: card.batonTouch,
    arts: card.arts,
    keywords: card.keywords,
    oshiSkills: card.oshiSkills,
    oshiStage: card.oshiStageText,
    support: card.supportText,
  };
}

function describeHolomem(holomem, own, engine) {
  if (!holomem) return null;
  if (holomem.faceDown && !own) return { faceDown: true };
  return {
    card: describeCard(holomem.stack[0]),
    under: holomem.stack.slice(1).map(cardIdentity),
    hp: engine.effectiveHp(holomem),
    damage: holomem.damage,
    rested: holomem.rested,
    cheers: holomem.cheers.map((card) => card.color),
    attachments: holomem.attachments.map(describeCard),
  };
}

// 明示的に選んだ公開項目と、操作側に表示される選択肢だけを送る。
function describePlayer(player, own, engine) {
  return {
    oshi: describeCard(player.oshi),
    hand: own ? player.hand.map(describeCard) : player.hand.length,
    deckCount: player.deck.length,
    cheerDeckCount: player.cheerDeck.length,
    lifeCount: player.life.length,
    holoPowerCount: player.holoPower.length,
    archive: player.archive.map(cardIdentity),
    center: describeHolomem(player.center, own, engine),
    collab: describeHolomem(player.collab, own, engine),
    back: player.back.map((card) => describeHolomem(card, own, engine)),
    limitedUsed: player.limitedPlayedThisTurn,
    collabUsed: player.usedCollabThisTurn,
    batonUsed: player.usedBatonTouchThisTurn,
    oshiSkillUsed: player.usedOshiSkillThisTurn,
    spOshiSkillUsed: player.usedSpOshiSkillThisGame,
  };
}

function readAnswer(data, pending, options) {
  const content = data?.choices?.[0]?.message?.content;
  let choices;
  try {
    choices = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')).choices;
  } catch {
    throw new Error('応答のJSONを読み取れません');
  }
  if (!Array.isArray(choices) || new Set(choices).size !== choices.length
    || !choices.every((num) => Number.isInteger(num) && num >= 1 && num <= options.length)) {
    throw new Error('応答に無効な候補番号があります');
  }
  const ids = choices.map((num) => options[num - 1].id);
  if (pending.multiSelect) {
    if (isMultiSelectionValid(pending.multiSelect, options, ids)) return ids;
  } else if (ids.length === 1) {
    return ids[0];
  }
  throw new Error('応答が選択条件を満たしていません');
}

export class GenerativeAI {
  constructor({ endpoint, key, model }) {
    this.endpoint = endpoint;
    this.key = key;
    this.model = model;
    this.requests = 0;
    this.decisions = 0;
    this.failure = null;
  }

  async choose(engine, signal) {
    const state = engine.state;
    const pending = state.pending;
    const options = engine.actions();
    const multiple = pending.multiSelect;
    if (!multiple && options.length === 1) return { id: options[0].id, generated: false };
    const choices = multiple ? options.filter((opt) => !opt.confirm && opt.id !== 'skip') : options;
    if (multiple && choices.length === 0 && isMultiSelectionValid(multiple, choices, [])) {
      return { id: [], generated: false };
    }
    const own = pending.player;
    const turn = {
      phase: state.phase,
      turn: state.turn,
      step: state.step,
      yourTurn: state.turnPlayer === own,
      decision: pending.request?.title || pending.type,
      self: describePlayer(state.players[own], true, engine),
      opponent: describePlayer(state.players[1 - own], false, engine),
      choices: choices.map((opt, i) => ({
        number: i + 1,
        label: opt.label,
        card: opt.card ? describeCard(opt.card) : undefined,
      })),
      selection: multiple ? {
        min: multiple.min,
        max: multiple.max,
        allowEmpty: multiple.allowEmpty,
        distinctBy: typeof multiple.distinctBy === 'string' ? multiple.distinctBy : undefined,
      } : { min: 1, max: 1 },
    };
    const headers = { 'Content-Type': 'application/json' };
    if (this.key) headers.Authorization = `Bearer ${this.key}`;
    const timeout = AbortSignal.timeout(30000);
    const requestSignal = AbortSignal.any([signal, timeout]);
    let response;
    let data;
    try {
      this.requests++;
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: requestSignal,
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: JSON.stringify(turn) },
          ],
          stream: false,
        }),
      });
      if (response.ok) data = await response.json();
    } catch {
      if (signal.aborted) throw signal.reason;
      if (timeout.aborted) throw new Error('APIの応答がタイムアウトしました');
      throw new Error('APIとの通信に失敗しました。接続先やブラウザーからのアクセス許可を確認してください');
    }
    if (!response.ok) throw new Error(`APIから HTTP ${response.status} が返りました`);
    return { id: readAnswer(data, pending, choices), generated: true };
  }
}
