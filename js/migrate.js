/*
 * 古い形からの変換（データ形式の版 sv）
 * - いまの版は 3。古い版を読みこんだら、版1 → 版2 → 版3 の順に自動で変換する。
 *     版2 → 版3：1回の練習（R-2 の ranshu_sessions の1行）を表す session を足す
 * - 何度実行しても同じ結果：
 *     ・版2のデータを渡しても何も変えない
 *     ・同じ版1のデータからは、いつ何回変換しても同じ版2になる（UUID は「もとのデータ＋もとの番号」から決まった値を作る）
 * - 変換前のデータを端末に残すのは shared/store.js の役目（このファイルは保存しない）。
 * - 知らない項目は消さずに残す（schema.md 2章の決まりに合わせる）。
 */
(function (root) {
  'use strict';

  const SV = 3;
  const POS = { B: 'back', F: 'front', A: 'all' };          // schema.md 12章 players.pos
  const ROLE = { B: 'back', F: 'front' };                   // 試合の中のポジション back / front
  const TYPE = { N: 'normal', DB: 'double_back', DF: 'double_front' };
  const KIND = { must: 'must', pref: 'prefer' };
  const RULES = ['ng', 'avoid', 'ok'];
  const V1_KNOWN = ['sv', 'courts', 'rDB', 'rDF', 'members', 'pairs', 'rounds', 'nextId', 'sample'];

  const Engine = root.RanshuEngine || (typeof require === 'function' ? require('./engine.js') : null);

  // ---- 決まった値の UUID（版8：中身は自由な形） ----
  function h32(str, seed) {
    let h = 0x811c9dc5 ^ seed;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); h ^= h >>> 13; }
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }
  function hex128(str) {
    return [1, 2, 3, 4].map(s => h32(str, s * 0x9e3779b1).toString(16).padStart(8, '0')).join('');
  }
  function uuidFrom(str) {
    const x = hex128(str).split('');
    x[12] = '8';                                              // 版8
    x[16] = (8 | (parseInt(x[16], 16) & 3)).toString(16);    // 変種 10xx
    const s = x.join('');
    return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
  }

  // 版1の画面が使っていた「条件のしるし」（数の ID・B/F/A のまま）
  function v1Signature(d) {
    const k = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
    const arr = x => (Array.isArray(x) ? x.filter(v => v && typeof v === 'object') : []);
    return JSON.stringify([d.courts, d.rDB, d.rDF, arr(d.members).filter(m => m.active).map(m => m.id + m.pos).sort(), arr(d.pairs).map(p => k(p.a, p.b) + p.type).sort()]);
  }

  function warnCode(w) {
    if (typeof w !== 'string') return null;
    if (w.indexOf('4人未満') >= 0 || w === 'too_few') return 'too_few';
    if (w.indexOf('ダブル後衛') === 0) return 'ng_unavoidable:double_back';
    if (w.indexOf('ダブル前衛') === 0) return 'ng_unavoidable:double_front';
    return null;  // 版2では回戦の警告は表示のたびに計算し直すので、読めない文は落としてよい
  }

  function v1to2(d) {
    const seed = 'ranshu:sv1:' + hex128(JSON.stringify(d));
    const idOf = id => (id === null || id === undefined ? id : uuidFrom(seed + ':' + id));
    const team = t => {
      t = t && typeof t === 'object' ? t : {};
      const p = (Array.isArray(t.p) ? t.p : []).filter(x => x && typeof x === 'object').map(x => Object.assign({}, x, { id: idOf(x.id), role: ROLE[x.role] || x.role }));
      const type = TYPE[t.type] || (p.length === 2 ? Engine.teamTypeOf({ p }) : 'normal');
      return Object.assign({}, t, { type, p });
    };
    const out = { sv: 2 };
    for (const k of Object.keys(d)) if (V1_KNOWN.indexOf(k) < 0) out[k] = d[k];   // 知らない項目は残す
    out.courts = Number(d.courts) > 0 ? Number(d.courts) : 2;
    out.rules = {
      double_back: RULES.indexOf(d.rDB) >= 0 ? d.rDB : 'avoid',
      double_front: RULES.indexOf(d.rDF) >= 0 ? d.rDF : 'avoid'
    };
    out.members = (d.members || []).filter(m => m && typeof m === 'object').map(m => {
      const n = Object.assign({}, m, {
        id: idOf(m.id),
        legacy_id: m.id === undefined ? null : m.id,
        player_id: null,                      // 版1には名簿とのつながりがない＝ゲスト
        name: String(m.name == null ? '' : m.name),
        pos: POS[m.pos] || 'all',
        active: m.active !== false
      });
      return n;
    });
    out.pair_rules = (Array.isArray(d.pairs) ? d.pairs : []).filter(p => p && typeof p === 'object').map(p => ({ a: idOf(p.a), b: idOf(p.b), kind: KIND[p.type] || 'prefer' }));
    out.rounds = (Array.isArray(d.rounds) ? d.rounds : []).filter(r => r && typeof r === 'object').map(r => {
      const n = Object.assign({}, r, {
        done: !!r.done,
        manual: !!r.manual,
        present: (Array.isArray(r.present) ? r.present : []).map(idOf),
        rest: (Array.isArray(r.rest) ? r.rest : []).map(idOf),
        matches: (Array.isArray(r.matches) ? r.matches : []).filter(m => m && typeof m === 'object').map(m => Object.assign({}, m, { t1: team(m.t1), t2: team(m.t2) })),
        warn: (Array.isArray(r.warn) ? r.warn : []).map(warnCode).filter(Boolean)
      });
      return n;
    });
    out.sample = !!d.sample;
    out.migrated_from = 1;
    // 「条件のしるし」を版2の形に作り直す。版1で「いまの条件で作った」回戦だけ、版2でも同じ扱いにする
    const oldSig = v1Signature(d), newSig = Engine.signature(out);
    const src = (Array.isArray(d.rounds) ? d.rounds : []).filter(r => r && typeof r === 'object');
    out.rounds.forEach((r, i) => { r.sig = src[i].sig === oldSig ? newSig : 'sv1-stale'; });
    return out;
  }

  /** 版2 → 版3：session（その練習の ID・練習日・名前）を足す。ID は版2のデータから決まった値 */
  function v2to3(d) {
    const out = Object.assign({}, d, { sv: 3 });
    const s = d.session && typeof d.session === 'object' ? d.session : {};
    out.session = Object.assign({}, s, {
      id: typeof s.id === 'string' && s.id ? s.id : uuidFrom('ranshu:sv2:' + hex128(JSON.stringify(d))),
      held_on: typeof s.held_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.held_on) ? s.held_on : null,   // 分からないときは空（画面が今日を入れる）
      title: typeof s.title === 'string' ? s.title : ''
    });
    return out;
  }

  /**
   * いまの版のデータの形を直す（壊れた保存データでも画面が出るように）。同じ入力には同じ結果。
   * - 足りない項目は初期値で足す（session・rules・courts・配列）
   * - 読めないメンバー・指定ペア・回戦は落とす（回戦は、コートごとに2人ずつの2組がそろっていないもの）
   * - 知らない項目は残す
   * 返す値：{ st: 直したデータ, fixed: 何か直したか, dropped: 落とした回戦の数 }
   */
  function repair(d) {
    const st = Object.assign({}, d);
    let fixed = false;
    const fix = () => { fixed = true; };
    const POSV = ['back', 'front', 'all'], ROLEV = ['back', 'front'], TYPEV = ['normal', 'double_back', 'double_front'];
    const ses = st.session && typeof st.session === 'object' ? st.session : (fix(), {});
    st.session = Object.assign({}, ses, {
      id: typeof ses.id === 'string' && ses.id ? ses.id : (fix(), uuidFrom('ranshu:repair:' + hex128(JSON.stringify(d)))),
      held_on: typeof ses.held_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ses.held_on) ? ses.held_on : (ses.held_on == null ? null : (fix(), null)),
      title: typeof ses.title === 'string' ? ses.title : (ses.title == null ? '' : (fix(), String(ses.title)))
    });
    const c = Number(st.courts);
    if (!(Number.isInteger(c) && c >= 1 && c <= 20)) { fix(); st.courts = Math.min(20, Math.max(1, Math.round(c) || 2)); }
    const rules = st.rules && typeof st.rules === 'object' ? st.rules : (fix(), {});
    st.rules = Object.assign({}, rules, {
      double_back: RULES.indexOf(rules.double_back) >= 0 ? rules.double_back : (fix(), 'avoid'),
      double_front: RULES.indexOf(rules.double_front) >= 0 ? rules.double_front : (fix(), 'avoid')
    });
    const seen = new Set();
    st.members = (Array.isArray(st.members) ? st.members : (fix(), [])).filter(m => {
      const ok = m && typeof m === 'object' && typeof m.id === 'string' && m.id && !seen.has(m.id);
      if (ok) seen.add(m.id); else fix();
      return ok;
    }).map(m => {
      const n = Object.assign({}, m);
      if (typeof n.name !== 'string') { fix(); n.name = String(n.name == null ? '' : n.name); }
      if (POSV.indexOf(n.pos) < 0) { fix(); n.pos = 'all'; }
      if (typeof n.active !== 'boolean') { fix(); n.active = n.active !== false; }
      if (n.player_id === undefined) n.player_id = null;
      return n;
    });
    st.pair_rules = (Array.isArray(st.pair_rules) ? st.pair_rules : (fix(), [])).filter(p => {
      const ok = p && typeof p === 'object' && seen.has(p.a) && seen.has(p.b) && p.a !== p.b && (p.kind === 'must' || p.kind === 'prefer');
      if (!ok) fix();
      return ok;
    });
    const isId = x => typeof x === 'string' && x !== '';
    const okTeam = t => t && typeof t === 'object' && Array.isArray(t.p) && t.p.length === 2 && t.p.every(p => p && isId(p.id) && ROLEV.indexOf(p.role) >= 0);
    let dropped = 0;
    st.rounds = (Array.isArray(st.rounds) ? st.rounds : (fix(), [])).filter(r => {
      const ok = r && typeof r === 'object' && Array.isArray(r.present) && Array.isArray(r.rest) && Array.isArray(r.matches) &&
        r.matches.every(m => m && typeof m === 'object' && okTeam(m.t1) && okTeam(m.t2));
      if (!ok) { fix(); dropped++; }
      return ok;
    }).map(r => {
      const n = Object.assign({}, r);
      n.matches = r.matches.map((m, i) => {
        const fixT = t => (TYPEV.indexOf(t.type) >= 0 ? t : (fix(), Object.assign({}, t, { type: Engine.teamTypeOf(t) })));
        return Object.assign({}, m, { court: Number.isInteger(m.court) ? m.court : (fix(), i + 1), t1: fixT(m.t1), t2: fixT(m.t2) });
      });
      if (!Array.isArray(n.warn)) n.warn = [];
      n.done = !!n.done; n.manual = !!n.manual;
      return n;
    });
    st.sv = SV;
    return { st, fixed, dropped };
  }

  /** どの版のデータでも、いまの版（3）にして返す。いまの版以上ならそのまま返す */
  function toLatest(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.members)) return null;
    let sv = Number(d.sv) || 1;
    if (sv >= SV) return d;
    if (sv < 2) { d = v1to2(d); sv = 2; }
    if (sv < 3) { d = v2to3(d); sv = 3; }
    return d;
  }

  const api = { SV, toLatest, v1to2, v2to3, repair, uuidFrom, v1Signature };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RanshuMigrate = api;
})(typeof self !== 'undefined' ? self : this);
