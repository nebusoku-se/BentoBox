const KEY = 'bentobox.v1';

interface SaveData {
  sound: boolean;
  best: Record<string, number>;
  /** 図鑑：通り名ごとの獲得回数 */
  book: Record<string, number>;
  /** 図鑑：コンボごとの発見回数 */
  combos: Record<string, number>;
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<SaveData>;
      return {
        sound: d.sound ?? true,
        best: d.best ?? {},
        book: d.book ?? {},
        combos: d.combos ?? {},
      };
    }
  } catch {
    // 壊れたデータは無視
  }
  return { sound: true, best: {}, book: {}, combos: {} };
}

export const save: SaveData = load();

export function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // 保存できない環境（プライベートモード等）は無視
  }
}
