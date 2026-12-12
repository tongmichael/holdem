import { cardFile } from "./eval.js";
import { legalActions, potSize } from "./engine.js";

const SEATS = [
  { x: "50%", y: "86%" },
  { x: "8%", y: "70%" },
  { x: "8%", y: "26%" },
  { x: "50%", y: "10%" },
  { x: "92%", y: "26%" },
  { x: "92%", y: "70%" },
];
const BETS = [
  { x: "66%", y: "68%" },
  { x: "31%", y: "57%" },
  { x: "31%", y: "43%" },
  { x: "38%", y: "30%" },
  { x: "69%", y: "43%" },
  { x: "69%", y: "57%" },
];
const FROM = ["0px, -18cqw", "16cqw, -2cqw", "16cqw, 8cqw", "0px, 16cqw", "-16cqw, 8cqw", "-16cqw, -2cqw"];
const MANNER = ["", "紧手", "松手", "跟注", "凶悍", "均衡"];
const PORTRAITS = [
  "assets/portraits/you.jpg",
  "assets/portraits/vian.jpg",
  "assets/portraits/mei.jpg",
  "assets/portraits/suwan.jpg",
  "assets/portraits/xiaoyu.jpg",
  "assets/portraits/lan.jpg",
];
const DEALER = [
  { x: "63%", y: "86%" },
  { x: "27%", y: "72%" },
  { x: "27%", y: "28%" },
  { x: "40%", y: "11%" },
  { x: "73%", y: "28%" },
  { x: "73%", y: "72%" },
];

const flown = new Set();
let seenHand = -1;
let seenBoard = 0;

function cardNode(id, down) {
  const node = document.createElement("div");
  node.className = `card${down ? " down" : ""}`;
  const img = document.createElement("img");
  img.alt = "";
  img.src = down ? "assets/cards/back.png" : `assets/cards/${cardFile(id)}`;
  img.addEventListener("error", () => img.remove());
  node.append(img);
  return node;
}

function placeCard(parent, key, id, down, motion) {
  const face = down ? "down" : "up";
  const token = `${key}:${face}`;
  let node = parent.querySelector(`[data-key="${key}"]`);
  if (node && node.dataset.face === face) return;
  if (node) node.remove();
  node = cardNode(id, down);
  node.dataset.key = key;
  node.dataset.face = face;
  if (!flown.has(token)) {
    const revealed = flown.has(`${key}:down`) && face === "up";
    node.classList.add(revealed ? "flip" : motion.kind);
    if (!revealed) node.style.setProperty("--from", motion.from);
    node.style.animationDelay = `${motion.delay}ms`;
    flown.add(token);
  }
  parent.append(node);
}

function dealOrder(game) {
  const order = [];
  let cursor = game.button;
  const total = game.seats.filter((seat) => seat.inHand).length;
  for (let index = 0; index < total; index += 1) {
    for (let step = 1; step <= game.seats.length; step += 1) {
      const seat = game.seats[(cursor + step) % game.seats.length];
      if (seat.inHand) {
        cursor = seat.seat;
        order.push(cursor);
        break;
      }
    }
  }
  return order;
}

function holeDelay(game) {
  const order = dealOrder(game);
  const delay = new Map();
  order.forEach((seat, index) => delay.set(`${seat}-0`, index * 90));
  order.forEach((seat, index) => delay.set(`${seat}-1`, (order.length + index) * 90));
  return delay;
}

export function render(game, handlers, options = {}) {
  if (game.handNo !== seenHand) {
    flown.clear();
    seenHand = game.handNo;
    seenBoard = 0;
  }
  const boardStart = seenBoard;
  const delays = holeDelay(game);
  const board = document.getElementById("board");
  const seats = document.getElementById("seats");
  const bets = document.getElementById("bets");
  const pot = document.getElementById("pot");
  const banner = document.getElementById("banner");
  const dock = document.getElementById("dock");
  const amount = game.phase === "showdown" ? game.potAward : potSize(game);
  pot.textContent = amount > 0 ? `底池 ${amount}` : "";
  banner.textContent = game.phase === "showdown" ? game.message : "";

  board.replaceChildren();
  game.board.forEach((id, index) => {
    const slot = document.createElement("div");
    slot.className = "slot";
    placeCard(slot, `board-${index}`, id, false, {
      kind: "flip",
      from: "0px, 0px",
      delay: Math.max(0, index - boardStart) * 160,
    });
    board.append(slot);
  });
  seenBoard = game.board.length;

  seats.replaceChildren();
  bets.replaceChildren();
  game.seats.forEach((seat) => {
    const spot = document.createElement("article");
    spot.className = "seat";
    if (seat.human) spot.classList.add("hero");
    if (seat.folded) spot.classList.add("folded");
    if (seat.seat === game.toAct && game.phase === "betting") spot.classList.add("acting");
    if (game.result?.winners.some((item) => item.seat === seat.seat)) spot.classList.add("winner");
    spot.style.left = SEATS[seat.seat].x;
    spot.style.top = SEATS[seat.seat].y;

    const hole = document.createElement("div");
    hole.className = "hole";
    if (seat.inHand) {
      seat.hole.forEach((id, index) => {
        const hidden = !seat.human && !seat.show;
        placeCard(hole, `s${seat.seat}-${index}`, id, hidden, {
          kind: "fly",
          from: FROM[seat.seat],
          delay: delays.get(`${seat.seat}-${index}`) || 0,
        });
      });
    }
    const plate = document.createElement("div");
    plate.className = "plate";
    const manner = MANNER[seat.seat];
    plate.innerHTML = `<strong>${seat.name}</strong><span>${seat.stack}</span>${manner ? `<em class="manner">${manner}</em>` : ""}`;
    if (seat.said) {
      const said = document.createElement("em");
      said.className = "said";
      said.textContent = seat.said;
      plate.append(said);
    }
    const face = document.createElement("img");
    face.className = "portrait";
    face.alt = seat.name;
    face.src = PORTRAITS[seat.seat];
    spot.append(face, hole, plate);
    seats.append(spot);

    if (game.phase === "showdown" && game.result?.winners.some((item) => item.seat === seat.seat)) {
      spot.append(crown());
    }
    if (seat.bet > 0 && game.phase !== "showdown") {
      const bet = document.createElement("div");
      bet.className = "bet";
      bet.style.left = BETS[seat.seat].x;
      bet.style.top = BETS[seat.seat].y;
      bet.textContent = String(seat.bet);
      bets.append(bet);
    }
  });
  if (game.phase === "showdown" && game.result?.winners.length) scoop(game, bets);

  if (game.phase === "betting" || game.phase === "showdown") {
    const marker = document.createElement("i");
    marker.className = "dealer";
    marker.textContent = "D";
    marker.style.left = DEALER[game.button].x;
    marker.style.top = DEALER[game.button].y;
    bets.append(marker);
  }

  paintDock(game, handlers, dock, options.actions === true);
  const gate = document.getElementById("gate");
  if (gate) gate.hidden = game.phase !== "bust";
}

function crown() {
  const node = document.createElement("span");
  node.className = "crown";
  node.innerHTML = `<svg viewBox="0 0 36 24" aria-hidden="true"><path fill="#f3d48a" d="M3 20 L6 9 L12 14 L18 3 L24 14 L30 9 L33 20 Z"/><rect x="4" y="20" width="28" height="3" rx="1" fill="#e0b84f"/></svg>`;
  return node;
}

function scoop(game, bets) {
  const table = document.getElementById("table");
  const rect = table.getBoundingClientRect();
  if (!rect.width) return;
  const winners = game.result.winners;
  const sources = game.seats.filter((seat) => seat.bet > 0).map((seat) => BETS[seat.seat]);
  if (!sources.length) sources.push({ x: "50%", y: "42%" });
  sources.push({ x: "50%", y: "40%" });
  winners.forEach((item, index) => {
    const target = point(rect, SEATS[item.seat]);
    sources.forEach((source, sourceIndex) => {
      if (sourceIndex % winners.length !== index) return;
      const from = point(rect, source);
      for (let chip = 0; chip < 3; chip += 1) {
        const node = document.createElement("i");
        node.className = "fly-chip";
        const ox = (chip - 1) * 7;
        node.style.left = `${from.x + ox}px`;
        node.style.top = `${from.y}px`;
        node.style.setProperty("--dx", `${target.x - from.x - ox}px`);
        node.style.setProperty("--dy", `${target.y - from.y}px`);
        node.style.animationDelay = `${chip * 50 + sourceIndex * 30}ms`;
        bets.append(node);
      }
    });
    const note = document.createElement("em");
    note.className = "scoop-note";
    note.textContent = `+${item.amount}`;
    const from = point(rect, { x: "50%", y: "40%" });
    note.style.left = `${from.x}px`;
    note.style.top = `${from.y}px`;
    note.style.setProperty("--dx", `${target.x - from.x}px`);
    note.style.setProperty("--dy", `${target.y - from.y}px`);
    bets.append(note);
  });
}

function point(rect, spot) {
  return {
    x: rect.width * Number.parseFloat(spot.x) / 100,
    y: rect.height * Number.parseFloat(spot.y) / 100,
  };
}

function paintDock(game, handlers, dock, actions) {
  dock.replaceChildren();
  const hero = game.seats[0];
  if (game.phase === "bust" || !actions) {
    dock.hidden = true;
    return;
  }
  const legal = legalActions(game, 0);
  dock.hidden = false;
  const row = document.createElement("div");
  row.className = "actions";
  if (legal.canFold) row.append(actionButton("弃牌", () => handlers.onAction({ type: "fold" }), "fold"));
  else row.append(document.createElement("span"));

  if (legal.canCheck) row.append(actionButton("过牌", () => handlers.onAction({ type: "check" }), "call"));
  else {
    const label = legal.callAmount >= hero.stack ? `全下 ${legal.callAmount}` : `跟注 ${legal.callAmount}`;
    row.append(actionButton(label, () => handlers.onAction({ type: "call" }), "call"));
  }

  if (legal.canRaise) row.append(raiseControl(game, legal, handlers));
  else row.append(document.createElement("span"));
  if (legal.canRaise) {
    const presets = document.createElement("div");
    presets.className = "presets";
    presets.append(
      actionButton("1/3", () => handlers.onAction({ type: "raise", to: raisePreset(game, legal, 0.33) })),
      actionButton("1/2", () => handlers.onAction({ type: "raise", to: raisePreset(game, legal, 0.5) })),
      actionButton("底池", () => handlers.onAction({ type: "raise", to: raisePreset(game, legal, 1) })),
      actionButton("全下", () => handlers.onAction({ type: "raise", to: legal.maxTo })),
    );
    dock.append(presets);
  }
  dock.append(row);
}

function raiseControl(game, legal, handlers) {
  const box = document.createElement("div");
  box.className = "raise-box";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = String(legal.minTo);
  slider.max = String(legal.maxTo);
  slider.step = "10";
  const opening = Math.min(legal.maxTo, Math.max(legal.minTo, raisePreset(game, legal, 0.66)));
  slider.value = String(opening);
  const verb = game.currentBet === 0 ? "下注" : "加注";
  const commit = actionButton(`${verb} ${slider.value}`, () => handlers.onAction({ type: "raise", to: Number(slider.value) }), "raise");
  slider.addEventListener("input", () => {
    commit.textContent = Number(slider.value) >= legal.maxTo ? "全下" : `${verb} ${slider.value}`;
  });
  box.append(slider, commit);
  return box;
}

function raisePreset(game, legal, fraction) {
  const pot = potSize(game);
  const target = game.board.length === 0 && game.currentBet <= game.bbAmount
    ? game.bbAmount * (fraction >= 1 ? 4 : 3)
    : game.currentBet + Math.round((pot + legal.callAmount) * fraction);
  return Math.max(legal.minTo, Math.min(legal.maxTo, target));
}

function actionButton(label, onClick, kind = "") {
  const node = document.createElement("button");
  node.type = "button";
  node.className = kind;
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}

export function bindChrome(handlers) {
  document.getElementById("menuBtn").onclick = () => document.getElementById("menu").showModal();
  document.getElementById("rulesBtn").onclick = () => document.getElementById("rules").showModal();
  document.getElementById("speed").onchange = (event) => handlers.onSpeed(Number(event.target.value));
  document.getElementById("newGame").onclick = () => {
    document.getElementById("menu").close();
    handlers.onNew();
  };
}

export function resetView() {
  flown.clear();
  seenHand = -1;
  seenBoard = 0;
}

export function dealWait(game, previous) {
  if (game.handNo !== previous.hand) {
    const players = game.seats.filter((seat) => seat.inHand && seat.hole.length === 2).length;
    previous.hand = game.handNo;
    previous.board = game.board.length;
    return players * 2 * 90 + 620 + game.board.length * 160;
  }
  if (game.board.length !== previous.board) {
    const added = Math.max(0, game.board.length - previous.board);
    previous.board = game.board.length;
    return added * 160 + 560;
  }
  return 0;
}
