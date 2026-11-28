export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

/**
 * iPhone home-screen apps can't reliably download files, so use the Share sheet
 * (AirDrop, Save to Files, …) when it can take files; otherwise download.
 */
export async function shareOrDownload(bytes: Uint8Array, fileName: string, type = 'application/octet-stream'): Promise<ShareResult> {
  const file = new File([bytes], fileName, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: fileName });
      return 'shared';
    } catch (e) {
      // a download here would happen outside the tap and is often ignored on iPhone
      return (e as Error)?.name === 'AbortError' ? 'cancelled' : 'failed';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
