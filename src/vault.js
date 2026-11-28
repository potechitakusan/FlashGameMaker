export async function openReward(id, signal) {
  const [response, ...parts] = await Promise.all([
    fetch(new URL(`./rewards/${id}.zip`, import.meta.url), { signal }),
    import('./seal-0.js'), import('./seal-1.js'), import('./seal-2.js'),
  ]);
  if (!response.ok) throw new Error('報酬ZIPを読み込めませんでした。');
  const password = parts.map(({ default: fragments }, index) => fragments[id][(index + id.length) % 3]).join('');
  const { ZipReader, BlobReader, BlobWriter } = globalThis.zip;
  const reader = new ZipReader(new BlobReader(await response.blob()), { useWebWorkers: false });
  try {
    const [entry, extra] = await reader.getEntries();
    if (!entry?.encrypted || entry.filename !== 'illustration.webp' || extra) throw new Error('報酬ZIPの形式が違います。');
    return await entry.getData(new BlobWriter('image/webp'), { password, checkSignature: true, useWebWorkers: false });
  } finally {
    await reader.close();
  }
}
