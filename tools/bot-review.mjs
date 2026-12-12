import { chooseAction } from "../js/ai.js";
import { applyAction, chipsInPlay, createGame, legalActions, startHand } from "../js/engine.js";

const HANDS = Number(process.env.HANDS) || 300;
const game = createGame();
game.rebuyBots = false;
game.seats[0].human = false;
game.seats[0].style = "balanced";

function roleOf(seatIndex) {
  const fromButton = (seatIndex - game.button + 6) % 6;
  return ["btn", "sb", "bb", "utg", "hj", "co"][fromButton];
}

const names = game.seats.map((seat) => seat.name);
const blank = () => ({
  hands: 0, won: 0, net: 0, rebuys: 0,
  vpip: 0, pfr: 0, three: 0, facedRaise: 0, foldToRaise: 0, callRaise: 0,
  sawFlop: 0, sawShowdown: 0, wonShowdown: 0,
  cbetChance: 0, cbet: 0, facedCbet: 0, foldToCbet: 0,
  postFaced: 0, postFold: 0, postCall: 0, postRaise: 0,
  short: 0, shortShove: 0, shortFold: 0, shortCall: 0,
  openChance: 0, open: 0,
  bbChance: 0, bbFold: 0, bbCall: 0, bbRaise: 0,
});
const stats = Object.fromEntries(names.map((name) => [name, blank()]));
const posOpen = {};
const hands = [];

for (let n = 0; n < HANDS; n += 1) {
  for (const seat of game.seats) {
    if (seat.stack === 0) {
      seat.stack = game.buyin;
      stats[seat.name].rebuys += 1;
      stats[seat.name].net -= game.buyin;
    }
  }
  const before = Object.fromEntries(game.seats.map((seat) => [seat.name, seat.stack]));
  if (!startHand(game)) break;
  const actions = [];
  const preflopRaise = { last: -1 };
  let guard = 0;
  while (game.phase === "betting") {
    const actor = game.toAct;
    const seat = game.seats[actor];
    const legal = legalActions(game, actor);
    const street = game.street;
    const spot = roleOf(actor);
    const facing = street === "preflop" && game.currentBet > game.bbAmount;
    const unopened = street === "preflop" && game.currentBet === game.bbAmount && seat.bet < game.currentBet;
    const short = seat.stack <= game.bbAmount * 12;
    const decision = chooseAction(game, actor);
    const ok = applyAction(game, actor, decision);
    if (!ok) throw new Error(`动作被拒绝 ${seat.name} ${JSON.stringify(decision)}`);
    const said = game.log[game.log.length - 1];
    if (!said.includes("翻牌 ") && !said.includes("转牌 ") && !said.includes("河牌 ") && !said.startsWith("——")) {
      actions.push({ name: seat.name, street, spot, said, type: decision.type });
    }
    const row = stats[seat.name];
    if (street === "preflop") {
      if (unopened && spot !== "bb") {
        row.openChance += 1;
        const key = `${seat.name}:${spot}`;
        posOpen[key] = posOpen[key] || { chance: 0, open: 0 };
        posOpen[key].chance += 1;
        if (decision.type === "raise") {
          row.open += 1;
          posOpen[key].open += 1;
        }
      }
      if (decision.type === "raise" || decision.type === "call") row.vpip += 1;
      if (decision.type === "raise") row.pfr += 1;
      if (facing) {
        row.facedRaise += 1;
        if (decision.type === "fold") row.foldToRaise += 1;
        else if (decision.type === "call") row.callRaise += 1;
        else if (decision.type === "raise") row.three += 1;
      }
      if (spot === "bb" && facing) {
        row.bbChance += 1;
        if (decision.type === "fold") row.bbFold += 1;
        else if (decision.type === "call") row.bbCall += 1;
        else if (decision.type === "raise") row.bbRaise += 1;
      }
      if (decision.type === "raise") preflopRaise.last = actor;
    } else if (legal.callAmount > 0) {
      row.postFaced += 1;
      if (decision.type === "fold") row.postFold += 1;
      else if (decision.type === "call") row.postCall += 1;
      else if (decision.type === "raise") row.postRaise += 1;
    }
    if (short) {
      row.short += 1;
      if (decision.type === "raise" && seat.allIn) row.shortShove += 1;
      else if (decision.type === "fold") row.shortFold += 1;
      else if (decision.type === "call") row.shortCall += 1;
    }
    if (++guard > 80) throw new Error("一手牌行动过多");
  }
  const pot = game.potAward;
  const winnerNames = new Set((game.result?.winners || []).map((item) => game.seats[item.seat].name));
  const sawFlop = new Set(actions.filter((item) => item.street === "flop").map((item) => item.name));
  const flopAggressor = preflopRaise.last;
  if (flopAggressor >= 0 && sawFlop.has(game.seats[flopAggressor].name)) {
    const flopActs = actions.filter((item) => item.street === "flop");
    const first = flopActs.find((item) => item.name === game.seats[flopAggressor].name);
    const othersBefore = flopActs.findIndex((item) => item.name === game.seats[flopAggressor].name);
    const betBefore = flopActs.slice(0, Math.max(0, othersBefore)).some((item) => item.type === "raise");
    if (first && !betBefore && sawFlop.size === 2) {
      stats[first.name].cbetChance += 1;
      if (first.type === "raise") {
        stats[first.name].cbet += 1;
        const reply = flopActs.slice(othersBefore + 1).find((item) => item.type === "fold" || item.type === "call" || item.type === "raise");
        if (reply) {
          stats[reply.name].facedCbet += 1;
          if (reply.type === "fold") stats[reply.name].foldToCbet += 1;
        }
      }
    }
  }
  for (const seat of game.seats) {
    const row = stats[seat.name];
    row.hands += 1;
    row.net += seat.stack - before[seat.name];
    if (winnerNames.has(seat.name)) row.won += 1;
    if (sawFlop.has(seat.name)) row.sawFlop += 1;
    if (game.result?.type === "showdown" && !seat.folded && seat.hole.length === 2) {
      row.sawShowdown += 1;
      if (winnerNames.has(seat.name)) row.wonShowdown += 1;
    }
  }
  const deltas = Object.fromEntries(game.seats.map((seat) => [seat.name, seat.stack - before[seat.name]]));
  hands.push({
    n: game.handNo,
    pot,
    type: game.result?.type,
    winners: [...winnerNames],
    message: game.message,
    actions: actions.map((item) => item.said),
    deltas,
  });
  const bankroll = 12000 + names.reduce((sum, name) => sum + stats[name].rebuys, 0) * game.buyin;
  if (chipsInPlay(game) !== bankroll) throw new Error(`筹码不守恒 ${chipsInPlay(game)} vs ${bankroll}`);
}

const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const line = (name) => {
  const s = stats[name];
  return {
    name,
    hands: s.hands,
    wonPct: pct(s.won, s.hands),
    net: s.net,
    netAfterRebuy: s.net,
    rebuys: s.rebuys,
    vpip: pct(s.vpip, s.hands),
    pfr: pct(s.pfr, s.hands),
    three: pct(s.three, s.facedRaise),
    foldToRaise: pct(s.foldToRaise, s.facedRaise),
    callRaise: pct(s.callRaise, s.facedRaise),
    facedRaise: s.facedRaise,
    bbFold: pct(s.bbFold, s.bbChance),
    bbCall: pct(s.bbCall, s.bbChance),
    bbRaise: pct(s.bbRaise, s.bbChance),
    bbChance: s.bbChance,
    open: pct(s.open, s.openChance),
    sawFlop: pct(s.sawFlop, s.hands),
    wtsd: pct(s.sawShowdown, s.sawFlop),
    wsd: pct(s.wonShowdown, s.sawShowdown),
    showdowns: s.sawShowdown,
    cbet: pct(s.cbet, s.cbetChance),
    cbetChance: s.cbetChance,
    foldToCbet: pct(s.foldToCbet, s.facedCbet),
    facedCbet: s.facedCbet,
    postFold: pct(s.postFold, s.postFaced),
    postCall: pct(s.postCall, s.postFaced),
    postRaise: pct(s.postRaise, s.postFaced),
    postFaced: s.postFaced,
    short: s.short,
    shortShove: s.shortShove,
    shortFold: s.shortFold,
    shortCall: s.shortCall,
  };
};

const big = [...hands].sort((a, b) => b.pot - a.pot).slice(0, 8);
const summary = {
  hands: hands.length,
  blinds: `${game.sbAmount}/${game.bbAmount}`,
  buyin: game.buyin,
  players: names.map(line),
  posOpen,
  big,
  stacks: Object.fromEntries(game.seats.map((seat) => [seat.name, seat.stack])),
};
console.log(JSON.stringify(summary, null, 2));