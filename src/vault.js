export async function decodeReward(id, blob, parts) {
  const password = parts.map((fragments, index) => fragments[id][(index + id.length) % 3]).join('');
  const { ZipReader, BlobReader, BlobWriter } = globalThis.zip;
  const reader = new ZipReader(new BlobReader(blob), { useWebWorkers: false });
  try {
    const [entry, extra] = await reader.getEntries();
    if (!entry?.encrypted || entry.filename !== 'illustration.webp' || extra) throw new Error('報酬ZIPの形式が違います。');
    return await entry.getData(new BlobWriter('image/webp'), { password, checkSignature: true, useWebWorkers: false });
  } finally {
    await reader.close();
  }
}
