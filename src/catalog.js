export const themes = {
  tide: { name: '潮風', english: 'TIDELINE', description: '白と青緑の静かな画面', color: '#f4f9f7' },
  paper: { name: '紙灯り', english: 'PAPER LANTERN', description: '生成りと珊瑚色の紙面', color: '#fbf3e7' },
  ribbon: { name: '黒薔薇リボン', english: 'NOIR RIBBON', description: '黒地にピンクのリボンとレース', color: '#150e16' },
};

export const enemyPacks = {
  tide: { name: '水色の探査隊', names: ['ピコ', 'ルーノ', 'ミント隊長', 'オービット司令'] },
  paper: { name: '珊瑚星のロボ隊', names: ['ポコ', 'レンガ', 'コハク隊長', 'サンセット司令'] },
  ribbon: { name: 'リボン星のロボ隊', names: ['ミミ', 'ルル', 'ロゼ隊長', 'ノワール司令'] },
  flat: { name: 'フラット宇宙隊', names: ['マル', 'カク', 'サンカク隊長', 'ネオン司令'] },
};

export const games = {
  blocks: { name: '落ちものラインパズル', english: 'LINE PUZZLE', icon: '▦', rules: 'ブロックで横一列を埋めると、絵が端から少しずつ変わります。' },
  territory: { name: 'イラスト陣取り', english: 'TERRITORY', icon: '⌗', rules: '線をつないで区画を確保すると、囲った場所が報酬画像に変わります。', usesEnemyPack: true },
  shooter: { name: '編隊シューティング', english: 'FORMATION SHOOTER', icon: '✦', rules: '機体を左右に動かし、中ボス2体と大ボスを倒します。', usesEnemyPack: true },
  quiz: { name: '選択式クイズ', english: 'QUIZ', icon: '◇', rules: '選択肢を選んで回答し、正答条件を満たすとクリアです。' },
  breaker: { name: 'イラストブロック崩し', english: 'BRICK BREAKER', icon: '▤', rules: 'ボールを打ち返して絵の上のブロックを壊すと、その場所の絵が変わります。' },
  jigsaw: { name: 'スピードジグソー', english: 'SPEED JIGSAW', icon: '▧', rules: '赤枠に合うピースを4枚から7秒以内に選び、24枚の絵を完成させます。' },
  'ripple-chain': { name: '波紋チェーン', english: 'RIPPLE CHAIN', icon: '◎', rules: '最初のタップで波紋を起こします。連鎖中は泡の後ろをタップして、爆風で波紋へ押し込もう。爆風は全レベルで10回まで使えます。' },
  'jewel-pop': { name: 'ジュエルポップ', english: 'JEWEL POP', icon: '◆', rules: '上下左右につながった同色の宝石を2個以上まとめて消し、39マスの絵を開きます。' },
  'color-sort': { name: 'カラーソート', english: 'COLOR SORT', icon: '♧', rules: 'ボトルを2本選び、色水を注ぎます。空のボトルか同じ色の上に注いで、1本1色にそろえます。' },
  'rotate-tiles': { name: 'くるくるピース合わせ', english: 'TURNING TILES', icon: '⟳', rules: 'ピースを右に90度ずつ回して、見本の向きにそろえます。上下左右に4枚以上つながった組が固定されます。' },
  'vowel-ja': { name: '文字打ち・日本語版', english: 'KANA ORDER', icon: 'あ', rules: '5文字のかなを「あ・い・う・え・お」の母音順にタップ。同じ母音はどちらが先でも正解です。' },
  'vowel-en': { name: '文字打ち・英語版', english: 'VOWEL ORDER', icon: 'A', rules: '各単語で最初に出てくる母音を見つけ、画面の母音順に5語をタップします。同じ母音はどちらが先でも正解です。' },
  'color-code': { name: 'カラーコード', english: 'COLOR CODE', icon: '◐', rules: 'RGBのバーでお題の色を再現します。1問7秒、3問の合計で100点を超えるとクリアです。' },
  'sum-tap': { name: 'ぴったり合計タップ', english: 'SUM TAP', icon: 'Σ', rules: '数字を選んでお題の合計を作ります。全8問中5問以上正解でクリア。選択途中はリセットできます。' },
  'laser-mirror': { name: 'レーザー反射パズル', english: 'MIRROR PATH', icon: '✧', rules: '鏡をタップして光を受光器に導きます。星のある面では両方の星を通り、レベル3ではワープも通ります。どちらのワープに入っても、もう片方から同じ向きに光が出ます。' },
};

export const puzzleGames = ['ripple-chain', 'jewel-pop', 'color-sort', 'rotate-tiles', 'vowel-ja', 'vowel-en', 'color-code', 'sum-tap', 'laser-mirror'];
export const rotationGrid = level => [[3, 4], [4, 5], [4, 6]][level - 1];

export const tileColumns = 6;
export const tileRows = 8;
export const tileCount = tileColumns * tileRows;
export const jigsawColumns = 4;
export const jigsawRows = 6;
