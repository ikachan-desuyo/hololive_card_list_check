/**
 * ドラッグ&ドロップのマッピングと Pointer Events ベースの自前D&D
 *
 * HTML5 ネイティブ D&D は 3D transform 下でヒットテストが不安定（カーソル点滅・
 * ドロップ不能）だったため使わない。pointerdown→move→up を自前で追跡し、
 * 判定は document.elementsFromPoint で行う（transform の影響を受けない）。
 */

/**
 * 決定ポイントの選択肢 → D&D の { src, dsts } 変換。
 * null を返した選択肢はボタン操作（パス・引き直し・推しスキルなど）。
 */
export function optionDnD(pending, opt) {
  const a = pending.player;       // acting player
  const o = 1 - a;
  switch (pending.type) {
    case 'placementCenter':
      return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:zone:center`] };
    case 'placementPenalty':
      return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:zone:deck`] };
    case 'placementBack':
      if (opt.id === 'done') return null;
      return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:zone:back`] };
    case 'chooseCenter':
      return { src: `${a}:back:${opt.backIndex}`, dsts: [`${a}:zone:center`] };
    case 'attachCheer':
    case 'attachLifeCheer':
      return { src: `${a}:revealed:0`, dsts: [`${a}:mem:${opt.pos.zone}:${opt.pos.index}`] };
    case 'main':
      switch (opt.kind) {
        case 'place':
          return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:zone:back`] };
        case 'bloom':
          return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:mem:${opt.pos.zone}:${opt.pos.index}`] };
        case 'supportAttach':
          return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:mem:${opt.pos.zone}:${opt.pos.index}`] };
        case 'support':
          return { src: `${a}:hand:${opt.handIndex}`, dsts: [`${a}:zone:table`] };
        case 'collab':
          return { src: `${a}:back:${opt.backIndex}`, dsts: [`${a}:zone:collab`] };
        case 'baton':
          return { src: `${a}:back:${opt.backIndex}`, dsts: [`${a}:zone:center`, `${a}:mem:center:0`] };
        default:
          return null; // oshiSkill / pass はボタン
      }
    case 'performance':
      if (opt.kind !== 'art') return null;
      return {
        src: `${a}:${opt.zone}:0`,
        dsts: [`${o}:mem:${opt.target.zone}:0`, `${o}:zone:${opt.target.zone}`],
      };
    default:
      return null; // redraw などはボタン
  }
}

/** 現在の決定ポイントの D&D マップを構築 */
function buildDndMap(pending) {
  if (!pending) return [];
  return pending.options
    .map((opt) => ({ opt, dnd: optionDnD(pending, opt) }))
    .filter((x) => x.dnd);
}

/** カーソル位置の要素列から、有効なドロップ先を探す */
function dropTargetAt(x, y, dsts) {
  for (const node of document.elementsFromPoint(x, y)) {
    let n = node;
    while (n && n !== document.body) {
      const key = n.dataset?.drop;
      if (key && dsts.includes(key)) return { el: n, key };
      n = n.parentElement;
    }
  }
  return null;
}

/**
 * Pointer Events ベース D&D コントローラを生成する。
 * @param {object} deps
 * @param {() => object|null} deps.getEngine
 * @param {(x: number, y: number, opts: object[]) => void} deps.onChoose
 */
export function createDnDController({ getEngine, onChoose }) {
  let dndMap = [];
  let dragState = null;       // { src, srcEl, candidates, dsts, startX, startY, started, ghost }
  let dragEndedAt = 0;        // ドラッグ直後のclick抑止用（フラグだと再描画でclickが発生しなかった時に残留して次のクリックを呑むため時刻で判定）

  function wire() {
    dndMap = buildDndMap(getEngine()?.state.pending);
    const srcs = new Set(dndMap.map((x) => x.dnd.src));
    for (const e of document.querySelectorAll('[data-src]')) {
      if (srcs.has(e.dataset.src)) e.classList.add('can-drag');
    }
  }

  function moveDrag(e) {
    const st = dragState;
    st.ghost.style.left = `${e.clientX - 46}px`;
    st.ghost.style.top = `${e.clientY - 64}px`;
    // ホバー中のドロップ先を強調
    const hit = dropTargetAt(e.clientX, e.clientY, st.dsts);
    for (const el of document.querySelectorAll('.drop-hover')) el.classList.remove('drop-hover');
    if (hit) hit.el.classList.add('drop-hover');
  }

  function startDrag(e) {
    const st = dragState;
    st.started = true;
    document.body.classList.add('dragging');
    // ドロップ可能な場所をハイライト
    for (const el of document.querySelectorAll('[data-drop]')) {
      if (st.dsts.includes(el.dataset.drop)) el.classList.add('drop-ok');
    }
    // カーソルに追従するゴースト（掴んだカードの絵柄）
    // 注意: ホロメンはBloomで複数枚重なっている。querySelector('img') だと
    // DOM順で最初の「一番下のカード」が取れてしまうため、本体(.holomem-main)を優先する
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const img =
      st.srcEl.querySelector('.holomem-main img') ||   // ステージのホロメン（スタックの一番上）
      st.srcEl.querySelector(':scope > img') ||        // 手札・公開中カード
      st.srcEl.querySelector('img');
    ghost.style.backgroundImage = img?.src ? `url(${img.src})` : 'var(--sleeve)';
    document.body.appendChild(ghost);
    st.ghost = ghost;
    moveDrag(e);
  }

  function cleanupDrag(st) {
    document.body.classList.remove('dragging');
    for (const el of document.querySelectorAll('.drop-ok')) el.classList.remove('drop-ok');
    for (const el of document.querySelectorAll('.drop-hover')) el.classList.remove('drop-hover');
    st?.ghost?.remove();
  }

  function endDrag(st, e) {
    const hit = dropTargetAt(e.clientX, e.clientY, st.dsts);
    cleanupDrag(st);
    if (!hit) return;
    const matched = st.candidates.filter((x) => x.dnd.dsts.includes(hit.key));
    if (matched.length === 1) {
      getEngine().apply(matched[0].opt.id);
    } else if (matched.length > 1) {
      // 同じ移動で複数の選択肢（例: 複数アーツ）→ 小さな選択ポップアップ
      onChoose(e.clientX, e.clientY, matched.map((x) => x.opt));
    }
  }

  function setupListeners() {
    const screen = document.getElementById('game-screen');

    screen.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest?.('.inspect-btn')) return;
      // 効果のホロメン選択/エール送り中や、別カードの移動先(.click-drop-ok)をクリックした時はD&Dを開始しない（1クリックで即確定）
      if (e.target.closest?.('[data-choice-id]')) return;
      const dropCandidate = e.target.closest?.('.click-drop-ok');
      if (dropCandidate && !dropCandidate.classList.contains('click-selected')) return;
      // 装着カード/エール単体のクリックをホストのドラッグ開始に奪われないようにする
      if (e.target.closest?.('.mini-card')) return;
      const srcEl = e.target.closest?.('[data-src]');
      if (!srcEl || !srcEl.classList.contains('can-drag')) return;
      const src = srcEl.dataset.src;
      const candidates = dndMap.filter((x) => x.dnd.src === src);
      if (candidates.length === 0) return;
      dragState = {
        src, srcEl, candidates,
        dsts: [...new Set(candidates.flatMap((x) => x.dnd.dsts))],
        startX: e.clientX, startY: e.clientY,
        started: false, ghost: null,
      };
    });

    document.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      if (!dragState.started) {
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const thresholdSq = e.pointerType === 'touch' ? 324 : 100; // タッチは18px、マウスは10px未満をタップ/クリック扱い（微細な指ブレで1発目タップを奪わない）
        if (dx * dx + dy * dy < thresholdSq) return;
        // タッチの手札カードは、横優位または下方向のスワイプを即座にドラッグ解除し
        // ブラウザの横スクロールに完全委任する（手札の play は上方向ドラッグのみ）。
        if (e.pointerType === 'touch' && dragState.src.includes(':hand:')) {
          if (Math.abs(dx) > Math.abs(dy) * 0.9 || dy >= 0) {
            dragState = null;
            return;
          }
        }
        startDrag(e);
      } else {
        moveDrag(e);
      }
      e.preventDefault();
    });

    document.addEventListener('pointerup', (e) => {
      if (!dragState) return;
      const st = dragState;
      dragState = null;
      if (st.started) {
        const hit = dropTargetAt(e.clientX, e.clientY, st.dsts);
        const dx = e.clientX - st.startX;
        const dy = e.clientY - st.startY;
        const minTapCancelSq = e.pointerType === 'touch' ? 576 : 324;
        const releasedOnSelf = !hit && (
          st.srcEl.contains(e.target) ||
          document.elementsFromPoint(e.clientX, e.clientY).some((el) => st.srcEl.contains(el))
        );
        // 有効なドロップ先に乗らず、元カード上（または微小移動）で離した場合はクリック扱いにして1発目で反応させる
        if (!hit && (releasedOnSelf || dx * dx + dy * dy < minTapCancelSq)) {
          cleanupDrag(st);
          return;
        }
        dragEndedAt = Date.now();
        endDrag(st, e);
      }
    });

    // スマホで手札を横スワイプすると、ブラウザが横スクロールのためにポインタを
    // 奪い pointercancel を送ってくる（touch-action: pan-x）。掴みかけの状態を破棄する。
    document.addEventListener('pointercancel', () => {
      if (!dragState) return;
      const st = dragState;
      dragState = null;
      if (st.started) cleanupDrag(st);
    });

    // ドラッグ直後の click はインスペクタ等を開かない（capture で握りつぶす）
    // 効果のホロメン選択（choice-target）はインスペクタより優先してここで処理する
    screen.addEventListener('click', (e) => {
      if (Date.now() - dragEndedAt < 150) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const target = e.target.closest?.('[data-choice-id]');
      if (target) {
        e.stopPropagation();
        e.preventDefault();
        getEngine().apply(target.dataset.choiceId);
      }
    }, true);
  }

  function cancelDrag() {
    if (!dragState) return false;
    const st = dragState;
    dragState = null;
    if (st.started) cleanupDrag(st);
    return true;
  }

  return { wire, setupListeners, cancelDrag, get isDragging() { return !!dragState?.started; } };
}
