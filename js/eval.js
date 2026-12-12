const RANK_NAME = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const SUIT_GLYPH = ["♣", "♦", "♥", "♠"];

export function rankOf(id) {
  return id >> 2;
}

export function suitOf(id) {
  return id & 3;
}

export function cardFile(id) {
  const rank = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"][rankOf(id)];
  const suit = ["c", "d", "h", "s"][suitOf(id)];
  return `${rank}${suit}.png`;
}

export function cardText(id) {
  return `${RANK_NAME[rankOf(id)]}${SUIT_GLYPH[suitOf(id)]}`;
}

export function isRed(id) {
  const suit = suitOf(id);
  return suit === 1 || suit === 2;
}

function kick(values) {
  return values.reduce((total, value) => total * 15 + value + 1, 0);
}

export function evaluate5(cards) {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = cards.every((card) => suitOf(card) === suitOf(cards[0]));
  const counts = Array(13).fill(0);
  ranks.forEach((rank) => { counts[rank] += 1; });
  const groups = [];
  for (let rank = 12; rank >= 0; rank -= 1) {
    if (counts[rank]) groups.push([counts[rank], rank]);
  }
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);

  let straightHigh = -1;
  const unique = [...new Set(ranks)];
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) straightHigh = unique[0];
    if (unique.join() === "12,3,2,1,0") straightHigh = 3;
  }

  const nameOf = (rank) => RANK_NAME[rank];
  if (straightHigh >= 0 && flush) {
    const royal = straightHigh === 12;
    return {
      cat: 8,
      kick: kick([straightHigh]),
      name: royal ? "皇家同花顺" : `同花顺，${nameOf(straightHigh)}高`,
    };
  }
  if (groups[0][0] === 4) {
    return { cat: 7, kick: kick([groups[0][1], groups[1][1]]), name: `四条 ${nameOf(groups[0][1])}` };
  }
  if (groups[0][0] === 3 && groups[1][0] === 2) {
    return {
      cat: 6,
      kick: kick([groups[0][1], groups[1][1]]),
      name: `葫芦，${nameOf(groups[0][1])}带${nameOf(groups[1][1])}`,
    };
  }
  if (flush) return { cat: 5, kick: kick(ranks), name: `同花，${nameOf(ranks[0])}高` };
  if (straightHigh >= 0) return { cat: 4, kick: kick([straightHigh]), name: `顺子，${nameOf(straightHigh)}高` };
  if (groups[0][0] === 3) {
    return { cat: 3, kick: kick([groups[0][1], groups[1][1], groups[2][1]]), name: `三条 ${nameOf(groups[0][1])}` };
  }
  if (groups[0][0] === 2 && groups[1][0] === 2) {
    return {
      cat: 2,
      kick: kick([groups[0][1], groups[1][1], groups[2][1]]),
      name: `两对 ${nameOf(groups[0][1])} 和 ${nameOf(groups[1][1])}`,
    };
  }
  if (groups[0][0] === 2) {
    return {
      cat: 1,
      kick: kick([groups[0][1], groups[1][1], groups[2][1], groups[3][1]]),
      name: `一对 ${nameOf(groups[0][1])}`,
    };
  }
  return { cat: 0, kick: kick(ranks), name: `高牌 ${nameOf(ranks[0])}` };
}

export function compareScore(a, b) {
  if (a.cat !== b.cat) return a.cat - b.cat;
  return a.kick - b.kick;
}

export function bestHand(cards) {
  if (!cards || cards.length < 5) return null;
  let best = null;
  const pick = [];
  const walk = (start) => {
    if (pick.length === 5) {
      const score = evaluate5(pick.map((index) => cards[index]));
      if (!best || compareScore(score, best) > 0) best = score;
      return;
    }
    for (let index = start; index < cards.length; index += 1) {
      pick.push(index);
      walk(index + 1);
      pick.pop();
    }
  };
  walk(0);
  return best;
}

export function holeLabel(cards) {
  if (!cards || cards.length < 2) return "";
  const high = Math.max(rankOf(cards[0]), rankOf(cards[1]));
  const low = Math.min(rankOf(cards[0]), rankOf(cards[1]));
  const suited = suitOf(cards[0]) === suitOf(cards[1]);
  if (high === low) return `口袋对 ${RANK_NAME[high]}`;
  return `${RANK_NAME[high]}${RANK_NAME[low]}${suited ? " 同花" : ""}`;
}

export function handLabel(hole, board) {
  if (!board || board.length < 3) return holeLabel(hole);
  return bestHand([...hole, ...board])?.name || holeLabel(hole);
}

export function drawBonus(hole, board) {
  if (board.length < 3 || board.length > 4) return 0;
  const cards = [...hole, ...board];
  let bonus = 0;
  const suitCounts = [0, 0, 0, 0];
  cards.forEach((card) => { suitCounts[suitOf(card)] += 1; });
  if (suitCounts.some((count) => count === 4)) bonus += 0.14;
  const ranks = [...new Set(cards.map(rankOf))].sort((a, b) => a - b);
  if (ranks.includes(12)) ranks.unshift(-1);
  for (let index = 0; index < ranks.length - 3; index += 1) {
    const window = ranks.slice(index, index + 4);
    if (window[3] - window[0] === 3 && new Set(window).size === 4) bonus += 0.1;
  }
  return Math.min(0.22, bonus);
}
