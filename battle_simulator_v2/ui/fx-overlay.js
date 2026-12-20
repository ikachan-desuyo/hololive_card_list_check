/**
 * 演出・進行通知オーバーレイ
 * （ステップバー・即時置換ステップ帯・サイコロ/公開表示スキップ・
 *   効果発動サイドカットイン・発生源発光・アタック/特攻/軽減/ダウン/ライフ演出・ターン切替通知）
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** サイコロの結果を中央に大きく表示（実物風のピップ描画） */
const DICE_PIPS = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** 常時表示のステップ進行バー */
const STEP_ORDER = ['reset', 'draw', 'cheer', 'main', 'performance', 'end'];
const STEP_SHORT = { reset: 'リセット', draw: '手札', cheer: 'エール', main: 'メイン', performance: 'パフォーマンス', end: 'エンド' };

/** エフェクトカットイン種別ラベル */
const CUTIN_META = {
  support: { label: 'サポート', cls: 'cat-support', duration: 2400 },
  oshiSkill: { label: '推しスキル', cls: 'cat-oshi', duration: 2600 },
  spOshiSkill: { label: 'SP推しスキル', cls: 'cat-sp', duration: 3100 },
  bloomEffect: { label: 'ブルーム', cls: 'cat-bloom', duration: 2300 },
  collabEffect: { label: 'コラボ', cls: 'cat-collab', duration: 2300 },
  ability: { label: '能力', cls: 'cat-ability', duration: 2200 },
};

const TRIGGER_KIND_LABELS = {
  activated: '起動能力',
  gift: 'ギフト',
  attach: '装着時',
  oshiStage: '推しステージ',
  trigger: '自動誘発',
};

const CHEER_DOT_CLASS = {
  白: 'color-white',
  緑: 'color-green',
  赤: 'color-red',
  青: 'color-blue',
  紫: 'color-purple',
  黄: 'color-yellow',
  無色: 'color-colorless',
};

/** トースト/オーバーレイの .show を付け直して表示アニメを再生する（連続表示でも毎回再生されるよう一旦リフローを挟む）。 */
export function restartShowAnim(el) {
  if (!el) return;
  el.classList.remove('show');
  void el.offsetWidth; // リフローを挟んでアニメーションを確実に再生させる
  el.classList.add('show');
}

function ensureAttackLayer() {
  let svg = document.getElementById('attack-fx');
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = 'attack-fx';
    svg.innerHTML =
      '<defs>' +
      '<linearGradient id="fx-beam-grad" x1="0%" y1="0%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#ffd54a" stop-opacity="0.35"/>' +
      '<stop offset="55%" stop-color="#ffef9a" stop-opacity="1"/>' +
      '<stop offset="100%" stop-color="#ff7a59" stop-opacity="1"/>' +
      '</linearGradient>' +
      '<marker id="fx-arrowhead" markerUnits="userSpaceOnUse" markerWidth="20" markerHeight="20" refX="15" refY="10" orient="auto">' +
      '<path d="M0,2 L17,10 L0,18 L4,10 Z" fill="#ffd54a"/></marker>' +
      '</defs>';
    document.body.appendChild(svg);
  }
  return svg;
}

function ensureCutinLane() {
  let lane = document.getElementById('effect-cutin-lane');
  if (!lane) {
    lane = document.createElement('div');
    lane.id = 'effect-cutin-lane';
    lane.setAttribute('aria-live', 'polite');
    const game = document.getElementById('game-screen') || document.body;
    game.appendChild(lane);
  }
  return lane;
}

/**
 * 演出・通知コントローラを生成する。
 * @param {object} deps
 * @param {(playerIdx: number) => HTMLElement|null} deps.sideElFor
 * @param {() => number|null} deps.selfPlayerIdx
 * @param {(cardNumber: string) => object|null} [deps.getCardByNumber]
 * @param {(playerIdx: number) => string} [deps.getPlayerName]
 * @param {() => void} [deps.onSkipInterstitial]
 */
export function createFxController({
  sideElFor,
  selfPlayerIdx,
  getCardByNumber = () => null,
  getPlayerName = (i) => `プレイヤー${i + 1}`,
  onSkipInterstitial = () => {},
}) {
  let gameStartAnnounced = false; // 対戦開始時の先攻/後攻アナウンスを1回だけ出すフラグ
  let lastTurnKey = null;
  let lastLogLen = 0;
  let stepToastTimer = null;
  let diceShownAt = 0; // サイコロ/公開表示中はモーダルを遅延させるための時刻
  let lastRevealSeq = 0;
  let lastAttackSeq = 0;
  let lastFxSeq = 0;
  let fxInitialized = false;
  let recentDownStamp = { key: '', at: 0 };
  let listenersWired = false;
  let pendingDelayHint = 'routine'; // AIテンポ制御用の直前イベント重み

  const WEIGHT_RANK = { routine: 0, effect: 1, attack: 2, impact: 3 };
  function raiseDelayHint(level) {
    if ((WEIGHT_RANK[level] ?? 0) > (WEIGHT_RANK[pendingDelayHint] ?? 0)) {
      pendingDelayHint = level;
    }
  }

  /** スキップ用のクリック配線・アニメーション終了時の非表示クリアを1回だけ行う */
  function wireSkipListeners() {
    if (listenersWired) return;
    listenersWired = true;
    for (const id of ['dice-overlay', 'reveal-overlay']) {
      const el = document.getElementById(id);
      el?.addEventListener('click', (e) => {
        e.stopPropagation();
        skipInterstitial();
      });
      el?.addEventListener('animationend', () => {
        el.classList.remove('show');
      });
    }
    for (const id of ['turn-toast', 'step-toast']) {
      const el = document.getElementById(id);
      el?.addEventListener('animationend', () => {
        el.classList.remove('show');
        if (id === 'turn-toast') el.classList.remove('is-pregame-notice');
      });
    }
  }

  function clearStepToast() {
    if (stepToastTimer) {
      clearTimeout(stepToastTimer);
      stepToastTimer = null;
    }
    const t = document.getElementById('step-toast');
    if (t) t.classList.remove('show');
  }

  /** ステップ帯トーストを即時置換で表示（旧通知は即座に消える・FIFO滞留なし） */
  function showStepToast(text, isStepHeader = false) {
    const t = document.getElementById('step-toast');
    if (!t || !text) return;
    if (stepToastTimer) {
      clearTimeout(stepToastTimer);
      stepToastTimer = null;
    }
    t.textContent = text;
    t.classList.toggle('is-step', isStepHeader);
    restartShowAnim(t);
    const ms = isStepHeader ? 1250 : 1050;
    stepToastTimer = setTimeout(() => {
      stepToastTimer = null;
      t.classList.remove('show');
    }, ms);
  }

  function isInterstitialActive() {
    const dice = document.getElementById('dice-overlay');
    const rev = document.getElementById('reveal-overlay');
    const domActive = !!dice?.classList.contains('show') || !!rev?.classList.contains('show');
    return domActive || (diceShownAt > 0 && Date.now() - diceShownAt < 1500);
  }

  /** サイコロ/カード公開の待機演出をクリック・Spaceで即スキップ */
  function skipInterstitial() {
    const wasActive = isInterstitialActive();
    diceShownAt = 0;
    for (const id of ['dice-overlay', 'reveal-overlay']) {
      const el = document.getElementById(id);
      if (el) {
        el.classList.remove('show');
        el.style.animation = '';
        el.style.opacity = '';
        el.style.display = '';
      }
    }
    if (wasActive) onSkipInterstitial();
    return wasActive;
  }

  function showDice(value) {
    wireSkipListeners();
    diceShownAt = Date.now();
    raiseDelayHint('effect');
    const overlay = document.getElementById('dice-overlay');
    const die = document.getElementById('dice-face');
    if (!overlay || !die) return;
    die.innerHTML = '';
    for (let cell = 0; cell < 9; cell++) {
      const pip = document.createElement('div');
      pip.className = DICE_PIPS[value]?.includes(cell) ? 'pip' : 'pip empty';
      die.appendChild(pip);
    }
    const label = document.getElementById('dice-label');
    if (label) label.textContent = `サイコロ: ${value}`;
    overlay.style.animation = '';
    overlay.style.opacity = '';
    overlay.style.display = '';
    restartShowAnim(overlay);
  }

  /**
   * ステップ切り替え通知（即時置換）。
   * 1回の操作で複数ステップを消化しても最新のステップ/要点だけを上部のコンパクト帯に表示し、
   * 古いステップ通知がメイン/攻撃中に居座らないようにする。
   */
  function enqueueStepToasts(s) {
    wireSkipListeners();
    const logs = s.logs || [];
    if (logs.length < lastLogLen) lastLogLen = 0;
    const newLines = logs.slice(lastLogLen);
    lastLogLen = logs.length;
    let latestStep = null;
    let latestMinor = null;
    for (const line of newLines) {
      const m = /^【(.+?)】(.*)/.exec(line);
      const dice = /^🎲 サイコロ: (\d)/.exec(line);
      if (dice) {
        showDice(Number(dice[1])); // サイコロは専用の大型表示
      } else if (m) {
        latestStep = m[2].includes('スキップ') ? `${m[1]}（スキップ）` : m[1];
        latestMinor = null; // 新ステップ到着でそれ以前の細かな通知を破棄
      } else if (
        /^.*?: 1枚ドロー/.test(line) ||
        /特攻発動/.test(line) ||
        /エール(デッキから|公開)/.test(line)
      ) {
        latestMinor = line.replace(/^.*?: /, '');
      }
    }
    if (latestStep) showStepToast(latestStep, true);
    else if (latestMinor) showStepToast(latestMinor, false);
  }

  /** 効果で公開されたカード（エール等）を中央に大きく表示 */
  function handleCardReveal(s) {
    wireSkipListeners();
    const reveal = s.lastReveal;
    if (!reveal || reveal.seq === lastRevealSeq) return;
    lastRevealSeq = reveal.seq;
    diceShownAt = Date.now(); // サイコロと同様、表示中は選択モーダルを遅延させる
    const overlay = document.getElementById('reveal-overlay');
    const img = document.getElementById('reveal-image');
    const label = document.getElementById('reveal-label');
    if (!overlay || !img) return;
    img.src = reveal.card?.imageUrl || '';
    img.alt = reveal.card?.name || '';
    if (label) label.textContent = `公開: ${reveal.card?.name || ''}`;
    overlay.style.animation = '';
    overlay.style.opacity = '';
    overlay.style.display = '';
    restartShowAnim(overlay);
  }

  function fxCellElement(side, zone, index) {
    // まず該当ホロメンのセル。倒れて消えていればゾーン枠にフォールバック
    const cell = document.querySelector(`[data-src="${side}:${zone}:${index}"]`);
    if (cell) return cell;
    const sideEl = sideElFor(side);
    if (!sideEl) return null;
    if (zone === 'oshi') return sideEl.querySelector('.zone.oshi .card') || sideEl.querySelector('.zone.oshi');
    return sideEl.querySelector('.' + (zone === 'back' ? 'backs' : zone));
  }

  /** 発生源カード要素を探して一瞬パルス発光させる */
  function pulseSource(ev) {
    const sideEl = sideElFor(ev.ownerIdx);
    if (!sideEl) return;
    let target = null;
    if (ev.type === 'oshiSkill' || ev.type === 'spOshiSkill') {
      target = sideEl.querySelector('.zone.oshi .card');
    } else if (ev.type === 'collabEffect') {
      target = sideEl.querySelector('.zone.collab .holomem-group') || sideEl.querySelector('.zone.collab');
    } else if (ev.targetCardNumber) {
      target = sideEl.querySelector(`.holomem-group[data-card-number="${CSS.escape(ev.targetCardNumber)}"]`);
    }
    if (!target && ev.cardNumber) {
      target = sideEl.querySelector(`.holomem-group[data-card-number="${CSS.escape(ev.cardNumber)}"]`)
        || sideEl.querySelector(`.zone.oshi .card[data-card-number="${CSS.escape(ev.cardNumber)}"]`);
    }
    if (!target) return;
    target.classList.remove('fx-source-pulse');
    void target.offsetWidth;
    target.classList.add('fx-source-pulse');
    setTimeout(() => target.classList.remove('fx-source-pulse'), 950);
  }

  /** サイドレーンに効果発動カットインバナーを表示 */
  function showCutin(ev) {
    const meta = CUTIN_META[ev.type];
    if (!meta) return;
    const lane = ensureCutinLane();
    const card = ev.cardNumber ? getCardByNumber(ev.cardNumber) : null;
    const badgeLabel = ev.type === 'support' && ev.attached
      ? '装着サポート'
      : (ev.type === 'ability' && TRIGGER_KIND_LABELS[ev.triggerKind])
        ? TRIGGER_KIND_LABELS[ev.triggerKind]
        : meta.label;

    const item = document.createElement('div');
    item.className = `effect-cutin ${meta.cls} p${(ev.ownerIdx ?? 0) + 1}`;

    const thumb = document.createElement('div');
    thumb.className = 'cutin-thumb';
    if (card?.imageUrl) {
      const img = document.createElement('img');
      img.src = card.imageUrl;
      img.alt = ev.cardName || card.name || '';
      thumb.appendChild(img);
    } else {
      thumb.textContent = ev.type === 'spOshiSkill' ? '✨'
        : ev.type === 'oshiSkill' ? '⭐'
        : ev.type === 'support' ? '🃏'
        : ev.type === 'bloomEffect' ? '🌸'
        : ev.type === 'collabEffect' ? '🤝'
        : '⚡';
    }
    item.appendChild(thumb);

    const body = document.createElement('div');
    body.className = 'cutin-body';

    const top = document.createElement('div');
    top.className = 'cutin-top';
    const pChip = document.createElement('span');
    pChip.className = 'cutin-player';
    pChip.textContent = `P${(ev.ownerIdx ?? 0) + 1}`;
    const cat = document.createElement('span');
    cat.className = 'cutin-cat';
    cat.textContent = ev.limited ? `${badgeLabel}・LIM` : badgeLabel;
    top.appendChild(pChip);
    top.appendChild(cat);
    body.appendChild(top);

    const nameEl = document.createElement('div');
    nameEl.className = 'cutin-card-name';
    nameEl.textContent = ev.cardName || card?.name || getPlayerName(ev.ownerIdx ?? 0);
    body.appendChild(nameEl);

    if (ev.skillName && ev.skillName !== ev.cardName) {
      const skillEl = document.createElement('div');
      skillEl.className = 'cutin-skill-name';
      skillEl.textContent = ev.skillName;
      body.appendChild(skillEl);
    } else if (ev.attached && ev.targetName) {
      const skillEl = document.createElement('div');
      skillEl.className = 'cutin-skill-name';
      skillEl.textContent = `→ ${ev.targetName}`;
      body.appendChild(skillEl);
    }

    item.appendChild(body);
    // タップ／クリックで即座にカットインを閉じられるようにする（スマホで盤面を隠さない）
    item.title = 'タップで閉じる';
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      item.classList.add('is-leaving');
      setTimeout(() => item.remove(), 180);
    });
    lane.appendChild(item);

    // 最大3件までに抑え、古いカットインを即座に押し出す
    while (lane.children.length > 3) {
      lane.firstElementChild?.remove();
    }
    const duration = meta.duration;
    setTimeout(() => {
      item.classList.add('is-leaving');
      setTimeout(() => item.remove(), 260);
    }, duration);
  }

  /** DOWN! 撃破フラッシュ演出 */
  function spawnDownFlash(sideIdx, zone, index, cardName = '') {
    const key = `${sideIdx}:${zone}:${index ?? 0}`;
    const now = Date.now();
    if (recentDownStamp.key === key && now - recentDownStamp.at < 350) return;
    recentDownStamp = { key, at: now };
    raiseDelayHint('impact');

    const el = fxCellElement(sideIdx, zone || 'center', index || 0);
    const rect = el?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const ring = document.createElement('div');
    ring.className = 'fx-down-ring';
    ring.style.left = `${cx}px`;
    ring.style.top = `${cy}px`;
    document.body.appendChild(ring);

    const banner = document.createElement('div');
    banner.className = 'fx-down-banner';
    banner.textContent = cardName ? `💥 DOWN! ${cardName}` : '💥 DOWN!';
    banner.style.left = `${cx}px`;
    banner.style.top = `${cy}px`;
    document.body.appendChild(banner);

    setTimeout(() => {
      ring.remove();
      banner.remove();
    }, 1200);
  }

  /** ライフ減少演出 */
  function spawnLifeLostFx(ev) {
    raiseDelayHint('impact');
    const sideEl = sideElFor(ev.ownerIdx);
    const lifeEl = sideEl?.querySelector('.zone.life');
    if (!lifeEl) return;
    lifeEl.classList.remove('fx-life-hit');
    void lifeEl.offsetWidth;
    lifeEl.classList.add('fx-life-hit');
    setTimeout(() => lifeEl.classList.remove('fx-life-hit'), 950);

    const r = lifeEl.getBoundingClientRect();
    if (r.width <= 0) return;
    const pop = document.createElement('div');
    pop.className = 'fx-life-pop';
    if (ev.cheerColor) {
      const dot = document.createElement('span');
      dot.className = `cheer-dot ${CHEER_DOT_CLASS[ev.cheerColor] || 'color-colorless'}`;
      pop.appendChild(dot);
    }
    pop.appendChild(document.createTextNode(`♥ ライフ −1（残${ev.remainingLife}）`));
    pop.style.left = `${Math.max(88, r.left + r.width / 2)}px`;
    pop.style.top = `${Math.max(76, r.top + r.height * 0.45)}px`;
    document.body.appendChild(pop);
    setTimeout(() => pop.remove(), 1300);
  }

  /** 特殊ダメージポップ演出 */
  function spawnSpecialDamageFx(ev) {
    raiseDelayHint('attack');
    const el = fxCellElement(ev.targetOwnerIdx, ev.targetZone || 'center', ev.targetIndex || 0);
    if (!el) return;
    el.classList.add('fx-hit');
    setTimeout(() => el.classList.remove('fx-hit'), 550);
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return;
    const wrap = document.createElement('div');
    wrap.className = 'fx-dmg-wrap fx-special';
    wrap.style.left = `${r.left + r.width / 2}px`;
    wrap.style.top = `${r.top + r.height * 0.56}px`;
    const num = document.createElement('div');
    num.className = 'fx-dmg special';
    num.textContent = `−${ev.amount}`;
    const sub = document.createElement('div');
    sub.className = 'fx-sub-badge special';
    sub.textContent = '特殊ダメージ';
    wrap.appendChild(num);
    wrap.appendChild(sub);
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 1150);
  }

  /** engine.state.fxEvents の新着イベントを消費してカットイン・発光・ダウン・ライフ・特殊ダメを描画 */
  function handleFxEvents(s) {
    const events = s.fxEvents;
    if (!Array.isArray(events) || events.length === 0) {
      fxInitialized = true;
      return;
    }
    if (!fxInitialized) {
      fxInitialized = true;
      // 途中リロード直後に古いイベントを洪水表示しない（ターン1以外かつ既に大量なら同期のみ）
      if (s.turn > 1 && events.length > 4) {
        lastFxSeq = events[events.length - 1].seq;
        return;
      }
    }
    const fresh = events.filter((ev) => ev && ev.seq > lastFxSeq);
    if (fresh.length === 0) return;
    // 最新 seq まで進め、同時過多の場合は直近4件のカットインに絞る
    lastFxSeq = fresh[fresh.length - 1].seq;
    const cutinEvents = fresh.filter((ev) => CUTIN_META[ev.type]);
    const showCutinSet = new Set(cutinEvents.slice(-3));
    for (const ev of fresh) {
      if (CUTIN_META[ev.type]) {
        raiseDelayHint(ev.type === 'spOshiSkill' ? 'impact' : 'effect');
        if (showCutinSet.has(ev)) {
          showCutin(ev);
          pulseSource(ev);
        }
      } else if (ev.type === 'down') {
        spawnDownFlash(ev.ownerIdx, ev.zone, ev.index, ev.cardName);
      } else if (ev.type === 'lifeLost') {
        spawnLifeLostFx(ev);
      } else if (ev.type === 'specialDamage') {
        spawnSpecialDamageFx(ev);
      }
    }
  }

  /** アタック演出: 突進・軌跡・アーツ名・ダメージ内訳・特攻/軽減バッジ・撃破フラッシュ */
  function handleAttack(s) {
    const atk = s.lastAttack;
    if (!atk || atk.seq === lastAttackSeq) return;
    lastAttackSeq = atk.seq;
    raiseDelayHint(atk.downed ? 'impact' : 'attack');
    const fromEl = fxCellElement(atk.attackerSide, atk.attackerZone, 0);
    const toEl = fxCellElement(atk.targetSide, atk.targetZone, atk.targetIndex || 0);
    if (!fromEl || !toEl) return;
    const fr = fromEl.getBoundingClientRect();
    const tr = toEl.getBoundingClientRect();
    const x1 = fr.left + fr.width / 2;
    const y1 = fr.top + fr.height / 2;
    // ターゲット中心（HPバッジを避けるため少し左上/中央寄り）と矢印終端（カード手前で止めて数値と被らせない）
    const tx = tr.left + tr.width * 0.5;
    const ty = tr.top + tr.height * 0.48;
    const fullDx = tx - x1;
    const fullDy = ty - y1;
    const fullDist = Math.hypot(fullDx, fullDy) || 1;
    const shorten = Math.min(Math.max(0, tr.height * 0.36), fullDist * 0.4);
    const x2 = tx - (fullDx / fullDist) * shorten;
    const y2 = ty - (fullDy / fullDist) * shorten;

    const svg = ensureAttackLayer();
    // 緩やかな弧を描く軌跡（HPバッジに重なりにくく、斜め攻撃も見栄え良く）
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const arc = Math.min(34, dist * 0.16) * (x1 <= x2 ? -1 : 1);
    const cx = (x1 + x2) / 2 + nx * arc;
    const cy = (y1 + y2) / 2 + ny * arc;

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'fx-line');
    path.setAttribute('d', `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'url(#fx-beam-grad)');
    path.setAttribute('marker-end', 'url(#fx-arrowhead)');
    svg.appendChild(path);

    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('class', 'fx-impact-ring');
    ring.setAttribute('cx', String(tx));
    ring.setAttribute('cy', String(ty));
    ring.setAttribute('r', '10');
    svg.appendChild(ring);

    const label = document.createElement('div');
    label.className = 'fx-label';
    label.textContent = `⚔ ${atk.artName || 'アーツ'}`;
    label.style.left = `${cx}px`;
    label.style.top = `${Math.max(76, cy - 8)}px`;
    document.body.appendChild(label);

    // ダメージ数値 + 特攻 / 軽減 / 強化サブバッジ（矢印終端と非干渉でターゲット中央に）
    const dmgWrap = document.createElement('div');
    dmgWrap.className = 'fx-dmg-wrap';
    dmgWrap.style.left = `${tx}px`;
    dmgWrap.style.top = `${ty}px`;

    const dmgEl = document.createElement('div');
    dmgEl.className = 'fx-dmg' + (atk.hasWeakness ? ' is-weak' : '') + (atk.dmg === 0 ? ' is-zero' : '');
    dmgEl.textContent = atk.dmg > 0 ? `−${atk.dmg}` : '0';
    dmgWrap.appendChild(dmgEl);

    const subs = document.createElement('div');
    subs.className = 'fx-sub-badges';
    if (atk.hasWeakness && (atk.weaknessBonus || 0) > 0) {
      const w = document.createElement('span');
      w.className = 'fx-sub-badge weakness';
      w.textContent = `特攻 +${atk.weaknessBonus}!`;
      subs.appendChild(w);
    }
    if ((atk.artBonus || 0) > 0) {
      const b = document.createElement('span');
      b.className = 'fx-sub-badge bonus';
      b.textContent = `強化 +${atk.artBonus}`;
      subs.appendChild(b);
    }
    if ((atk.reduced || 0) > 0) {
      const r = document.createElement('span');
      r.className = 'fx-sub-badge reduced';
      r.textContent = `軽減 -${atk.reduced}`;
      subs.appendChild(r);
    }
    if (subs.children.length > 0) dmgWrap.appendChild(subs);
    document.body.appendChild(dmgWrap);

    fromEl.classList.add('fx-attacking');
    toEl.classList.add('fx-hit');
    if (atk.downed) {
      const downKey = `${atk.targetSide}:${atk.targetZone}:${atk.targetIndex || 0}`;
      setTimeout(() => {
        // 直後の fxEvents 'down' が同じ対象で重複表示されないようタイムスタンプ判定する
        if (recentDownStamp.key === downKey && Date.now() - recentDownStamp.at < 900) return;
        spawnDownFlash(atk.targetSide, atk.targetZone, atk.targetIndex || 0);
      }, 150);
    }
    setTimeout(() => {
      path.remove();
      ring.remove();
      label.remove();
      dmgWrap.remove();
      fromEl.classList.remove('fx-attacking');
      toEl.classList.remove('fx-hit');
    }, atk.downed ? 1300 : 1100);
  }

  function renderStepBar(s) {
    const bar = document.getElementById('step-bar');
    if (!bar) return;
    bar.innerHTML = '';
    if (s.phase === 'setup') {
      const chip = document.createElement('span');
      chip.className = 'step-chip active';
      chip.textContent = 'セットアップ';
      bar.appendChild(chip);
      return;
    }
    for (const step of STEP_ORDER) {
      const chip = document.createElement('span');
      chip.className = 'step-chip' + (s.step === step ? ' active' : '');
      chip.textContent = STEP_SHORT[step];
      bar.appendChild(chip);
    }
  }

  /** 中央トースト（#turn-toast）へ任意メッセージを表示する（開始前のCPU選択結果通知など） */
  function showTurnToast(text, opts = {}) {
    wireSkipListeners();
    const toast = document.getElementById('turn-toast');
    if (!toast || !text) return;
    toast.textContent = text;
    toast.classList.toggle('start-banner', !!opts.startBanner);
    toast.classList.toggle('is-pregame-notice', !!opts.pregame);
    restartShowAnim(toast);
  }

  /** ターンが切り替わったら中央に大きく通知 + ターン側の盤面を発光 */
  function notifyTurnChange(s) {
    sideElFor(s.turnPlayer)?.classList.add('turn-active');
    sideElFor(1 - s.turnPlayer)?.classList.remove('turn-active');

    if (s.phase !== 'playing') return;
    const key = `${s.turn}:${s.turnPlayer}`;
    if (key === lastTurnKey) return;
    clearStepToast(); // 新ターン到着で古いステップ通知を即時消去
    const isFirstRender = lastTurnKey === null;
    lastTurnKey = key;
    if (isFirstRender && s.turn > 1) return; // リロード直後などは出さない
    const toast = document.getElementById('turn-toast');
    if (!toast) return;
    toast.classList.remove('is-pregame-notice');
    // 対戦開始（最初のターン）は「先攻/後攻」を視点付きで大きく告知する
    if (!gameStartAnnounced && s.turn === 1 && s.firstPlayer != null) {
      gameStartAnnounced = true;
      const self = selfPlayerIdx();
      const fpName = s.players[s.firstPlayer].name;
      toast.textContent = self != null
        ? `🎲 あなたは【${s.firstPlayer === self ? '先攻' : '後攻'}】 ─ ${fpName} のターンから開始`
        : `🎲 先攻は ${fpName} ─ ${fpName} のターンから開始`;
      toast.classList.add('start-banner');
    } else {
      toast.textContent = `ターン${s.turn} ─ ${s.players[s.turnPlayer].name} のターン`;
      toast.classList.remove('start-banner');
    }
    restartShowAnim(toast);
  }

  /** AIテンポ制御用: 直前renderで発生した演出の重みを取得しリセット */
  function consumeEventWeight() {
    const w = pendingDelayHint;
    pendingDelayHint = 'routine';
    return w;
  }

  /** 新規対局開始時: 演出・通知状態を初期化 */
  function resetForNewGame() {
    gameStartAnnounced = false;
    lastTurnKey = null;
    lastLogLen = 0;
    lastRevealSeq = 0;
    lastAttackSeq = 0;
    lastFxSeq = 0;
    fxInitialized = false;
    pendingDelayHint = 'routine';
    recentDownStamp = { key: '', at: 0 };
    clearStepToast();
    const turnToast = document.getElementById('turn-toast');
    if (turnToast) turnToast.classList.remove('show', 'is-pregame-notice', 'start-banner');
    const lane = document.getElementById('effect-cutin-lane');
    if (lane) lane.innerHTML = '';
  }

  /** 1手戻す後: 古い演出を再生し直さないよう表示済みマーカーを現局面に合わせる */
  function syncAfterUndo(s) {
    lastRevealSeq = s.lastReveal ? s.lastReveal.seq : 0;
    lastAttackSeq = s.lastAttack ? s.lastAttack.seq : 0;
    lastFxSeq = Array.isArray(s.fxEvents) && s.fxEvents.length ? s.fxEvents[s.fxEvents.length - 1].seq : 0;
    fxInitialized = true;
    lastLogLen = s.logs ? s.logs.length : 0;
    lastTurnKey = `${s.turn}:${s.turnPlayer}`;
    pendingDelayHint = 'routine';
    clearStepToast();
    const turnToast = document.getElementById('turn-toast');
    if (turnToast) turnToast.classList.remove('show', 'is-pregame-notice', 'start-banner');
    const lane = document.getElementById('effect-cutin-lane');
    if (lane) lane.innerHTML = '';
  }

  return {
    get diceShownAt() { return diceShownAt; },
    isInterstitialActive,
    skipInterstitial,
    showDice,
    showStepToast,
    showTurnToast,
    showCutin,
    enqueueStepToasts,
    handleCardReveal,
    handleFxEvents,
    handleAttack,
    renderStepBar,
    notifyTurnChange,
    consumeEventWeight,
    resetForNewGame,
    syncAfterUndo,
  };
}
