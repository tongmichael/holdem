import { bestHand, cardText, compareScore } from "./eval.js";

const STREETS = ["preflop", "flop", "turn", "river"];
const STREET_NAME = { preflop: "翻牌前", flop: "翻牌", turn: "转牌", river: "河牌" };

export function createGame(options = {}) {
  const buyin = Number(options.buyin) || 2000;
  const difficulty = options.difficulty || "medium";
  const specs = [
    { name: "你", human: true, style: "human" },
    { name: "薇安", human: false, style: "tight" },
    { name: "阿梅", human: false, style: "loose" },
    { name: "苏晚", human: false, style: "station" },
    { name: "小鱼", human: false, style: "aggressive" },
    { name: "岚", human: false, style: "balanced" },
  ];
  return {
    sbAmount: 10,
    bbAmount: 20,
    buyin,
    difficulty,
    button: 5,
    handNo: 0,
    seats: specs.map((spec, seat) => ({
      seat,
      name: spec.name,
      human: spec.human,
      style: spec.style,
      stack: buyin,
      hole: [],
      bet: 0,
      total: 0,
      folded: false,
      allIn: false,
      acted: false,
      inHand: false,
      show: false,
      said: "",
    })),
    street: null,
    board: [],
    deck: [],
    currentBet: 0,
    minRaise: 20,
    raiseOpen: true,
    toAct: -1,
    phase: "wait",
    log: [],
    result: null,
    potAward: 0,
    message: "准备发牌",
    rebuyBots: true,
    lastAggressor: -1,
  };
}

export function chipsInPlay(game) {
  return game.seats.reduce((sum, seat) => sum + seat.stack + seat.total, 0);
}

export function potSize(game) {
  return game.seats.reduce((sum, seat) => sum + seat.total, 0);
}

function pushLog(game, text) {
  game.log.push(text);
  if (game.log.length > 60) game.log.shift();
}

function shuffled() {
  const deck = Array.from({ length: 52 }, (_, id) => id);
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[swap]] = [deck[swap], deck[index]];
  }
  return deck;
}

function nextSeat(game, from, predicate) {
  for (let step = 1; step <= game.seats.length; step += 1) {
    const seat = game.seats[(from + step) % game.seats.length];
    if (predicate(seat)) return seat.seat;
  }
  return -1;
}

function livePlayers(game) {
  return game.seats.filter((seat) => seat.inHand && !seat.folded);
}

function canContinue(seat) {
  return seat.inHand && !seat.folded && !seat.allIn;
}

function needsAction(game, seat) {
  return canContinue(seat) && (!seat.acted || seat.bet < game.currentBet);
}

function draw(game) {
  return game.deck.pop();
}

function resetStreetBets(game) {
  game.seats.forEach((seat) => {
    seat.bet = 0;
    seat.acted = false;
    if (!seat.folded) seat.said = "";
  });
  game.currentBet = 0;
  game.minRaise = game.bbAmount;
  game.raiseOpen = true;
}

function pay(seat, amount) {
  const chips = Math.min(seat.stack, amount);
  seat.stack -= chips;
  seat.bet += chips;
  seat.total += chips;
  if (seat.stack === 0) seat.allIn = true;
  return chips;
}

function finishFold(game) {
  const winner = livePlayers(game)[0];
  const pot = potSize(game);
  winner.stack += pot;
  game.potAward = pot;
  game.seats.forEach((seat) => { seat.total = 0; });
  game.result = {
    type: "fold",
    winners: [{ seat: winner.seat, amount: pot, handName: "" }],
  };
  game.message = `${winner.name} 赢了`;
  game.phase = "showdown";
  game.toAct = -1;
  pushLog(game, game.message);
}

function orderFromButton(game, seats) {
  return [...seats].sort((a, b) => {
    const da = (a.seat - game.button + game.seats.length) % game.seats.length;
    const db = (b.seat - game.button + game.seats.length) % game.seats.length;
    return da - db;
  });
}

function buildPots(game) {
  const levels = [...new Set(game.seats.filter((seat) => seat.inHand && seat.total > 0).map((seat) => seat.total))].sort((a, b) => a - b);
  const pots = [];
  let previous = 0;
  levels.forEach((level) => {
    const slice = level - previous;
    const contributors = game.seats.filter((seat) => seat.inHand && seat.total >= level);
    const eligible = contributors.filter((seat) => !seat.folded);
    const amount = slice * contributors.length;
    if (amount > 0 && eligible.length) pots.push({ amount, eligible });
    previous = level;
  });
  return pots;
}

function showdown(game) {
  const pots = buildPots(game);
  const won = new Map();
  pots.forEach((pot) => {
    const scored = pot.eligible.map((seat) => ({
      seat,
      hand: bestHand([...seat.hole, ...game.board]),
    }));
    const best = scored.reduce((lead, item) => (!lead || compareScore(item.hand, lead.hand) > 0 ? item : lead), null);
    const winners = scored.filter((item) => compareScore(item.hand, best.hand) === 0);
    const ordered = orderFromButton(game, winners.map((item) => item.seat));
    const share = Math.floor(pot.amount / ordered.length);
    let extra = pot.amount % ordered.length;
    ordered.forEach((seat) => {
      const amount = share + (extra > 0 ? 1 : 0);
      if (extra > 0) extra -= 1;
      seat.stack += amount;
      won.set(seat.seat, (won.get(seat.seat) || 0) + amount);
    });
  });
  game.seats.forEach((seat) => {
    seat.show = seat.inHand && !seat.folded;
    seat.total = 0;
  });
  const winners = [...won.entries()].map(([seat, amount]) => ({
    seat,
    amount,
    handName: bestHand([...game.seats[seat].hole, ...game.board])?.name || "",
  }));
  game.potAward = winners.reduce((sum, item) => sum + item.amount, 0);
  game.result = { type: "showdown", winners };
  const names = winners.map((item) => game.seats[item.seat].name);
  game.message = names.length === 1 ? `${names[0]} 赢了` : `${names.join("、")} 赢了`;
  game.phase = "showdown";
  game.toAct = -1;
  pushLog(game, `摊牌：${game.message}`);
}

function dealBoard(game, count) {
  const cards = [];
  for (let index = 0; index < count; index += 1) cards.push(draw(game));
  game.board.push(...cards);
  pushLog(game, `${STREET_NAME[game.street]} ${cards.map(cardText).join(" ")}`);
}

function runOut(game) {
  const plan = game.board.length === 0
    ? [["flop", 3], ["turn", 1], ["river", 1]]
    : game.board.length === 3
      ? [["turn", 1], ["river", 1]]
      : [["river", 1]];
  plan.forEach(([street, count]) => {
    game.street = street;
    dealBoard(game, count);
  });
  showdown(game);
}

function openStreet(game) {
  const live = livePlayers(game);
  if (live.length <= 1) {
    finishFold(game);
    return;
  }
  const actors = live.filter((seat) => !seat.allIn);
  const streetIndex = STREETS.indexOf(game.street);
  if (game.street === "river" || actors.length <= 1) {
    if (game.board.length < 5) runOut(game);
    else showdown(game);
    return;
  }
  game.street = STREETS[streetIndex + 1];
  resetStreetBets(game);
  dealBoard(game, game.street === "flop" ? 3 : 1);
  game.toAct = nextSeat(game, game.button, (seat) => needsAction(game, seat));
  if (game.toAct < 0) showdown(game);
}

function roundComplete(game) {
  const actors = livePlayers(game).filter((seat) => !seat.allIn);
  if (livePlayers(game).length <= 1) return true;
  if (!actors.length) return true;
  return actors.every((seat) => seat.acted && seat.bet === game.currentBet);
}

function advance(game) {
  if (livePlayers(game).length <= 1) {
    finishFold(game);
    return;
  }
  if (roundComplete(game)) {
    openStreet(game);
    return;
  }
  game.toAct = nextSeat(game, game.toAct, (seat) => needsAction(game, seat));
  if (game.toAct < 0) openStreet(game);
}

export function legalActions(game, seatIndex = game.toAct) {
  const seat = game.seats[seatIndex];
  if (!seat || game.phase !== "betting" || seatIndex !== game.toAct) {
    return { callAmount: 0, canCheck: false, canFold: false, canRaise: false, minTo: 0, maxTo: 0 };
  }
  const callAmount = Math.min(seat.stack, Math.max(0, game.currentBet - seat.bet));
  const maxTo = seat.bet + seat.stack;
  const fullMin = game.currentBet + game.minRaise;
  const minTo = Math.min(maxTo, Math.max(fullMin, game.currentBet + 1));
  const locked = !game.raiseOpen && seat.acted;
  const canRaise = !locked && seat.stack > callAmount && maxTo > game.currentBet;
  return {
    callAmount,
    canCheck: callAmount === 0,
    canFold: callAmount > 0,
    canRaise,
    minTo: canRaise ? minTo : maxTo,
    maxTo,
  };
}

export function applyAction(game, seatIndex, action) {
  if (game.phase !== "betting" || seatIndex !== game.toAct) return false;
  const seat = game.seats[seatIndex];
  const legal = legalActions(game, seatIndex);
  if (action.type === "fold") {
    if (!legal.canFold) return false;
    seat.folded = true;
    seat.acted = true;
    seat.said = "弃牌";
    pushLog(game, `${seat.name} 弃牌`);
  } else if (action.type === "check") {
    if (!legal.canCheck) return false;
    seat.acted = true;
    seat.said = "过牌";
    pushLog(game, `${seat.name} 过牌`);
  } else if (action.type === "call") {
    const paid = pay(seat, legal.callAmount);
    seat.acted = true;
    seat.said = seat.allIn ? "全下" : `跟注 ${paid}`;
    pushLog(game, seat.allIn ? `${seat.name} 全下 ${paid}` : `${seat.name} 跟注 ${paid}`);
  } else if (action.type === "raise") {
    if (!legal.canRaise) return false;
    let target = Math.round(action.to);
    if (target >= legal.maxTo) target = legal.maxTo;
    else if (target < legal.minTo) target = legal.minTo;
    const opening = game.currentBet === 0;
    const increase = target - game.currentBet;
    const full = increase >= game.minRaise && target < legal.maxTo || increase >= game.minRaise;
    pay(seat, target - seat.bet);
    if (full && increase >= game.minRaise) {
      game.minRaise = increase;
      game.raiseOpen = true;
      game.seats.forEach((other) => {
        if (other !== seat && canContinue(other)) other.acted = false;
      });
    } else {
      game.raiseOpen = false;
    }
    game.currentBet = seat.bet;
    game.lastAggressor = seat.seat;
    seat.acted = true;
    seat.said = seat.allIn ? "全下" : `${opening ? "下注" : "加注"} ${seat.bet}`;
    pushLog(game, seat.allIn ? `${seat.name} 全下到 ${seat.bet}` : `${seat.name} 加注到 ${seat.bet}`);
  } else {
    return false;
  }
  advance(game);
  return true;
}

export function streetName(street) {
  return STREET_NAME[street] || "摊牌";
}

export function rebuyHuman(game) {
  const hero = game.seats[0];
  if (hero.stack > 0) return false;
  hero.stack = game.buyin;
  pushLog(game, `你重新买入 ${game.buyin}`);
  return true;
}

export function startHand(game, options = {}) {
  game.seats.forEach((seat) => {
    if (game.rebuyBots && !seat.human && seat.stack === 0) {
      seat.stack = game.buyin;
      pushLog(game, `${seat.name} 重新买入 ${game.buyin}`);
    }
  });
  const playing = game.seats.filter((seat) => seat.stack > 0);
  if (playing.length < 2) {
    game.phase = "over";
    game.message = "牌桌结束";
    return false;
  }
  if (game.seats[0].stack <= 0) {
    game.phase = "bust";
    game.message = "筹码输光了";
    game.toAct = -1;
    return false;
  }

  game.handNo += 1;
  game.lastAggressor = -1;
  game.board = [];
  game.result = null;
  game.potAward = 0;
  game.deck = options.deck ? options.deck.slice() : shuffled();
  game.seats.forEach((seat) => {
    seat.hole = [];
    seat.bet = 0;
    seat.total = 0;
    seat.folded = false;
    seat.allIn = false;
    seat.acted = false;
    seat.inHand = seat.stack > 0;
    seat.show = false;
    seat.said = "";
  });

  const seated = () => game.seats.filter((seat) => seat.inHand);
  game.button = nextSeat(game, options.button ?? game.button, (seat) => seat.inHand);
  const headsUp = seated().length === 2;
  const small = headsUp ? game.button : nextSeat(game, game.button, (seat) => seat.inHand);
  const big = nextSeat(game, small, (seat) => seat.inHand);
  pay(game.seats[small], game.sbAmount);
  pay(game.seats[big], game.bbAmount);
  game.seats[small].said = game.seats[small].allIn ? "全下" : "小盲";
  game.seats[big].said = game.seats[big].allIn ? "全下" : "大盲";
  game.currentBet = Math.max(...seated().map((seat) => seat.bet));
  game.minRaise = game.bbAmount;
  game.raiseOpen = true;

  for (let round = 0; round < 2; round += 1) {
    let cursor = game.button;
    for (let count = 0; count < seated().length; count += 1) {
      cursor = nextSeat(game, cursor, (seat) => seat.inHand);
      game.seats[cursor].hole.push(draw(game));
    }
  }

  game.street = "preflop";
  game.phase = "betting";
  game.toAct = nextSeat(game, big, (seat) => needsAction(game, seat));
  game.message = `第 ${game.handNo} 手 · ${STREET_NAME.preflop}`;
  pushLog(game, `—— 第 ${game.handNo} 手 · 盲注 ${game.sbAmount}/${game.bbAmount} ——`);
  if (game.toAct < 0) openStreet(game);
  return true;
}
