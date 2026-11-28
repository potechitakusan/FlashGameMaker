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
  territory: { name: 'イラスト陣取り', english: 'TERRITORY', icon: '⌗', rules: '線をつないで区画を確保し、キャラクターの絵を浮かび上がらせます。', usesEnemyPack: true },
  shooter: { name: '編隊シューティング', english: 'FORMATION SHOOTER', icon: '✦', rules: '機体を左右に動かし、中ボス2体と大ボスを倒します。', usesEnemyPack: true },
  quiz: { name: '選択式クイズ', english: 'QUIZ', icon: '◇', rules: '選択肢を選んで回答し、正答条件を満たすとクリアです。' },
  breaker: { name: 'イラストブロック崩し', english: 'BRICK BREAKER', icon: '▤', rules: 'ボールを打ち返して絵の上のブロックを壊すと、その場所の絵が変わります。' },
  jigsaw: { name: 'スピードジグソー', english: 'SPEED JIGSAW', icon: '▧', rules: '赤枠に合うピースを4枚から7秒以内に選び、24枚の絵を完成させます。' },
};

export const tileColumns = 6;
export const tileRows = 8;
export const tileCount = tileColumns * tileRows;
export const jigsawColumns = 4;
export const jigsawRows = 6;
