import { bestHand, compareScore, rankOf, suitOf } from "./eval.js";
import { legalActions, potSize } from "./engine.js";

// 每人固定性格；难度只缩放决策质量（初级更保守，高级更接近主流防守/3-bet/弃牌纪律）。
const STYLE = {
  tight: { open: 8, call: 6, three: 4, bluff: 0.08, aggr: 0.82, cbet: 0.62 },
  loose: { open: -8, call: -6, three: -2, bluff: 0.16, aggr: 1.05, cbet: 0.7 },
  station: { open: 2, call: -10, three: 10, bluff: 0.02, aggr: 0.45, cbet: 0.28 },
  aggressive: { open: -4, call: -2, three: -8, bluff: 0.22, aggr: 1.28, cbet: 0.78 },
  balanced: { open: 0, call: 0, three: 0, bluff: 0.12, aggr: 1, cbet: 0.68 },
};

const OPEN_PCT = { utg: 0.17, hj: 0.23, co: 0.28, btn: 0.45, sb: 0.38, bb: 0.14 };
const LOOSE = { tight: 0.65, loose: 1.55, station: 0.9, aggressive: 1.3, balanced: 1 };

const DIFFICULTY = {
  easy: {
    openMul: 0.72,
    defendMul: 0.7,
    bluffMul: 0.35,
    aggrMul: 0.72,
    threeMul: 0.55,
    callMul: 0.9,
    pressureDisc: 0.2,
    stickyTier: 5,
    multiwayCbet: 0,
    shortBb: 10,
    defendPriceBb: 0.12,
    defendPriceElse: 0.08,
  },
  medium: {
    openMul: 1,
    defendMul: 1,
    bluffMul: 1,
    aggrMul: 1,
    threeMul: 1,
    callMul: 1,
    pressureDisc: 0.12,
    stickyTier: 4,
    multiwayCbet: 0,
    shortBb: 12,
    defendPriceBb: 0.16,
    defendPriceElse: 0.1,
  },
  hard: {
    openMul: 1.05,
    defendMul: 1.55,
    bluffMul: 1.2,
    aggrMul: 1.08,
    threeMul: 1.7,
    callMul: 0.82,
    pressureDisc: 0.24,
    stickyTier: 6,
    multiwayCbet: 0.28,
    shortBb: 20,
    defendPriceBb: 0.28,
    defendPriceElse: 0.16,
  },
};

const HAND_PCT = new Map();
{
  const classes = [];
  for (let high = 0; high <= 12; high += 1) {
    classes.push([high, high, 0]);
    for (let low = 0; low < high; low += 1) {
      classes.push([high, low, 1]);
      classes.push([high, low, 0]);
    }
  }
  classes.sort((a, b) => power([b[0] * 4, b[1] * 4 + (b[2] ? 0 : 1)]) - power([a[0] * 4, a[1] * 4 + (a[2] ? 0 : 1)]));
  classes.forEach((item, index) => {
    HAND_PCT.set(item.join(":"), (index + 0.5) / classes.length);
  });
}

function handPct(hole) {
  const high = Math.max(rankOf(hole[0]), rankOf(hole[1]));
  const low = Math.min(rankOf(hole[0]), rankOf(hole[1]));
  const suited = high !== low && suitOf(hole[0]) === suitOf(hole[1]) ? 1 : 0;
  return HAND_PCT.get(`${high}:${low}:${suited}`) ?? 0.5;
}

function power(hole) {
  const high = Math.max(rankOf(hole[0]), rankOf(hole[1]));
  const low = Math.min(rankOf(hole[0]), rankOf(hole[1]));
  const suited = suitOf(hole[0]) === suitOf(hole[1]);
  const gap = high - low;
  if (high === low) return 42 + high * 4.2;
  let score = high * 3.6 + low * 1.15;
  if (suited) score += 8;
  if (gap === 1) score += 6;
  else if (gap === 2) score += 3;
  else if (gap >= 5) score -= 8;
  if (high === 12) score += 7;
  if (high >= 10 && low >= 10) score += 4;
  return score;
}

function role(game, seatIndex) {
  const fromButton = (seatIndex - game.button + game.seats.length) % game.seats.length;
  return ["btn", "sb", "bb", "utg", "hj", "co"][fromButton] || "utg";
}

function liveCount(game) {
  return game.seats.filter((seat) => seat.inHand && !seat.folded).length;
}

function levelOf(game) {
  return DIFFICULTY[game.difficulty] || DIFFICULTY.medium;
}

function texture(board) {
  const suits = [0, 0, 0, 0];
  const ranks = board.map(rankOf).sort((a, b) => a - b);
  board.forEach((card) => { suits[suitOf(card)] += 1; });
  let links = 0;
  for (let index = 1; index < ranks.length; index += 1) {
    if (ranks[index] - ranks[index - 1] <= 2) links += 1;
  }
  const flushy = Math.max(...suits) >= 3;
  const paired = new Set(ranks).size < ranks.length;
  return { flushy, paired, straighty: links >= 2, dry: !flushy && !paired && links < 2 };
}

function madeTier(hole, board) {
  const best = bestHand([...hole, ...board]);
  if (!best) return 0;
  if (best.cat >= 6) return 8;
  if (best.cat === 5) return 7;
  if (best.cat === 4) return 6;
  if (best.cat === 3) return 5;
  if (best.cat === 2) return 4;
  if (best.cat < 1) return 0;
  const high = Math.max(rankOf(hole[0]), rankOf(hole[1]));
  const low = Math.min(rankOf(hole[0]), rankOf(hole[1]));
  const boardRanks = board.map(rankOf).sort((a, b) => b - a);
  const top = boardRanks[0];
  const second = boardRanks[1];
  const usesHole = hole.some((card) => rankOf(card) === top) || (high === low && boardRanks.includes(high));
  if (!usesHole && high !== low) return 0;
  if (high === low && high > top) return 3;
  if (high === top || low === top) return 3;
  if (second !== undefined && (high === second || low === second)) return 2;
  return 1;
}

function drawOuts(hole, board) {
  if (board.length < 3 || board.length > 4) return 0;
  const used = new Set([...hole, ...board]);
  const now = bestHand([...hole, ...board]);
  let outs = 0;
  for (let id = 0; id < 52; id += 1) {
    if (used.has(id)) continue;
    const next = bestHand([...hole, ...board, id]);
    if (next && now && next.cat >= 4 && next.cat > now.cat) outs += 1;
  }
  return outs;
}

function equity(hole, board, rivals) {
  const used = new Uint8Array(52);
  hole.forEach((id) => { used[id] = 1; });
  board.forEach((id) => { used[id] = 1; });
  const deck = [];
  for (let id = 0; id < 52; id += 1) if (!used[id]) deck.push(id);
  const missing = 5 - board.length;
  const need = missing + rivals * 2;
  if (rivals < 1 || need > deck.length) return 0.5;
  const samples = rivals >= 4 ? 40 : 64;
  let share = 0;
  for (let sample = 0; sample < samples; sample += 1) {
    for (let index = 0; index < need; index += 1) {
      const swap = index + Math.floor(Math.random() * (deck.length - index));
      const card = deck[index];
      deck[index] = deck[swap];
      deck[swap] = card;
    }
    const full = missing ? board.concat(deck.slice(0, missing)) : board;
    const mine = bestHand(hole.concat(full));
    let lost = false;
    let tied = false;
    for (let rival = 0; rival < rivals; rival += 1) {
      const start = missing + rival * 2;
      const opp = bestHand([deck[start], deck[start + 1]].concat(full));
      const cmp = compareScore(mine, opp);
      if (cmp < 0) {
        lost = true;
        break;
      }
      if (cmp === 0) tied = true;
    }
    if (!lost) share += tied ? 0.5 : 1;
  }
  return share / samples;
}

function raiseTo(legal, target) {
  const to = Math.round(target);
  return { type: "raise", to: Math.max(legal.minTo, Math.min(legal.maxTo, to)) };
}

function betSize(game, seat, legal, fraction) {
  const pot = potSize(game) + legal.callAmount;
  const grow = Math.max(game.bbAmount * 2, Math.round(pot * fraction));
  return raiseTo(legal, Math.max(seat.bet, game.currentBet) + grow);
}

function giveUp(legal) {
  return legal.canFold ? { type: "fold" } : { type: "call" };
}

function suitedAceBluff(hole) {
  const high = Math.max(rankOf(hole[0]), rankOf(hole[1]));
  const low = Math.min(rankOf(hole[0]), rankOf(hole[1]));
  return high !== low && suitOf(hole[0]) === suitOf(hole[1]) && high === 12 && low <= 4;
}

function connectorBluff(hole) {
  const high = Math.max(rankOf(hole[0]), rankOf(hole[1]));
  const low = Math.min(rankOf(hole[0]), rankOf(hole[1]));
  const suited = suitOf(hole[0]) === suitOf(hole[1]);
  return suited && high - low === 1 && high >= 8 && high <= 11;
}

function preflop(game, seat, legal, style, level) {
  const pct = handPct(seat.hole);
  const spot = role(game, seat.seat);
  const facing = game.currentBet > game.bbAmount;
  const price = legal.callAmount / Math.max(1, seat.stack + legal.callAmount);
  const loose = LOOSE[seat.style] || 1;
  const openPct = (OPEN_PCT[spot] || 0.2) * loose * level.openMul;
  const short = seat.stack <= game.bbAmount * level.shortBb;
  const bluff = style.bluff * level.bluffMul;
  const aggr = style.aggr * level.aggrMul;

  if (pct <= 0.025 && legal.canRaise && price < 0.5) {
    return short ? raiseTo(legal, legal.maxTo) : raiseTo(legal, Math.max(legal.minTo, (game.currentBet || game.bbAmount) * 3));
  }
  if (short && legal.canRaise && pct <= openPct * 1.45 && price < 0.22) return raiseTo(legal, legal.maxTo);
  if (!facing && legal.canCheck) {
    if (legal.canRaise && pct <= Math.min(0.18, openPct) && Math.random() < 0.7 * aggr) {
      return raiseTo(legal, game.bbAmount * 3);
    }
    return { type: "check" };
  }
  if (!facing) {
    if (legal.canRaise && pct <= openPct) {
      const sized = game.bbAmount * (spot === "btn" || spot === "co" ? 2.5 : 3);
      return raiseTo(legal, sized);
    }
    if (seat.style === "station" && pct <= openPct * 1.8 && price < 0.05) return { type: "call" };
    return giveUp(legal);
  }
  if (price > 0.38 && pct > 0.035) return giveUp(legal);
  const threeCut = 0.06 * aggr * level.threeMul;
  if (legal.canRaise && pct <= threeCut && price < 0.3) {
    const size = short || game.currentBet >= game.bbAmount * 8 ? legal.maxTo : Math.max(legal.minTo, game.currentBet * 2.6);
    return raiseTo(legal, size);
  }
  if (legal.canRaise && (suitedAceBluff(seat.hole) || (level.threeMul >= 1.4 && connectorBluff(seat.hole)))
    && bluff >= 0.08 && price < 0.14 && Math.random() < bluff) {
    return raiseTo(legal, Math.max(legal.minTo, game.currentBet * 2.8));
  }
  const defend = (spot === "bb" ? 0.34 : 0.15) * level.defendMul;
  const callWidth = seat.style === "station" ? 1.7 : seat.style === "tight" ? 0.7 : 1;
  const priceCap = spot === "bb" ? level.defendPriceBb : level.defendPriceElse;
  if (pct <= defend * callWidth * loose && price < priceCap) return { type: "call" };
  return giveUp(legal);
}

function postflop(game, seat, legal, style, level) {
  const rivals = Math.max(1, liveCount(game) - 1);
  const tier = madeTier(seat.hole, game.board);
  const eq = equity(seat.hole, game.board, rivals);
  const outs = drawOuts(seat.hole, game.board);
  const pot = potSize(game);
  const odds = legal.callAmount <= 0 ? 0 : legal.callAmount / (pot + legal.callAmount);
  const price = legal.callAmount / Math.max(1, seat.stack + legal.callAmount);
  const pressure = pot > 0 ? legal.callAmount / pot : 0;
  const eqAdj = eq * (1 - level.pressureDisc * Math.min(1, pressure));
  const boardTone = texture(game.board);
  const headsUp = rivals === 1;
  const nutted = tier >= 6;
  const value = tier >= 3 && eq >= 0.42;
  const drawing = outs >= 8;
  const lead = game.lastAggressor === seat.seat;
  const bluff = style.bluff * level.bluffMul;
  const aggr = style.aggr * level.aggrMul;
  const sticky = level.stickyTier;
  const callBias = 1 + (style.call / 20) * level.callMul;

  if (legal.canCheck) {
    const cbetChance = (boardTone.dry ? 0.78 : 0.48) * style.cbet * (headsUp ? 1 : level.multiwayCbet);
    const cbet = lead && (headsUp || level.multiwayCbet > 0)
      && (value || nutted || drawing || Math.random() < cbetChance);
    const stab = !lead && headsUp && boardTone.dry && (tier >= 2 || Math.random() < bluff);
    const thick = tier >= 3 && Math.random() < (aggr < 0.6 ? 0.72 : 0.96);
    if (legal.canRaise && (nutted || thick || cbet || stab)) {
      const fraction = nutted ? 0.9 : value ? (boardTone.flushy || boardTone.straighty ? 0.75 : 0.55) : boardTone.dry ? 0.33 : 0.6;
      return betSize(game, seat, legal, fraction * aggr);
    }
    return { type: "check" };
  }

  if (nutted && legal.canRaise && headsUp) return betSize(game, seat, legal, 1);
  if (drawing && odds < 0.38 && price < 0.35) {
    if (legal.canRaise && headsUp && Math.random() < bluff) return betSize(game, seat, legal, 0.66);
    return { type: "call" };
  }
  if (price > 0.45 && tier < sticky && eqAdj < 0.55) return giveUp(legal);
  if (eqAdj + 0.02 < odds * callBias && tier < sticky) return giveUp(legal);
  if (tier >= 4 && tier < sticky && pressure > 0.55 && eqAdj < 0.48) return giveUp(legal);
  if (legal.canRaise && headsUp && (tier >= 5 || (value && eq > 0.62 && aggr >= 1) || (drawing && Math.random() < bluff))) {
    return betSize(game, seat, legal, tier >= 6 ? 1 : 0.75);
  }
  if (eq >= odds || drawing && odds < 0.38 || tier >= sticky) return { type: "call" };
  if (tier >= 4 && eqAdj + 0.05 >= odds) return { type: "call" };
  return giveUp(legal);
}

export function chooseAction(game, seatIndex) {
  const seat = game.seats[seatIndex];
  const legal = legalActions(game, seatIndex);
  const style = STYLE[seat.style] || STYLE.balanced;
  const level = levelOf(game);
  if (!seat.hole || seat.hole.length < 2) return legal.canCheck ? { type: "check" } : { type: "fold" };
  if (game.board.length >= 3) return postflop(game, seat, legal, style, level);
  return preflop(game, seat, legal, style, level);
}
