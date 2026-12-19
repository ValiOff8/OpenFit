import { saveAndroidChartPng } from './android';

interface ChartDetails {
  subject: string;
  metric: string;
  period: string;
  dates: string;
  caption: string;
}

export async function exportChartPng(details: ChartDetails, style: CSSStyleDeclaration,
  drawPlot: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const width = 720, height = 380, padding = 24, plotTop = 90, plotHeight = 236;
  const contentWidth = width - 2 * padding;
  const image = document.createElement('canvas');
  image.width = width * 2;
  image.height = height * 2;
  const ctx = image.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.scale(2, 2);
  ctx.fillStyle = style.getPropertyValue('--surface').trim();
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = style.getPropertyValue('--text').trim();
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(details.metric, padding, 42, contentWidth);
  ctx.fillStyle = style.getPropertyValue('--muted').trim();
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText([details.subject, details.period, details.dates].join(' · '), padding, 70, contentWidth);
  ctx.fillText(details.caption, padding, height - padding, contentWidth);
  ctx.translate(padding, plotTop);
  drawPlot(ctx, contentWidth, plotHeight);

  const name = ['OpenFit', details.subject, details.metric, details.period].join('-')
    .normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-');
  const fileName = name + '.png';
  if (window.HybridWebView) {
    const data = image.toDataURL('image/png');
    const prefix = 'data:image/png;base64,';
    if (!data.startsWith(prefix)) throw new Error('PNG encoding failed.');
    await saveAndroidChartPng(fileName, data.slice(prefix.length));
    return;
  }

  const blob = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed.');
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
  } finally {
    // Let the browser start reading the download before releasing the image.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
