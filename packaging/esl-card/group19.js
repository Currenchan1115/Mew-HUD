(() => {
  'use strict';

  const card = document.querySelector('.card');
  const counter = card?.querySelector('.round-kills');
  const portrait = card?.querySelector('.character');
  const controls = document.querySelector('.controls');
  if (!card || !counter || !controls) return;

  if (portrait) portrait.src = 'images/group19-eve.png';
  card.classList.remove('selected');
  document.querySelector('.toggle')?.setAttribute('aria-pressed', 'false');

  const victims = document.createElement('div');
  victims.className = 'round-victims';
  victims.setAttribute('aria-label', '本回合被击败玩家');
  card.append(victims);
  const glyph = document.createElement('span');
  counter.replaceChildren(glyph);

  function ensureGrenadeFallback() {
    const grenades = card.querySelector('.grenades');
    if (!grenades || card.classList.contains('dead') || card.classList.contains('dead-dissolving') || card.classList.contains('dead-dissolved')) return;
    if (grenades.childElementCount > 0) {
      grenades.hidden = false;
      return;
    }
    // Do not show a decorative full-utility placeholder before real player
    // state arrives: it looks like four full grenades in packaged HUDs.
    grenades.hidden = true;
  }
  const grenadeContainer = card.querySelector('.grenades');
  if (grenadeContainer && 'MutationObserver' in window) {
    const grenadeObserver = new MutationObserver(() => ensureGrenadeFallback());
    grenadeObserver.observe(grenadeContainer, { childList: true });
  }

  const control = document.createElement('label');
  control.className = 'round-mode-control';
  control.innerHTML = '<span class="control-label">回合击杀标识</span><select aria-label="回合击杀标识模式"><option value="number">普通数字</option><option value="portraits" selected>被击败玩家头像</option></select><input aria-label="回合击杀数量" type="range" min="0" max="5" value="5">';
  controls.append(control);

  const mode = control.querySelector('select');
  const countInput = control.querySelector('input');
  const samples = ['296-4', '296-26', '296-43', '296-48', '296-53'].map((id, index) => ({
    name: `被击败玩家 ${index + 1}`,
    photo: `images/group19-${id}.png`,
  }));
  let currentVictims = samples;
  let lastRenderedCount = -1;
  let wasNumberVisible = false;
  let portraitsEnabled = true;
  const PORTRAIT_EXIT_MS = 240;
  const NUMBER_EXIT_MS = 240;

  function motionDuration(duration) {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : duration;
  }

  function finite(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function victimPhotoStyle(victim) {
    const raw = victim && typeof victim === 'object' ? victim : {};
    const supplied = raw.photoStyle && typeof raw.photoStyle === 'object' ? raw.photoStyle : {};
    const scaleX = 30 / 21;
    const scaleY = 29 / 21;
    return {
      left: finite(raw.radarOffX, finite(parseFloat(supplied.left), -17)) * scaleX,
      top: finite(raw.radarOffY, finite(parseFloat(supplied.top), 0)) * scaleY,
      width: finite(raw.radarIW, finite(parseFloat(supplied.width), 52)) * scaleX,
      height: finite(raw.radarIH, finite(parseFloat(supplied.height), 52)) * scaleY,
    };
  }

  function createVictimCell() {
    const cell = document.createElement('div');
    cell.className = 'round-victim';
    const crop = document.createElement('div');
    crop.className = 'round-victim__crop';
    crop.append(document.createElement('img'));
    cell.append(crop);
    victims.append(cell);
    return cell;
  }

  function retireVictimCell(cell) {
    if (!cell || cell.classList.contains('is-exiting')) return;
    cell.classList.add('is-exiting');
    window.clearTimeout(cell._roundVictimExitTimer);
    const remove = () => {
      if (!cell.classList.contains('is-exiting')) return;
      cell.remove();
      if (!victims.childElementCount) victims.hidden = true;
    };
    const duration = motionDuration(PORTRAIT_EXIT_MS);
    if (!duration) {
      remove();
      return;
    }
    cell._roundVictimExitTimer = window.setTimeout(remove, duration);
  }

  function setNumberVisible(visible, shouldAnimate) {
    window.clearTimeout(counter._roundKillExitTimer);
    if (visible) {
      counter.classList.remove('is-exiting');
      counter.classList.add('is-visible');
      counter.classList.remove('round-kills-pop');
      if (shouldAnimate) {
        void counter.offsetWidth;
        counter.classList.add('round-kills-pop');
      }
      return;
    }
    if (!counter.classList.contains('is-visible') || counter.classList.contains('is-exiting')) return;
    counter.classList.remove('round-kills-pop');
    counter.classList.add('is-exiting');
    const hide = () => {
      if (!counter.classList.contains('is-exiting')) return;
      counter.classList.remove('is-visible', 'is-exiting');
    };
    const duration = motionDuration(NUMBER_EXIT_MS);
    if (!duration) {
      hide();
      return;
    }
    counter._roundKillExitTimer = window.setTimeout(hide, duration);
  }

  function renderRoundKills() {
    const count = Math.max(0, Math.min(5, Number(countInput.value) || 0));
    const portraitCandidates = currentVictims.slice(0, count);
    const usePortraits = portraitsEnabled && mode.value === 'portraits' && portraitCandidates.length > 0;
    const displayedVictims = usePortraits ? portraitCandidates : [];
    const nextNumberVisible = !usePortraits && count > 0;
    /* The legacy adapter writes textContent on every update. Restore our glyph
       before applying the special-marker state so it cannot bypass its motion. */
    if (glyph.parentNode !== counter) counter.replaceChildren(glyph);
    /* It also removes is-visible before this extension runs. Keep the previous
       number present long enough for the MD3E exit transition to own its reset. */
    if (!nextNumberVisible && wasNumberVisible && !counter.classList.contains('is-visible')) {
      counter.classList.add('is-visible');
    }
    const shouldAnimateNumber = nextNumberVisible && (!wasNumberVisible || count > lastRenderedCount);
    if (nextNumberVisible) glyph.textContent = String(count);
    setNumberVisible(nextNumberVisible, shouldAnimateNumber);
    if (displayedVictims.length || victims.childElementCount) victims.hidden = false;
    /* Keep the indicator surface stable: append only new portraits and update
       changed cells in place so normal score/weapon content never re-renders. */
    const activeCells = Array.from(victims.children).filter(cell => !cell.classList.contains('is-exiting'));
    displayedVictims.forEach((victim, index) => {
      let cell = activeCells[index] || createVictimCell();
      window.clearTimeout(cell._roundVictimExitTimer);
      cell.classList.remove('is-exiting');
      const image = cell.querySelector('img');
      const cropStyle = victimPhotoStyle(victim);
      cell.title = victim.name || `被击败玩家 ${index + 1}`;
      cell.dataset.photo = victim.photo || '';
      image.removeAttribute('style');
      /* Scale the minimap crop coordinates into Group 19's 30×29 viewport. */
      image.style.left = `${cropStyle.left}px`;
      image.style.top = `${cropStyle.top}px`;
      image.style.width = `${cropStyle.width}px`;
      image.style.height = `${cropStyle.height}px`;
      image.src = victim.photo;
      image.alt = cell.title;
    });
    activeCells.slice(displayedVictims.length).forEach(retireVictimCell);

    const markerVisible = nextNumberVisible || displayedVictims.length > 0 || victims.childElementCount > 0;
    const occupiesBottom = usePortraits && displayedVictims.length >= 3;
    card.classList.toggle('has-round-victims', displayedVictims.length > 0);
    card.style.setProperty('--inner-top-radius', markerVisible ? '4px' : '14px');
    card.style.setProperty('--inner-bottom-radius', occupiesBottom ? '4px' : '14px');
    lastRenderedCount = count;
    wasNumberVisible = nextNumberVisible;
  }

  mode.addEventListener('change', renderRoundKills);
  countInput.addEventListener('input', renderRoundKills);
  document.querySelectorAll('[data-round-kills]').forEach((button) => button.addEventListener('click', () => {
    countInput.value = button.dataset.roundKills;
    renderRoundKills();
  }));

  function applySpecialRoundKills(player = {}) {
    const state = player.state && typeof player.state === 'object' ? player.state : {};
    const nextVictims = player.roundVictims ?? state.roundVictims ?? state.round_victims;
    const explicitMode = player.roundKillMode ?? state.round_kill_mode;
    portraitsEnabled = player.showRoundVictimAvatars ?? state.showRoundVictimAvatars ?? false;
    mode.value = !portraitsEnabled || explicitMode === 'number' ? 'number' : 'portraits';
    countInput.value = String(player.roundKills ?? state.round_kills ?? 0);
    currentVictims = Array.isArray(nextVictims) ? nextVictims : [];
    renderRoundKills();
  }

  const originalUpdate = window.MewHudAdapter?.update;
  if (originalUpdate) {
    window.MewHudAdapter.update = (player) => {
      const result = originalUpdate(player);
      ensureGrenadeFallback();
      applySpecialRoundKills(player);
      return result;
    };
  }
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'mew-hud-player') applySpecialRoundKills(event.data.player || event.data);
  });

  ensureGrenadeFallback();
  renderRoundKills();
})();
