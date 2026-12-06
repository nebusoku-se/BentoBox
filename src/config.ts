export const CONFIG = {
  maxFoods: 50,
  gravity: -60,
  fixedStep: 1 / 120,
  maxSubSteps: 6,
  rotateStep: Math.PI / 4,
  /** 食材を落とす高さ（下にある物の上面からの余裕） */
  dropClearance: 1.4,
  /** フチからこの高さ以上はみ出すと「フタが閉まらない」 */
  overflowMargin: 1.3,
  /** 詰込み度サンプリングの間隔 */
  fillStep: 0.7,
  cameraPitch: 0.98,
  photoSize: { w: 1000, h: 760 },
};
