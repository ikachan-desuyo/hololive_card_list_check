/**
 * 演出・進行通知オーバーレイ
 * （ステップバー・ステップトースト・サイコロ表示・公開カード表示・アタック矢印SVG・ターン切替通知）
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

/** トースト/オーバーレイの .show を付け直して表示アニメを再生する（連続表示でも毎回再生されるよう一旦リフローを挟む）。 */
export function restartShowAnim(el) {
  el.classList.remove('show');
  void el.offsetWidth; // リフローを挟んでアニメーションを確実に再生させる
  el.classList.add('show');
}

function ensureAttackLayer() {
  let svg = document.getElementById('attack-fx');
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = 'attack-fx';
    svg.innerHTML = '<defs><marker id="fx-arrowhead" markerWidth="10" markerHeight="10" refX="7" refY="5" orient="auto">'
      + '<path d="M0,0 L10,5 L0,10 Z" fill="#ffd54a"/></marker></defs>';
    document.body.appendChild(svg);
  }
  return svg;
}

/**
 * 演出・通知コントローラを生成する。
 * @param {object} deps
 * @param {(playerIdx: number) => HTMLElement|null} deps.sideElFor
 * @param {() => number|null} deps.selfPlayerIdx
 */
export function createFxController({ sideElFor, selfPlayerIdx }) {
  let gameStartAnnounced = false; // 対戦開始時の先攻/後攻アナウンスを1回だけ出すフラグ
  let lastTurnKey = null;
  let lastLogLen = 0;
  const stepToastQueue = [];
  let stepToastActive = false;
  let diceShownAt = 0; // サイコロ/公開表示中はモーダルを遅延させるための時刻
  let lastRevealSeq = 0;
  let lastAttackSeq = 0;

  function pumpStepToast() {
    if (stepToastActive || stepToastQueue.length === 0) return;
    stepToastActive = true;
    const t = document.getElementById('step-toast');
    t.textContent = stepToastQueue.shift();
    restartShowAnim(t);
    setTimeout(() => {
      stepToastActive = false;
      pumpStepToast();
    }, 1000);
  }

  function showDice(value) {
    diceShownAt = Date.now();
    const overlay = document.getElementById('dice-overlay');
    const die = document.getElementById('dice-face');
    die.innerHTML = '';
    for (let cell = 0; cell < 9; cell++) {
      const pip = document.createElement('div');
      pip.className = DICE_PIPS[value]?.includes(cell) ? 'pip' : 'pip empty';
      die.appendChild(pip);
    }
    document.getElementById('dice-label').textContent = `サイコロ: ${value}`;
    restartShowAnim(overlay);
  }

  /**
   * ステップ切り替えトースト。
   * エンジンは1回の操作で複数ステップを連続消化する（リセット→手札→エール等）ため、
   * render時のstate差分では中間ステップを取りこぼす。ログの新規行からステップ行を
   * 拾ってキューに積み、順番に短いトーストで流す。
   */
  function enqueueStepToasts(s) {
    const newLines = s.logs.slice(lastLogLen);
    lastLogLen = s.logs.length;
    for (const line of newLines) {
      const m = /^【(.+?)】(.*)/.exec(line);
      const dice = /^🎲 サイコロ: (\d)/.exec(line);
      if (dice) {
        showDice(Number(dice[1])); // サイコロは専用の大型表示
      } else if (m) {
        stepToastQueue.push(m[2].includes('スキップ') ? `${m[1]}（スキップ）` : m[1]);
      } else if (
        /^.*?: 1枚ドロー/.test(line) ||
        /特攻発動/.test(line) ||
        /エール(デッキから|公開)/.test(line) // エールデッキから送られたエールの種類を見せる
      ) {
        stepToastQueue.push(line.replace(/^.*?: /, ''));
      }
    }
    pumpStepToast();
  }

  /** 効果で公開されたカード（エール等）を中央に大きく表示 */
  function handleCardReveal(s) {
    const reveal = s.lastReveal;
    if (!reveal || reveal.seq === lastRevealSeq) return;
    lastRevealSeq = reveal.seq;
    diceShownAt = Date.now(); // サイコロと同様、表示中は選択モーダルを遅延させる
    const overlay = document.getElementById('reveal-overlay');
    const img = document.getElementById('reveal-image');
    img.src = reveal.card.imageUrl || '';
    img.alt = reveal.card.name;
    document.getElementById('reveal-label').textContent = `公開: ${reveal.card.name}`;
    restartShowAnim(overlay);
  }

  function fxCellElement(side, zone, index) {
    // まず該当ホロメンのセル。倒れて消えていればゾーン枠にフォールバック
    const cell = document.querySelector(`[data-src="${side}:${zone}:${index}"]`);
    if (cell) return cell;
    const sideEl = sideElFor(side);
    return sideEl ? sideEl.querySelector('.' + (zone === 'back' ? 'backs' : zone)) : null;
  }

  /** アタック演出: 攻撃元→対象を矢印・ハイライト・ダメージ表示で可視化（engine.state.lastAttack を監視） */
  function handleAttack(s) {
    const atk = s.lastAttack;
    if (!atk || atk.seq === lastAttackSeq) return;
    lastAttackSeq = atk.seq;
    const fromEl = fxCellElement(atk.attackerSide, atk.attackerZone, 0);
    const toEl = fxCellElement(atk.targetSide, atk.targetZone, atk.targetIndex || 0);
    if (!fromEl || !toEl) return;
    const fr = fromEl.getBoundingClientRect();
    const tr = toEl.getBoundingClientRect();
    const x1 = fr.left + fr.width / 2; const y1 = fr.top + fr.height / 2;
    const x2 = tr.left + tr.width / 2; const y2 = tr.top + tr.height / 2;

    const svg = ensureAttackLayer();
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('class', 'fx-line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.setAttribute('marker-end', 'url(#fx-arrowhead)');
    svg.appendChild(line);

    const label = document.createElement('div');
    label.className = 'fx-label';
    label.textContent = `⚔ ${atk.artName || 'アーツ'}`;
    label.style.left = `${(x1 + x2) / 2}px`;
    label.style.top = `${(y1 + y2) / 2}px`;
    document.body.appendChild(label);

    let dmgEl = null;
    if (atk.dmg > 0) {
      dmgEl = document.createElement('div');
      dmgEl.className = 'fx-dmg';
      dmgEl.textContent = `−${atk.dmg}`;
      dmgEl.style.left = `${x2}px`;
      dmgEl.style.top = `${y2}px`;
      document.body.appendChild(dmgEl);
    }

    fromEl.classList.add('fx-attacking');
    toEl.classList.add('fx-hit');
    setTimeout(() => {
      line.remove(); label.remove(); if (dmgEl) dmgEl.remove();
      fromEl.classList.remove('fx-attacking'); toEl.classList.remove('fx-hit');
    }, 1000);
  }

  function renderStepBar(s) {
    const bar = document.getElementById('step-bar');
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

  /** ターンが切り替わったら中央に大きく通知 + ターン側の盤面を発光 */
  function notifyTurnChange(s) {
    sideElFor(s.turnPlayer)?.classList.add('turn-active');
    sideElFor(1 - s.turnPlayer)?.classList.remove('turn-active');

    if (s.phase !== 'playing') return;
    const key = `${s.turn}:${s.turnPlayer}`;
    if (key === lastTurnKey) return;
    const isFirstRender = lastTurnKey === null;
    lastTurnKey = key;
    if (isFirstRender && s.turn > 1) return; // リロード直後などは出さない
    const toast = document.getElementById('turn-toast');
    // 対戦開始（最初のターン）は「先攻/後攻」を視点付きで大きく告知する（誰が先攻か分かりやすく）。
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

  /** 新規対局開始時: ターン切替・先攻/後攻アナウンスを出し直す */
  function resetForNewGame() {
    gameStartAnnounced = false;
    lastTurnKey = null;
  }

  /** 1手戻す後: 古い演出を再生し直さないよう表示済みマーカーを現局面に合わせる */
  function syncAfterUndo(s) {
    lastRevealSeq = s.lastReveal ? s.lastReveal.seq : 0;
    lastAttackSeq = s.lastAttack ? s.lastAttack.seq : 0;
    lastLogLen = s.logs.length;
    lastTurnKey = `${s.turn}:${s.turnPlayer}`;
    stepToastQueue.length = 0;
  }

  return {
    get diceShownAt() { return diceShownAt; },
    showDice,
    enqueueStepToasts,
    handleCardReveal,
    handleAttack,
    renderStepBar,
    notifyTurnChange,
    resetForNewGame,
    syncAfterUndo,
  };
}
