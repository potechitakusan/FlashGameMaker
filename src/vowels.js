import { puzzleView, range, shuffled } from './puzzle-ui.js';
import { el, loop } from './ui.js';
import { sfx } from './sound.js';

const rows = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'らりるれろ'];
const voicedRows = ['がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ'];
const kanaVowels = new Map([...rows, ...voicedRows].flatMap(row => [...row].map((ch, i) => [ch, 'aiueo'[i]])));
const words = [
  'さくらもち', 'たからもの', 'かたつむり', 'ほととぎす', 'さつまいも', 'こいのぼり', 'たまごやき', 'くさむしり', 'おくりもの', 'おひなさま',
  'かみふぶき', 'ひなまつり', 'まくらもと', 'ふくわらい', 'かざぐるま', 'こどものひ', 'はるやすみ', 'なつやすみ', 'ふゆやすみ', 'ゆきだるま',
  'めだまやき', 'はなふぶき', 'かくれみの', 'ほしあかり', 'くさまくら', 'かたぐるま', 'おおそうじ', 'きもだめし', 'おとしだま', 'ものがたり',
];
kanaVowels.set('や', 'a').set('ゆ', 'u').set('よ', 'o').set('わ', 'a');
const englishGlosses = {
  bacon: 'ベーコン', bakery: 'パン屋', bamboo: '竹', banana: 'バナナ', camera: 'カメラ',
  candle: 'ろうそく', carpet: 'じゅうたん', carrot: 'にんじん', castle: '城', chalk: 'チョーク',
  chance: '機会', change: '変わる', crayon: 'クレヨン', dancer: 'ダンサー', garlic: 'にんにく',
  jacket: 'ジャケット', magic: '魔法', market: '市場', parent: '親', plant: '植物',
  radio: 'ラジオ', salad: 'サラダ', table: 'テーブル', train: '列車', water: '水',

  bridge: '橋', bright: '明るい', bring: '持ってくる', field: '野原', fifth: '5番目の',
  fifty: '五十', fight: '戦う', film: '映画', finish: '終える', fridge: '冷蔵庫',
  gift: '贈り物', knife: 'ナイフ', light: '光', listen: '耳を傾ける', little: '小さい',
  mirror: '鏡', piano: 'ピアノ', picnic: 'ピクニック', price: '値段', sister: '姉・妹',
  sixty: '六十', twice: '2回', video: '動画', violin: 'バイオリン', window: '窓',

  busy: '忙しい', church: '教会', club: 'クラブ', guess: '推測する', guide: '案内する',
  guitar: 'ギター', hungry: 'おなかがすいた', judge: '裁判官', junior: '年下の', museum: '博物館',
  number: '数', public: '公共の', purple: '紫色', queen: '女王', quick: '速い',
  quiet: '静かな', quite: 'かなり', quiz: 'クイズ', ruler: '定規', square: '正方形',
  study: '勉強する', subway: '地下鉄', sunset: '日没', tunnel: 'トンネル', yummy: 'おいしい',

  beach: '浜辺', before: '～の前に', behind: '～の後ろに', break: '壊す', cheap: '安い',
  cheese: 'チーズ', clean: 'きれいな', cream: 'クリーム', dream: '夢', health: '健康',
  heart: '心臓', heavy: '重い', lesson: '授業', pencil: '鉛筆', people: '人々',
  please: 'どうぞ', season: '季節', second: '2番目の', secret: '秘密', seven: '七',
  sheep: '羊', sleep: '眠る', street: '通り', teach: '教える', tennis: 'テニス',

  book: '本', boot: 'ブーツ', bottom: '底', choose: '選ぶ', cloudy: '曇りの',
  coach: 'コーチ', coat: 'コート', cold: '寒い', cook: '料理する', cookie: 'クッキー',
  cool: '涼しい', cousin: 'いとこ', flower: '花', forest: '森', forty: '四十',
  front: '正面', group: '集団', month: '月（期間）', photo: '写真', school: '学校',
  soccer: 'サッカー', soup: 'スープ', spoon: 'スプーン', world: '世界', yogurt: 'ヨーグルト',
};
export const wordBank = [...'aiueo'].map(vowel =>
  Object.keys(englishGlosses).filter(word => word.match(/[aeiou]/)[0] === vowel));

export function vowelDeck(english, level, count) {
  let questions;
  if (english) {
    if (level === 3) {
      const pool = shuffled(wordBank.flat());
      questions = range(count).map(i => pool.slice(i * 5, i * 5 + 5));
    } else {
      const pools = wordBank.map(shuffled);
      questions = range(count).map(i => shuffled(pools.map(pool => pool[i])));
    }
    return questions.map(group => group.map(word => ({ word, vowel: word.match(/[aeiou]/)[0], gloss: englishGlosses[word] })));
  }
  if (level === 1) {
    questions = [...shuffled(rows), ...shuffled(voicedRows)].slice(0, count).map(shuffled);
  } else if (level === 2) {
    const pairs = shuffled(rows.flatMap(a => rows.filter(b => b !== a).map(b => [a, b])));
    questions = pairs.slice(0, count).map(([a, b]) => {
      const others = shuffled(rows.filter(row => row !== a && row !== b));
      return shuffled([a[0], b[1], others[0][2], others[1][3], others[2][4]]);
    });
  } else {
    questions = shuffled(words).slice(0, count).map(word => [...word]);
  }
  return questions.map(group => group.map(word => ({ word, vowel: kanaVowels.get(word) })));
}

export function mountVowels(ctx, english) {
  const { level, rounds, lives, timeLimitSec, defaultOrder } = ctx.config.settings;
  const view = puzzleView(ctx, ['ラウンド', '残り時間', '残りライフ'], '');
  view.grid(english ? 3 : 5, { digits: true });
  view.board.classList.add('word-cards');
  let order = defaultOrder ?? 'aiueo', complete = 0, remaining = lives, elapsed = 0, mistakes = 0;
  let deck = vowelDeck(english, level, rounds + lives - 1);
  let cards, used, tiles, revealCount = 0;
  function update() {
    view.stats((complete + 1) + ' / ' + rounds, Math.ceil(timeLimitSec - elapsed) + ' 秒', remaining);
  }
  function deal(message = '') {
    elapsed = 0;
    cards = deck.shift();
    used = new Set();
    view.prompt.textContent = english ? order.toUpperCase().split('').join(' → ') : 'あ → い → う → え → お';
    view.note.textContent = message || (english && level > 1 ? '空欄に入る母音の順にタップ・同じ母音は順不同' : '母音の順にタップ・同じ母音は順不同');
    tiles = cards.map(({ word, vowel, gloss }, index) => {
      const tile = view.action(word, () => choose(index));
      if (english) {
        const pos = word.indexOf(vowel);
        const spelling = el('span', 'word-spelling');
        spelling.lang = 'en';
        spelling.append(word.slice(0, pos), el('b', 'word-vowel', level === 1 ? vowel : '_'), word.slice(pos + 1));
        tile.replaceChildren(spelling);
        if (level > 1) tile.append(el('small', 'word-gloss', gloss));
      }
      return tile;
    });
    view.board.replaceChildren(...tiles);
    update();
  }
  function choose(index) {
    if (used.has(index)) return;
    const next = Math.min(...cards.flatMap((card, i) => used.has(i) ? [] : [order.indexOf(card.vowel)]));
    if (order.indexOf(cards[index].vowel) !== next) {
      mistakes++;
      sfx('bad');
      view.note.textContent = '順番を確認して、もう一度';
      return;
    }
    used.add(index);
    tiles[index].disabled = true;
    view.progress(Math.min(23, ++revealCount));
    sfx('good', used.size);
    if (used.size === 5 && ++complete === rounds) ctx.finish(true, rounds + 'ラウンドの母音をそろえました。', { misses: mistakes, progress: 100 });
    else if (used.size === 5) deal('正解！ 次の5つを選んでください');
  }
  if (english) {
    const toggle = view.action('', () => {
      order = order === 'aeiou' ? 'aiueo' : 'aeiou';
      complete = mistakes = revealCount = 0;
      remaining = lives;
      deck = vowelDeck(english, level, rounds + lives - 1);
      view.resetGallery();
      label();
      deal('順番を変更し、最初から始めました');
    }, 'secondary');
    function label() { toggle.textContent = (order === 'aeiou' ? 'あいうえお順' : 'A E I O U 順') + 'で最初から'; }
    label();
    view.panel.append(toggle);
  }
  deal();
  return loop(dt => {
    elapsed += dt;
    if (elapsed < timeLimitSec) return update();
    mistakes++;
    if (--remaining === 0) ctx.finish(false, complete + 'ラウンド成功。時間切れです。', { misses: mistakes, progress: 100 * complete / rounds });
    else {
      sfx('bad');
      if (deck.length > rounds - complete - 1) deal('時間切れ。新しい5つで再挑戦');
      else {
        // Reserve a fresh row for each remaining round in long kana stages.
        elapsed = 0;
        view.note.textContent = '時間切れ。残りの文字から続けよう';
        update();
      }
    }
  }, () => {}, ctx.signal);
}
