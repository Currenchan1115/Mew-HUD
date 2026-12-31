(() => {
  "use strict";

  const card = document.querySelector(".card");
  const cash = card.querySelectorAll(".money, .money-icon");
  const portrait = card.querySelector(".portrait");
  const hud = window.hudCard;
  const utilityTypes = { incgrenade: "incendiary", firebomb: "incendiary", molotov: "molotov", decoy: "decoy" };
  let identity;
  let paletteSignature;

  function shortName(weapon) {
    return String(weapon?.name || weapon || "").toLowerCase().replace(/^weapon_/, "");
  }

  function weaponIcon(name) {
    if (/^(knife|bayonet)/.test(name)) return "knife";
    return hud.hasWeapon(name) ? name : "none";
  }

  function equipmentFor(player, alive) {
    const inventory = player.weapons || {};
    const inventorySlots = Object.values(inventory.slots || {}).filter(Boolean);
    const active = shortName(inventory.active || inventorySlots.find(slot => ['active','reloading'].includes(slot.state)) || player.weapon);
    const counts = new Map();
    for (const grenade of player.grenades || []) {
      const key = shortName(grenade.type);
      counts.set(key, (counts.get(key) || 0) + Math.max(1, Number(grenade.count) || 1));
    }
    const slots = new Map();
    for (const slot of inventorySlots) {
      const key = shortName(slot);
      if (!key) continue;
      const previous = slots.get(key) || { entries: 0, reported: 0 };
      previous.entries++;
      previous.reported = Math.max(previous.reported, Number(slot.ammoReserve ?? slot.ammo_reserve ?? slot.count) || 0);
      slots.set(key, previous);
    }
    for (const [key, slot] of slots) {
      counts.set(key, Math.max(counts.get(key) || 0, slot.entries, slot.reported));
    }
    const grenades = alive && player.showGrenadeIcons !== false;
    const utilities = grenades ? [...new Set([...counts.keys()].map(key => utilityTypes[key]).filter(Boolean))] : [];
    const flash = grenades ? (counts.get("flashbang") || 0) : 0;
    const smoke = grenades && counts.has("smokegrenade");
    const frag = grenades && counts.has("hegrenade");
    const utility = utilities[0] || "none";
    const utility2 = utilities[1] || "none";
    const gear = !alive ? "none" : player.hasC4 ? "c4" : player.hasDefuser ? "kit" : "none";
    const activeWeapon = weaponIcon(active);
    const stowed = [inventory.primary, inventory.secondary].map(shortName).map(weaponIcon).find(key => key !== "none");
    const displayed = activeWeapon === "knife" || activeWeapon === "none" ? (stowed || activeWeapon) : activeWeapon;
    const weapon = alive && player.showWeaponIcons !== false ? displayed : "none";
    const held = active === "flashbang" && flash ? "flash"
      : active === "smokegrenade" && smoke ? "smoke"
      : active === "hegrenade" && frag ? "frag"
      : utilityTypes[active] && utilityTypes[active] === utility ? "utility"
      : utilityTypes[active] && utilityTypes[active] === utility2 ? "utility2"
      : active === "c4" && gear === "c4" ? "gear"
      : weapon !== "none" && activeWeapon === weapon ? "weapon"
      : "none";
    return { flash, smoke, frag, utility, utility2, gear, weapon, held };
  }

  function applyPhotoStyle(style, avatar) {
    const values = [
      Number.isFinite(parseFloat(style?.left)) ? parseFloat(style.left) : parseFloat(style?.right),
      parseFloat(style?.top),
      parseFloat(style?.width),
      parseFloat(style?.height)
    ];
    if (avatar) {
      const bounded = (v,min,max) => Number.isFinite(v) ? Math.max(min, Math.min(max,v)) : min;
      values[2] = bounded(values[2],84,440);
      values[3] = bounded(values[3],90,660);
      values[0] = bounded(values[0] || 0,84-values[2],0);
      values[1] = bounded(values[1] || 0,90-values[3],0);
    }
    // Calibration coordinates are measured on the 2× Mew player card.
    const valid = values.every(Number.isFinite) && values[2] > 0 && values[3] > 0;
    card.toggleAttribute("data-calibrated-photo", valid);
    if (valid) ["x", "y", "width", "height"].forEach((key, index) => {
      portrait.style.setProperty("--mew-photo-" + key, values[index] / 2 + "px");
    });
  }

  function applyPlayer(player) {
    document.documentElement.classList.toggle('hud-light', player?.hudColorMode === 'light');
    const nextIdentity = JSON.stringify([player.steamid || player.steamId || "", player.snapshotId]);
    const immediate = identity !== nextIdentity;
    identity = nextIdentity;
    if (immediate) window.hudEquipmentDrop.clear();

    const team = /^T(?:ERRORIST)?$/i.test(player.team || "") ? "t" : "ct";
    const alive = player.isAlive ?? Number(player.hp ?? 100) > 0;
    const portraitImage = String(player.photo || "");
    const palette = player.teamTheme || null;
    const flashed = player.flashDuration == null ? null : Number(player.flashDuration);
    const patch = {
      name: player.name || "Player",
      hp: alive ? (player.hp ?? 100) : 0,
      armor: Number(player.armor) > 0 ? (player.hasHelmet || player.armorType === "helmet" ? "helmet" : "vest") : "none",
      kills: player.kills ?? 0, deaths: player.deaths ?? 0, money: player.money ?? 0,
      roundKills: player.roundKills ?? 0,
      team, accent: palette?.source || (team === "ct" ? hud.defaults.ctAccent : hud.defaults.tAccent),
      isRight: player.isRight === true, glass: player.glass === "dark" ? "dark" : "off",
      texture: player.texture ?? 100,
      portrait: player.showAvatars !== false && Boolean(portraitImage), portraitImage,
      flashed: alive && (flashed === null || Number.isFinite(flashed)) ? flashed : 0,
      flashActive: alive && Boolean(player.isFlashed),
      smoked: alive && Boolean(player.isSmoked), burning: alive && Boolean(player.isBurning),
      ...equipmentFor(player, alive)
    };
    const nextPaletteSignature = JSON.stringify(palette);
    if (nextPaletteSignature !== paletteSignature) {
      patch.palette = palette;
      paletteSignature = nextPaletteSignature;
    }

    const avatar = patch.portrait && player.verticalAvatar === true;
    if (avatar && !card.hasAttribute("data-avatar") && !immediate && alive) {
      card.toggleAttribute("data-avatar-enter", true);
      clearTimeout(card._avatarTimer);
      card._avatarTimer = setTimeout(() => card.removeAttribute("data-avatar-enter"), 340);
    }
    card.toggleAttribute("data-avatar", avatar);
    applyPhotoStyle(player.photoStyle, avatar);
    card.toggleAttribute("data-observed", player.isObserved === true && alive);
    for (const element of cash) element.hidden = player.showCash === false;
    hud.setState(patch, { immediate });
    document.documentElement.dataset.mewReady = "";
  }

  addEventListener("message", event => {
    if (event.source !== parent || event.data?.type !== "mew-hud-player" || !event.data.player) return;
    applyPlayer(event.data.player);
  });
})();
