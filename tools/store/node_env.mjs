// make_save.ts を node で動かすときに先に読み込む (node --import): ブラウザ API の代わりと、ゲームの時計。
// 時計は STORE_NOW (epoch ms) から進む (ブラウザの ?date= と同じ作り: devClock.ts)。
Object.defineProperty(globalThis, 'navigator', { value: { language: 'ja', languages: ['ja'] }, configurable: true });
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
};
const START = Number(process.env.STORE_NOW);
if (Number.isFinite(START)) {
  const RealDate = Date;
  const offset = START - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length === 0 ? [RealDate.now() + offset] : args));
    }
    static now() {
      return RealDate.now() + offset;
    }
  };
}
