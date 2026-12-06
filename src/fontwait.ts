export const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Meiryo", sans-serif';

/** Canvas に描く前にフォントを待つ（最大 1.5 秒） */
export async function waitFonts(): Promise<void> {
  if (!document.fonts) return;
  const load = Promise.all([
    document.fonts.load(`800 40px ${FONT}`, 'ぽこ弁当点'),
    document.fonts.load(`700 40px ${FONT}`, 'ぽこ弁当点'),
  ]).catch(() => undefined);
  await Promise.race([load, new Promise((r) => setTimeout(r, 1500))]);
}
