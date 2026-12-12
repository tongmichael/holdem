import { chooseAction } from "../js/ai.js";
import { createGame, startHand } from "../js/engine.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function card(rank, suit) {
  return rank * 4 + suit;
}

function setup() {
  const game = createGame();
  game.phase = "betting";
  game.toAct = 1;
  game.currentBet = 20;
  game.minRaise = 20;
  game.raiseOpen = true;
  game.board = [];
  game.seats.forEach((seat) => {
    seat.inHand = true;
    seat.stack = 2000;
    seat.bet = 0;
    seat.total = 0;
    seat.folded = false;
    seat.allIn = false;
    seat.acted = false;
    seat.hole = [card(8, 0), card(3, 1)];
  });
  game.seats[2].bet = 20;
  game.seats[2].total = 20;
  game.seats[3].bet = 10;
  game.seats[3].total = 10;
  return game;
}

function tally(game, times = 24) {
  const counts = {};
  for (let index = 0; index < times; index += 1) {
    const action = chooseAction(game, game.toAct);
    counts[action.type] = (counts[action.type] || 0) + 1;
  }
  return counts;
}

const premiums = setup();
premiums.seats[1].hole = [card(12, 0), card(12, 1)];
premiums.seats[1].style = "balanced";
const aa = tally(premiums);
assert((aa.raise || 0) === 24, `AA 应该加注，实际 ${JSON.stringify(aa)}`);

const trash = setup();
trash.currentBet = 80;
trash.minRaise = 60;
trash.seats[4].bet = 80;
trash.seats[4].total = 80;
trash.seats[1].hole = [card(5, 0), card(0, 1)];
trash.seats[1].style = "balanced";
const off = tally(trash);
assert((off.fold || 0) === 24, `72o 面对加注应该弃牌，实际 ${JSON.stringify(off)}`);

const value = setup();
value.currentBet = 0;
value.board = [card(12, 0), card(5, 1), card(0, 2)];
value.seats[1].hole = [card(12, 3), card(11, 1)];
value.seats[1].style = "balanced";
value.seats.forEach((seat) => { seat.bet = 0; });
const bet = tally(value);
assert((bet.raise || 0) >= 20, `顶对应该下注，实际 ${JSON.stringify(bet)}`);

const air = setup();
air.currentBet = 100;
air.minRaise = 80;
air.board = [card(12, 0), card(11, 1), card(10, 2)];
air.seats[1].hole = [card(5, 0), card(0, 1)];
air.seats[1].bet = 0;
air.seats[4].bet = 100;
air.seats[4].total = 100;
air.seats[2].total = 40;
const giveUp = tally(air);
assert((giveUp.fold || 0) === 24, `空气牌面对大注应该弃牌，实际 ${JSON.stringify(giveUp)}`);

const draw = setup();
draw.currentBet = 20;
draw.board = [card(10, 2), card(7, 2), card(0, 0)];
draw.seats[1].hole = [card(12, 2), card(11, 2)];
draw.seats[1].bet = 0;
draw.seats[4].bet = 20;
draw.seats[4].total = 60;
draw.seats[2].total = 40;
const chase = tally(draw);
assert((chase.fold || 0) <= 4, `同花听牌不该轻易弃牌，实际 ${JSON.stringify(chase)}`);

const bust = createGame();
bust.rebuyBots = false;
bust.seats[0].stack = 0;
assert(startHand(bust) === false && bust.phase === "bust", "输光后应停在选择阶段");

console.log("ai ok");
