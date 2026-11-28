export function insidePolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function makeBoard(width, height, polygon) {
  const claimed = new Uint8Array(width * height);
  const target = new Uint8Array(claimed.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (!x || !y || x === width - 1 || y === height - 1) claimed[index] = 1;
      if (!claimed[index] && insidePolygon((x + 0.5) / width, (y + 0.5) / height, polygon)) target[index] = 1;
    }
  }
  return { width, height, claimed, target, targetCells: target.reduce((sum, cell) => sum + cell, 0) };
}

export function boardDimensions(imageWidth, imageHeight) {
  return { columns: 30, rows: Math.max(12, Math.min(34, Math.round(30 * imageHeight / imageWidth))) };
}

export function closeTrail(board, trail, hazards) {
  const { width, height, claimed } = board;
  for (const index of trail) claimed[index] = 1;
  const reachable = new Uint8Array(claimed.length);
  const queue = [];
  function visit(x, y) {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    if (claimed[index] || reachable[index]) return;
    reachable[index] = 1;
    queue.push(index);
  }
  for (const hazard of hazards) visit(Math.floor(hazard.x), Math.floor(hazard.y));
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head];
    const x = index % width;
    const y = Math.floor(index / width);
    visit(x - 1, y);
    visit(x + 1, y);
    visit(x, y - 1);
    visit(x, y + 1);
  }
  for (let index = 0; index < claimed.length; index++) if (!reachable[index]) claimed[index] = 1;
  return board.target.reduce((sum, cell, index) => sum + cell * claimed[index], 0);
}
