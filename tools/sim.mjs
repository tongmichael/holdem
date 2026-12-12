import { bestHand, compareScore, evaluate5 } from "../js/eval.js";
import { applyAction, chipsInPlay, createGame, legalActions, startHand } from "../js/engine.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function card(rank, suit) {
  return rank * 4 + suit;
}

const royal = evaluate5([card(12, 3), card(11, 3), card(10, 3), card(9, 3), card(8, 3)]);
const wheel = evaluate5([card(12, 0), card(3, 1), card(2, 2), card(1, 3), card(0, 0)]);
const sixHigh = evaluate5([card(4, 0), card(3, 1), card(2, 2), card(1, 3), card(0, 0)]);
assert(royal.name === "皇家同花顺", royal.name);
assert(wheel.name === "顺子，5高", wheel.name);
assert(compareScore(sixHigh, wheel) > 0, "六高顺子应大于轮子");
assert(compareScore(evaluate5([card(12, 0), card(12, 1), card(12, 2), card(9, 0), card(4, 1)]), evaluate5([card(8, 0), card(8, 1), card(8, 2), card(8, 3), card(3, 1)])) < 0, "四条大于三条");

const seven = bestHand([card(12, 0), card(12, 1), card(12, 2), card(0, 0), card(1, 1), card(2, 2), card(3, 3)]);
assert(seven.name.startsWith("顺子"), seven.name);

function playRandom(game) {
  let guard = 0;
  while (game.phase === "betting") {
    const legal = legalActions(game);
    const roll = Math.random();
    let action;
    if (legal.canFold && roll < 0.25) action = { type: "fold" };
    else if (legal.canCheck && roll < 0.55) action = { type: "check" };
    else if (legal.canRaise && roll < 0.8) action = { type: "raise", to: roll < 0.7 ? legal.minTo : legal.maxTo };
    else if (legal.canCheck) action = { type: "check" };
    else action = { type: "call" };
    const before = game.toAct;
    assert(applyAction(game, before, action), "动作被拒绝");
    assert(game.seats.every((seat) => seat.stack >= 0), "出现负筹码");
    if (++guard > 80) throw new Error("一手牌行动过多");
  }
}

const bankroll = 12000;
for (let hand = 0; hand < 240; hand += 1) {
  const game = createGame();
  game.rebuyBots = false;
  const started = startHand(game);
  if (!started) continue;
  const opening = chipsInPlay(game);
  assert(opening === bankroll, `开局筹码 ${opening}`);
  playRandom(game);
  assert(game.phase === "showdown", game.phase);
  assert(chipsInPlay(game) === bankroll, `结算后筹码 ${chipsInPlay(game)}`);
  assert(game.board.length === 5 || game.result.type === "fold", "未发完公共牌");
}

const foldGame = createGame();
foldGame.rebuyBots = false;
startHand(foldGame);
const blindPot = foldGame.seats.reduce((sum, seat) => sum + seat.total, 0);
while (foldGame.phase === "betting") {
  const legal = legalActions(foldGame);
  applyAction(foldGame, foldGame.toAct, { type: legal.canFold ? "fold" : "check" });
}
assert(foldGame.result.type === "fold", "应在翻牌前结束");
assert(chipsInPlay(foldGame) === bankroll, "弃牌后筹码不守恒");
assert(foldGame.result.winners[0].amount === blindPot, "赢家应拿走盲注");

const side = createGame();
side.rebuyBots = false;
side.seats.forEach((seat, index) => {
  seat.stack = [100, 40, 100, 0, 0, 0][index];
});
side.button = 2;
const deal = [48, 44, 40, 49, 45, 41, 0, 5, 10, 15, 20];
startHand(side, { deck: [...deal].reverse() });
assert(side.seats[0].hole.join() === "40,41", `座位0底牌 ${side.seats[0].hole}`);
assert(side.seats[1].hole.join() === "48,49", `座位1底牌 ${side.seats[1].hole}`);
while (side.phase === "betting") {
  const actor = side.toAct;
  const legal = legalActions(side);
  if (actor === 0 && legal.canRaise) applyAction(side, actor, { type: "raise", to: legal.maxTo });
  else applyAction(side, actor, { type: legal.canCheck ? "check" : "call" });
}
assert(side.board.join() === "0,5,10,15,20", `公共牌 ${side.board}`);
assert(side.seats[1].stack === 120, `短码赢家筹码 ${side.seats[1].stack}`);
assert(side.seats[2].stack === 120, `边池赢家筹码 ${side.seats[2].stack}`);
assert(side.seats[0].stack === 0, `输家筹码 ${side.seats[0].stack}`);
assert(chipsInPlay(side) === 240, "边池筹码不守恒");

console.log("holdem ok");
