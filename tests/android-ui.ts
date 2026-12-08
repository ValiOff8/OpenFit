export async function webViewOrigin(adb: (...args: string[]) => Promise<string>) {
  const path = '/data/local/tmp/openfit-layout-test.xml';
  await adb('shell', 'uiautomator', 'dump', path);
  const xml = await adb('shell', 'cat', path);
  const bounds = xml.match(/<node\b[^>]*\bclass="android\.webkit\.WebView"[^>]*\bbounds="\[(\d+),(\d+)\]/);
  if (!bounds) throw new Error('Android did not expose the WebView bounds.');
  return { left: Number(bounds[1]), top: Number(bounds[2]) };
}
