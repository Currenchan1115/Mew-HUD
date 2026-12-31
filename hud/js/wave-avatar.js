// Physical slot is independent of faction when fixed team positions are enabled.
window.mewWaveFace = (() => {
  function setMode(el, wave, data, right) {
    const enabled = wave && data.waveAvatar === true && !!data.photo;
    const side = enabled ? (right ? 'right' : 'left') : '';
    if ((el.dataset.waveFace || '') !== side) {
      if (enabled) {
        if (!el.querySelector('.card__face-ring')) {
          el.insertAdjacentHTML('beforeend','<svg class="card__face-ring" viewBox="0 0 138 230" aria-hidden="true"><path/></svg>');
        }
        el.dataset.waveFace = side;
      } else delete el.dataset.waveFace;
      if (data.preview && wave && !el.classList.contains('is-dead')) {
        el.toggleAttribute('data-face-enter',true);
        clearTimeout(el._faceTimer);
        el._faceTimer = setTimeout(()=>el.removeAttribute('data-face-enter'),360);
      }
    }
    el.toggleAttribute('data-face-unarmored',enabled && !data.hasArmor);
    return enabled;
  }
  function box(record, right) {
    const {waveFaceOffX:x,waveFaceOffY:y,waveFaceIW:w,waveFaceIH:h}=record || {};
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    const width=clamp(Number.isFinite(w)?w:98,98,440);
    const height=clamp(Number.isFinite(h)?h:94,94,660);
    return [(right?40:0)+clamp(Number.isFinite(x)?x:0,98-width,0),
      64+clamp(Number.isFinite(y)?y:0,94-height,0),width,height];
  }
  function showLoss(bar, level, hit, reset) {
    let trail = bar._loss;
    if (reset) {
      if (trail) {
        trail.motion?.cancel();
        trail.removeAttribute('data-hit');
      }
      return;
    }
    if (!hit) return;
    if (!trail) {
      trail = bar._loss = document.createElement('div');
      trail.className = 'card__wave-loss';
      bar.append(trail);
    }
    const previous = parseFloat(bar.style.getPropertyValue('--level')) || 0;
    const from = trail.hasAttribute('data-hit') ? Math.min(previous, parseFloat(getComputedStyle(trail).translate.split(' ')[1]) || 0) : previous;
    trail.motion?.cancel();
    trail.setAttribute('data-hit','');
    const start = '0 ' + (from <= 0 ? -6 : from) + 'px';
    const motion = trail.motion = trail.animate([
      { translate: start, opacity: .87 },
      { translate: start, opacity: .78, offset: .72, easing: 'cubic-bezier(.32,0,.2,1)' },
      { translate: '0 '+level+'px', opacity: 0 }
    ], { duration: 1430, fill: 'both' });
    motion.onfinish = () => {
      if (trail.motion !== motion) return;
      trail.removeAttribute('data-hit');
      motion.cancel();
      trail.motion = null;
    };
  }
  return {setMode,box,showLoss};
})();
