const TRADES = [
  { id: 'rifle', label: 'Tüfek mermisi', cost: { meat: 2 }, amount: 5, category: 'ammo', weapon: 'rifle' },
  { id: 'shotgun', label: 'Pompalı fişeği', cost: { hide: 1 }, amount: 6, category: 'ammo', weapon: 'shotgun' },
  { id: 'pistol', label: 'Tabanca mermisi', cost: { wood: 3 }, amount: 12, category: 'ammo', weapon: 'pistol' },
  { id: 'crossbow', label: 'Arbalet oku', cost: { hide: 1, meat: 1 }, amount: 4, category: 'ammo', weapon: 'crossbow' },
  { id: 'fuel', label: 'Yakıt bidonu', cost: { hide: 2 }, amount: 1, category: 'fuel' },
  { id: 'soup', label: 'Sıcak çorba', cost: { meat: 2 }, amount: 40, category: 'health' },
];

const ITEM_NAMES = { meat: 'Et', hide: 'Post', wood: 'Odun' };
let panel;
let rows;
let activeGame;

function ensurePanel() {
  if (panel) return;
  const style = document.createElement('style');
  style.textContent = `
    #trader-panel { position: fixed; z-index: 10000; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, calc(100vw - 32px)); padding: 22px; color: #eee2cf; background: rgba(25, 20, 16, .94); border: 1px solid #8a6138; border-radius: 8px; box-shadow: 0 16px 54px #000a; font: 14px/1.45 system-ui, sans-serif; }
    #trader-panel[hidden] { display: none; } #trader-panel h2 { margin: 0 0 14px; color: #ffb454; font-size: 21px; }
    #trader-summary { position: absolute; top: 10px; left: 12px; color: #c6b59e; font-size: 11px; }
    #trader-panel h2 { padding-top: 12px; } #trader-rows { display: grid; gap: 7px; }
    #trader-panel button { width: 100%; padding: 10px 12px; border: 1px solid #59432c; border-radius: 5px; background: #30251b; color: #f0dfc7; text-align: left; font: inherit; cursor: pointer; }
    #trader-panel button:hover:not(:disabled) { border-color: #ffb454; background: #41301f; } #trader-panel button:disabled { opacity: .38; cursor: default; }
    #trader-hint { margin-top: 12px; color: #aa9982; font-size: 12px; }
  `;
  document.head.appendChild(style);
  panel = document.createElement('section');
  panel.id = 'trader-panel';
  panel.hidden = true;
  panel.innerHTML = '<div id="trader-summary"></div><h2></h2><div id="trader-rows"></div><div id="trader-hint">E veya Esc ile kapat</div>';
  document.body.appendChild(panel);
  rows = panel.querySelector('#trader-rows');
  TRADES.forEach((trade) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.trade = trade.id;
    button.addEventListener('click', () => completeTrade(trade));
    rows.appendChild(button);
  });
}

function canTrade(game, trade) {
  const inventory = game.inventory || {};
  if (!Object.entries(trade.cost).every(([key, amount]) => (inventory[key] || 0) >= amount)) return false;
  if (trade.category === 'health' && (game.player.health || 0) >= 100) return false;
  return true;
}

function refresh(game) {
  const summary = panel.querySelector('#trader-summary');
  const inventory = game.inventory || {};
  summary.textContent = `Et ${inventory.meat || 0} · Post ${inventory.hide || 0} · Odun ${inventory.wood || 0} · Yakıt ${inventory.fuel || 0}`;
  panel.querySelector('h2').textContent = game.npcs?.trader?.name || 'Tüccar';
  [...rows.children].forEach((button, index) => {
    const trade = TRADES[index];
    const cost = Object.entries(trade.cost).map(([key, amount]) => `${amount} ${ITEM_NAMES[key]}`).join(' + ');
    const reward = trade.category === 'ammo' ? `${trade.amount} ${trade.weapon} mermisi` : trade.category === 'fuel' ? '1 yakıt bidonu' : '40 sağlık';
    button.textContent = `${cost}  →  ${reward}${trade.id === 'soup' ? ' (sıcak çorba)' : ''}`;
    button.disabled = !canTrade(game, trade);
  });
}

function completeTrade(trade) {
  const game = activeGame;
  if (!game || !canTrade(game, trade)) return;
  for (const [key, amount] of Object.entries(trade.cost)) game.inventory[key] -= amount;
  if (trade.category === 'ammo') {
    const state = game.weapons?.state?.[trade.weapon];
    if (state) state.reserve = (state.reserve || 0) + trade.amount;
  } else if (trade.category === 'fuel') game.inventory.fuel = (game.inventory.fuel || 0) + 1;
  else game.player.health = Math.min(100, (game.player.health || 0) + trade.amount);
  game.survival?.toast?.(`Takas: ${trade.amount} ${trade.label}`);
  game.events?.emit?.('trade', { item: trade.id });
  refresh(game);
}

function close(game) {
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  if (game?.player) game.player.uiLock = false;
  activeGame = null;
}

export function init(game) {
  ensurePanel();
  activeGame = game;
  window.addEventListener('keydown', (event) => {
    if (!activeGame) return;
    const current = activeGame;
    const trader = current.npcs?.trader;
    const playerPos = current.player?.position;
    const closeEnough = trader && playerPos && playerPos.distanceTo(trader.position) < 3;
    if (!panel.hidden && (!closeEnough || event.key === 'Escape' || event.key.toLowerCase() === 'e')) {
      if (event.key.toLowerCase() === 'e' && closeEnough && current.interactHandled === current.time) return;
      if (event.key.toLowerCase() === 'e') current.interactHandled = current.time;
      close(current);
      event.preventDefault();
      return;
    }
    if (event.key.toLowerCase() !== 'e' || !closeEnough || !current.player?.onFoot) return;
    if (current.interactHandled === current.time) return;
    current.interactHandled = current.time;
    activeGame = current;
    refresh(current);
    panel.hidden = false;
    current.player.uiLock = true;
    quietUnlock(window.game);
    event.preventDefault();
  });
}

export function update(game) {
  if (panel && !panel.hidden) {
    const trader = game.npcs?.trader;
    const position = game.player?.position;
    if (!trader || !position || position.distanceTo(trader.position) >= 3 || !game.player?.onFoot) close(game);
  }
}

function quietUnlock(game) {   // release the mouse without opening the pause menu
  if (game) { game._unlockQuiet = true; setTimeout(() => { game._unlockQuiet = false; }, 300); }
  document.exitPointerLock?.();
}
