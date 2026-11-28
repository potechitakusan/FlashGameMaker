const rules = {
  blocks: [
    ['落下がゆっくり', settings => ({ speedMs: Math.round(settings.speedMs * 1.25) })],
    ['途中の加速なし', () => ({ speedupMs: 0 })],
  ],
  territory: [
    ['妨害物がゆっくり', settings => ({ hazardSpeed: settings.hazardSpeed * .78 })],
    ['大きく囲うと3秒停止', () => ({ captureFreeze: 3 })],
  ],
  shooter: [
    ['弾は遅いが、連射が増える', settings => ({ bulletSpeed: settings.bulletSpeed * .78, volleyInterval: .77 })],
    ['敵の弾は速いが、射撃間隔が長い', settings => ({ bulletSpeed: settings.bulletSpeed * 1.18, volleyInterval: 1.28 })],
  ],
  breaker: [
    ['ボール2個でスタート', () => ({ twoBalls: true })],
    ['バーが少し広い', settings => ({ paddleWidth: settings.paddleWidth + 18 })],
  ],
  quiz: [
    ['ヘルプ1回でスタート', () => ({ initialHelp: true })],
    ['2連続正解でヘルプ獲得', () => ({ helpStreak: 2 })],
  ],
};

export function roundSettings(kind, level, settings, random = Math.random) {
  const choices = rules[kind];
  if (!choices || !(settings.randomRule ?? level > 0)) return { settings, rule: null };
  const [rule, apply] = choices[Math.floor(random() * choices.length)];
  return { settings: { ...settings, ...apply(settings) }, rule };
}

export function earnedStars(won, { misses, seconds, combo }) {
  return won ? 1 + Number(misses === 0) + Number(seconds <= 120 || combo >= 3) : 0;
}
