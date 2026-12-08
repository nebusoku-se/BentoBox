// 画像・動画の保存とシェア

export function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/**
 * Web Share でファイルを共有する。
 * 'shared'：共有した（またはキャンセルされた）、'unsupported'：この環境では共有できない
 */
export async function shareFile(
  file: File,
  text: string,
  url?: string,
): Promise<'shared' | 'unsupported'> {
  const data: ShareData = { text, files: [file], ...(url ? { url } : {}) };
  if (!navigator.canShare?.(data)) return 'unsupported';
  try {
    await navigator.share(data);
  } catch {
    // キャンセル
  }
  return 'shared';
}
