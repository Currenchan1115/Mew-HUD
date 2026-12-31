(function () {
  'use strict';

  // Keep the Figma scoreboard as editable HTML. Mew HUD owns its lifecycle
  // and forwards the canonical state over postMessage instead of rendering a
  // second, rasterized or structurally different board.
  function scoreboardUrl() {
    // Do not rely on URL/document.baseURI here: Electron's browser-source
    // wrapper can replace URL with a non-constructable shim during startup.
    var origin = window.location.protocol + '//' + window.location.host;
    return origin + '/figma-scoreboard/index.html?embedded=1&theme=' +
      (document.body.classList.contains('light') ? 'light' : 'dark');
  }

  function MD3StatsBoard() {
    this.state = null;
    this.context = null;
    this.isOpen = false;
    this.transitionTimer = 0;
    this.entryTimer = 0;
    this.ready = false;

    this.root = document.createElement('section');
    // This must not use the legacy `.md3-stats-board` class: Mew's global
    // canvas scaler targets that selector and would apply a second scale and
    // translate to the already 1920-fitted Figma canvas.
    this.root.className = 'figma-stats-board';
    this.root.id = 'figmaStatsBoard';
    this.root.setAttribute('aria-hidden', 'true');
    this.iframe = document.createElement('iframe');
    this.iframe.className = 'md3-stats-board__frame';
    this.iframe.title = 'Mew HUD Figma editable scoreboard';
    this.iframe.setAttribute('aria-hidden', 'true');
    this.iframe.setAttribute('tabindex', '-1');
    this.iframe.src = scoreboardUrl();
    this.iframe.addEventListener('load', function () {
      this.ready = true;
      this.postState();
      this.postToggle();
    }.bind(this));
    // A browser source can reload an iframe while the parent remains alive.
    // The child sends an explicit ready acknowledgement only after its own
    // message listener exists, eliminating the load-time postMessage race.
    window.addEventListener('message', function (event) {
      var data = event.data || {};
      if (data.type !== 'mew-scoreboard-ready' || event.source !== this.iframe.contentWindow) return;
      this.ready = true;
      this.postState();
      this.postToggle();
    }.bind(this));
    this.root.appendChild(this.iframe);
    document.body.appendChild(this.root);
  }

  MD3StatsBoard.prototype.setContext = function (context) {
    this.context = context || {};
  };

  MD3StatsBoard.prototype.postState = function () {
    if (!this.ready || !this.iframe.contentWindow || !this.state) return;
    try {
      // `teamLayout` is calculated from Mew's console setting every update.
      // Put that exact physical layout into state as well as context: the
      // Figma board's score and round-history React tree must never infer a
      // stale CT/T orientation from a previous packet.
      var layout = this.context && this.context.teamLayout;
      var displaySides = layout && (layout.leftSide === 'CT' || layout.leftSide === 'T')
        ? { left: layout.leftSide, right: layout.rightSide === 'CT' ? 'CT' : 'T' }
        : this.state.displaySides;
      var outgoingState = Object.assign({}, this.state, { displaySides: displaySides || { left: 'CT', right: 'T' } });
      this.iframe.contentWindow.postMessage({
        type: 'mew-scoreboard-state',
        state: outgoingState,
        context: this.context || {}
      }, '*');
    } catch (error) {
      console.warn('[MD3] Figma scoreboard state transfer skipped:', error.message);
    }
  };

  MD3StatsBoard.prototype.postToggle = function () {
    if (!this.ready || !this.iframe.contentWindow) return;
    this.iframe.contentWindow.postMessage({
      type: 'mew-scoreboard-toggle',
      open: this.isOpen
    }, '*');
  };

  MD3StatsBoard.prototype.update = function (state, context) {
    this.state = state || {};
    if (context) this.setContext(context);
    this.postState();
  };

  MD3StatsBoard.prototype.toggle = function (force) {
    var next = typeof force === 'boolean' ? force : !this.isOpen;
    if (next === this.isOpen) return this.isOpen;
    this.isOpen = next;
    clearTimeout(this.transitionTimer);
    clearTimeout(this.entryTimer);
    if (next) {
      document.body.classList.add('stats-hud-away');
      this.root.setAttribute('aria-hidden', 'false');
      this.root.classList.add('is-open', 'is-entering');
      // The parent is already fully responsible for visibility. Its iframe
      // receives state only after this point, so legacy HUD and Figma board
      // can never coexist as independently visible scoreboards.
      this.postToggle();
      this.entryTimer = window.setTimeout(function () {
        this.root.classList.remove('is-entering');
      }.bind(this), 1350);
    } else {
      this.root.classList.remove('is-open', 'is-entering');
      this.root.setAttribute('aria-hidden', 'true');
      this.postToggle();
      this.transitionTimer = window.setTimeout(function () {
        document.body.classList.remove('stats-hud-away');
      }, 250);
    }
    window.dispatchEvent(new CustomEvent('uma:stats-board-toggle', { detail: { open: next } }));
    var verticalSideCards = document.getElementById('verticalSideCards');
    if (verticalSideCards && verticalSideCards.contentWindow) {
      verticalSideCards.contentWindow.postMessage({
        type: 'mew-stats-board-toggle',
        open: next
      }, '*');
    }
    return next;
  };

  var board = new MD3StatsBoard();
  window.md3StatsBoard = board;
  window.toggleStatsBoard = function (force) { return board.toggle(force); };
})();
