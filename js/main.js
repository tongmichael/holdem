import { chooseAction } from "./ai.js";
import { applyAction, createGame, legalActions, rebuyHuman, startHand } from "./engine.js";
import { bindChrome, dealWait, render, resetView } from "./ui.js";

const settings = { buyin: 2000, difficulty: "medium" };
let game = createGame(settings);
const seen = { hand: -1, board: -1 };
let speed = 700;
let timer = 0;
let playing = false;
const autoBots = new URLSearchParams(location.search).has("auto");

const intro = document.getElementById("intro");
const introVideo = document.getElementById("introVideo");
const lobby = document.getElementById("lobby");

function syncSettingsFromLobby() {
  const buyin = document.querySelector('input[name="buyin"]:checked');
  const difficulty = document.querySelector('input[name="difficulty"]:checked');
  settings.buyin = Number(buyin?.value || 2000);
  settings.difficulty = difficulty?.value || "medium";
}

function replaceGame() {
  const fresh = createGame(settings);
  Object.assign(game, fresh);
  game.seats = fresh.seats;
  game.log = fresh.log;
  game.buyin = fresh.buyin;
  game.difficulty = fresh.difficulty;
  if (autoBots) {
    game.seats[0].human = false;
    game.seats[0].style = "balanced";
  }
  seen.hand = -1;
  seen.board = -1;
  resetView();
}

function begin() {
  playing = true;
  startHand(game);
  tick();
}

function act(seat, action) {
  const ok = applyAction(game, seat, action);
  if (ok) return;
  const legal = legalActions(game, seat);
  if (legal.canCheck) applyAction(game, seat, { type: "check" });
  else if (legal.canFold) applyAction(game, seat, { type: "fold" });
  else applyAction(game, seat, { type: "call" });
}

const handlers = {
  onAction(action) {
    if (!playing) return;
    act(0, action);
    tick();
  },
  onRebuy() {
    rebuyHuman(game);
    begin();
  },
};

function tick(skipWait = false) {
  clearTimeout(timer);
  if (!playing) return;
  const wait = skipWait ? 0 : dealWait(game, seen);
  const heroTurn = game.phase === "betting" && game.toAct === 0;
  render(game, handlers, { actions: heroTurn && wait === 0 });
  if (wait > 0) {
    timer = setTimeout(() => tick(true), wait);
    return;
  }
  const actor = game.seats[game.toAct];
  if (game.phase === "betting" && actor && !actor.human) {
    timer = setTimeout(() => {
      act(actor.seat, chooseAction(game, actor.seat));
      tick();
    }, speed);
  } else if (game.phase === "showdown") {
    timer = setTimeout(begin, 2900);
  }
}

function showLobby() {
  clearTimeout(timer);
  playing = false;
  intro.hidden = true;
  lobby.hidden = false;
  introVideo.pause();
  document.querySelector(`input[name="buyin"][value="${settings.buyin}"]`)?.click();
  document.querySelector(`input[name="difficulty"][value="${settings.difficulty}"]`)?.click();
}

function startFromLobby() {
  syncSettingsFromLobby();
  lobby.hidden = true;
  replaceGame();
  begin();
}

function finishIntro() {
  if (intro.hidden) return;
  intro.hidden = true;
  introVideo.pause();
  showLobby();
}

function restart() {
  clearTimeout(timer);
  playing = false;
  showLobby();
}

bindChrome({
  onSpeed(value) { speed = value; },
  onNew: restart,
});

document.getElementById("rebuyBtn").onclick = () => {
  rebuyHuman(game);
  begin();
};
document.getElementById("restartBtn").onclick = restart;
document.getElementById("introSkip").onclick = finishIntro;
document.getElementById("lobbyStart").onclick = startFromLobby;
introVideo.addEventListener("ended", finishIntro);
introVideo.addEventListener("error", finishIntro);
setTimeout(() => {
  if (!intro.hidden) finishIntro();
}, 7500);

window.addEventListener("keydown", (event) => {
  if (event.target.matches("input, select")) return;
  if (!playing || game.phase !== "betting" || game.toAct !== 0) return;
  const key = event.key.toLowerCase();
  const legal = legalActions(game, 0);
  if (key === "f" && legal.canFold) act(0, { type: "fold" });
  else if (key === "c" && legal.canCheck) act(0, { type: "check" });
  else if ((key === "c" || key === " ") && !legal.canCheck) act(0, { type: "call" });
  else if (key === "r" && legal.canRaise) act(0, { type: "raise", to: legal.minTo });
  else if (key === "a" && legal.canRaise) act(0, { type: "raise", to: legal.maxTo });
  else return;
  event.preventDefault();
  tick();
});

introVideo.play().catch(() => {});

window.__holdem = {
  get game() { return game; },
  get playing() { return playing; },
  settings,
  chooseAction,
  applyAction,
  legalActions,
  startHand,
  finishIntro,
  showLobby,
  startFromLobby,
  begin,
  replaceGame,
  act,
  setSpeed(value) { speed = value; },
  setPlaying(value) { playing = value; },
  clearTimer() { clearTimeout(timer); },
};
