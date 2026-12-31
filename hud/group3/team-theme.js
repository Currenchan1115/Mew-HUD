(() => {
  "use strict";

  // Preserve the fixed vertical skin and its simple center card exactly.
  const defaults = {ct:'#7c8df5',t:'#e36c81'};
  const fixed = {
    ct:{source:defaults.ct,primary:'#808ee9',soft:'#cacadd',bg:'#1f1f22',trail:'#a5ade6',shadow:'#5362bb',bright:'#edecff'},
    t:{source:defaults.t,primary:'#dc7183',soft:'#e5c4c7',bg:'#241e1f',trail:'#ea9ba6',shadow:'#a84659',bright:'#ffe9ea'}
  };
  function defaultPalette(team) { return fixed[team] }

  function surface(palette, light = false) {
    if (light) return `color-mix(in oklab, ${palette.broadcast?.water || palette.primary} 16%, #fff)`;
    return palette.broadcast?.dark || `color-mix(in oklab, ${palette.bg} 77%, ${palette.shadow})`;
  }

  function healthFill(seed, palette) {
    return palette.broadcast?.panel || `color-mix(in oklab, ${palette.shadow} 78%, ${seed})`;
  }

  function apply(seed, palette) {
    const theme = palette || (seed === defaults.ct ? fixed.ct : seed === defaults.t ? fixed.t : window.UmaHctTeamTheme.createPalette(seed));
    const style = document.documentElement.style;
    const b = theme.broadcast;
    if (b && theme.style && theme.style !== 'mew') style.setProperty('--utility-opacity', '.88');
    else style.removeProperty('--utility-opacity');
    const roles = {
      seed, primary: b?.water || theme.primary, soft: b?.soft || theme.soft, bright: b?.paper || theme.bright,
      bg: b?.pool || theme.bg, shadow: b?.score || theme.shadow, trail: b?.light || theme.trail,
      surface: surface(theme), header: healthFill(seed, theme),
      ink: b?.on || `color-mix(in oklab, ${theme.primary} 42%, ${theme.bright})`, "stat-ink": b?.soft || theme.trail
    };
    for (const [name, color] of Object.entries(roles)) style.setProperty(`--team-${name}`, color);
  }

  window.hudTeamTheme = { apply, defaults, defaultPalette, surface, healthFill };
})();
