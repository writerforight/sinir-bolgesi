const ORDER = ["rifle", "shotgun", "pistol", "crossbow", "axe"];
const LABELS = ["TÜFEK", "POMPALI", "TABANCA", "ARB. LET", "BALTA"];
const ICONS = [
  "M8 16h31l8 3v3H8z M18 16V9h22v7 M39 11h10v5H39 M8 18l-5-2v5l5 1 M24 22v3h5v-3 M45 17v5",
  "M7 16h29l8 4v3H7z M18 16V10h17v6 M36 15l8-5h7v4l-7 6 M10 22v3h6v-3 M27 22v4h5v-4 M44 16v5",
  "M13 18h26v5H13z M19 18v-8h14v8 M22 23v4h5v-4 M35 18l4-4h5v4 M17 12h3",
  "M7 17h36v3H7z M12 14h25v3 M15 20v5h3v-5 M35 20v5h3v-5 M39 14l7-5 M44 9h5v3h-5 M8 15l-4-4h5",
  "M20 24h7V12h-7z M23 12V8 M18 8h11l8 3-4 5H18z M22 16v8"
];

export function init(game) {
  const style = document.createElement("style");
  style.textContent = `
    #weaponbar{position:fixed;right:22px;bottom:22px;z-index:20;display:flex;align-items:flex-end;gap:5px;font-family:system-ui,-apple-system,sans-serif;color:#fff;pointer-events:none}
    .wb-slot{box-sizing:border-box;width:72px;padding:5px 4px 4px;text-align:center;background:rgba(9,12,15,.72);border:1px solid rgba(255,255,255,.2);border-radius:5px;transform:scale(1);transition:transform .12s,border-color .12s,background .12s;transform-origin:bottom center}
    .wb-slot.active{border:2px solid #ffb454;background:rgba(28,23,17,.88);transform:scale(1.09)}
    .wb-icon{display:block;width:64px;height:28px;margin:auto}.wb-name{font-size:9px;letter-spacing:.35px;opacity:.72;height:13px}
    .wb-key{font-size:11px;font-weight:700;color:#ffb454}.wb-ammo{position:absolute;right:12px;bottom:109px;white-space:nowrap;padding:5px 9px;border-radius:4px;background:rgba(9,12,15,.78);font-size:25px;font-weight:700;font-variant-numeric:tabular-nums}
    .wb-ammo small{font-size:15px;opacity:.7;font-weight:500}.wb-ammo.empty{color:#ff5555;animation:wbblink .65s steps(2,end) infinite}
    @keyframes wbblink{50%{opacity:.35}}.wb-reload{position:absolute;left:2px;right:2px;bottom:-5px;height:2px;background:rgba(255,255,255,.18);overflow:hidden}.wb-reload>i{display:block;height:100%;width:0;background:#ffb454}
  `;
  document.head.append(style);
  const root = document.createElement("div"); root.id = "weaponbar";
  root.innerHTML = ORDER.map((id, i) => `<div class="wb-slot" data-id="${id}"><svg class="wb-icon" viewBox="0 0 52 28" aria-hidden="true"><path d="${ICONS[i]}" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="wb-name">${LABELS[i]}</div><div class="wb-key">${i + 1}</div><div class="wb-reload"><i></i></div></div>`).join("") + '<div class="wb-ammo"></div>';
  document.body.append(root);
  game._weaponbar = { root, slots: [...root.querySelectorAll(".wb-slot")], ammo: root.querySelector(".wb-ammo"), last: {} };
}

export function update(game, dt) {
  const legacy = document.getElementById("ammo"); if (legacy) legacy.style.display = "none";
  const ui = game._weaponbar, p = game.player, W = game.weapons;
  if (!ui || !p || !W) return;
  ui.root.style.display = p.onFoot ? "flex" : "none";
  if (!p.onFoot) return;
  const current = W.current;
  ui.slots.forEach((slot, i) => { const active = ORDER[i] === current; if (slot.classList.contains("active") !== active) slot.classList.toggle("active", active); });
  const isAxe = current === "axe", state = W.state[current] || { ammo: 0, reserve: 0 };
  const ammoText = isAxe ? "" : `${state.ammo}<small> / ${state.reserve}</small>`;
  if (ui.last.ammo !== ammoText) { ui.ammo.innerHTML = ammoText; ui.last.ammo = ammoText; }
  ui.ammo.style.display = isAxe ? "none" : "block";
  const empty = !isAxe && state.ammo <= 0;
  if (ui.ammo.classList.contains("empty") !== empty) ui.ammo.classList.toggle("empty", empty);
  const total = p.reloadTotal || 1, progress = p.reloading > 0 ? Math.max(0, Math.min(1, 1 - p.reloading / total)) : 0;
  ui.slots.forEach(slot => { const bar = slot.querySelector(".wb-reload"); const width = `${progress * 100}%`; if (bar.firstElementChild.style.width !== width) bar.firstElementChild.style.width = width; bar.style.display = p.reloading > 0 && slot.dataset.id === current ? "block" : "none"; });
}
