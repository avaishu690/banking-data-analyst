import { toBlob } from 'html-to-image';

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

/** Copies a DOM node (e.g. a chart) as PNG; falls back to a download where image clipboard is unsupported. */
export async function copyNodeAsImage(node: HTMLElement, fallbackName: string): Promise<'copied' | 'downloaded'> {
  const blob = await toBlob(node, { backgroundColor: '#ffffff', pixelRatio: 2 });
  if (!blob) throw new Error('Could not render image');

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      // fall through to download
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fallbackName}.png`;
  link.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
