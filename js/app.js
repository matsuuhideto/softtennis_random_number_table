/*
 * 画面（乱数表の UI）
 * - 計算は js/engine.js、保存は shared/store.js（共通の土台）、変換は js/migrate.js、
 *   言葉は shared/i18n.js（共通）＋ js/i18n-ranshu.js（乱数表だけ）、クラウドに送る形は js/cloud.js。
 * - 保存の形（sv:2）は docs/data-mapping.md を参照。
 */
(function () {
  'use strict';
  const E = window.RanshuEngine, Migrate = window.RanshuMigrate;
  const Store = window.SharedStore.createStore({ key: 'stennis-ranshu-v1', sv: Migrate.SV, migrate: Migrate.toLatest, isValid: d => !!d && Array.isArray(d.members) });
  const { t, opts } = window.I18N;
  const { key, stats, pairType, teamTypeOf, assignRoles, genRound, signature, BACK, FRONT, ALL, T_NORMAL, T_DB } = E;

  const POS_VALUES = [BACK, FRONT, ALL];
  const RULE_VALUES = ['ng', 'avoid', 'ok'];
  const KIND_VALUES = ['must', 'prefer'];

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let st, tab = 'r', sel = null, undo = [];
  // タイプ診断（R-3）：クラウドにつないだら type_diagnoses を読み、RanshuCloud.pickDiagnoses() で選んだ結果を入れる。
  // いまはつながないので空（相性は使わない）。タイプ名・相性の記号は画面に出さない
  let diagnoses = {};
  function affinityOpt() {
    if (!window.RanshuCloud || !window.COMPAT || !Object.keys(diagnoses).length) return undefined;
    const f = window.RanshuCloud.makeAffinity(st, diagnoses, window.COMPAT);
    return f ? { affinity: f } : undefined;
  }

  // ---- 状態 ----
  function newSession() { return { id: Store.newId(), held_on: Store.today(), title: '' }; }
  function newMember(name, pos) { return { id: Store.newId(), legacy_id: null, player_id: null, name, pos, active: true }; }
  function sample() {
    const ms = [];
    for (let i = 1; i <= 5; i++) ms.push(newMember(t('ui.auto_name.back') + i, BACK));
    for (let i = 1; i <= 5; i++) ms.push(newMember(t('ui.auto_name.front') + i, FRONT));
    return { sv: Migrate.SV, session: newSession(), courts: 2, rules: { double_back: 'avoid', double_front: 'avoid' }, members: ms, pair_rules: [], rounds: [], sample: true };
  }
  function autoName(pos) {
    const pfx = t('ui.auto_name.' + pos), re = new RegExp('^' + pfx + '(\\d+)$'); let n = 0;
    for (const m of st.members) { const x = m.name.match(re); if (x) n = Math.max(n, +x[1]); }
    return pfx + (n + 1);
  }
  let noSave = false;   // 新しい版のアプリで保存されたデータを開いたときは、上書きしない
  const save = () => { if (noSave) return; if (!Store.save(st) && !save.warned) { save.warned = true; toast(t('msg.save_failed')); } };
  const sig = () => signature(st);
  const member = id => st.members.find(x => x.id === id);
  const name = id => { const m = member(id); return m ? m.name : t('ui.deleted'); };
  const ruleOf = type => (type === T_DB ? st.rules.double_back : st.rules.double_front);
  const curIdx = () => st.rounds.findIndex(r => !r.done);
  let busy = false;   // まとめて作っているあいだは、ほかの操作を受けつけない
  const tick = () => new Promise(r => setTimeout(r, 0));
  function makeRound(hist, s, opt) { const r = genRound(st, hist, opt); r.sig = s; r.done = false; return r; }
  function progress(i, n) { const e = $('#toast'); e.textContent = t('msg.making', { i, n }); e.hidden = false; clearTimeout(toast.t); }
  async function gen(n) {
    sel = null; undo = []; const s = sig(), opt = affinityOpt();
    for (let i = 0; i < n; i++) { st.rounds.push(makeRound(st.rounds, s, opt)); if (n > 1) { progress(i + 1, n); await tick(); } }
  }
  /** 第 i 回戦から後ろの、終了していない回戦だけを作り直す（終了した回戦はそのまま残す。回戦の番号も変えない） */
  async function regenFrom(i) {
    sel = null; undo = []; const s = sig(), opt = affinityOpt();
    const idx = []; for (let k = i; k < st.rounds.length; k++) if (!st.rounds[k].done) idx.push(k);
    if (!idx.length) { st.rounds.push(makeRound(st.rounds, s, opt)); return; }
    for (let j = 0; j < idx.length; j++) { const k = idx[j]; st.rounds[k] = makeRound(st.rounds.slice(0, k), s, opt); if (idx.length > 1) { progress(j + 1, idx.length); await tick(); } }
  }
  function toast(s) { const e = $('#toast'); e.textContent = s; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 2200); }
  function modal(html) { $('#mbox').innerHTML = html; $('#modal').hidden = false; }
  function seg(id, o, val, attr) { $(id).innerHTML = Object.entries(o).map(([k, v]) => `<button type="button" data-${attr}="${k}" aria-pressed="${k === val}">${esc(v)}</button>`).join(''); }
  function edited() { st.sample = false; }

  // ---- 回戦 ----
  const roleShort = r => t('ui.round_role_short.' + r);
  function chip(p, ri, slot, ed) {
    const n = esc(name(p.id)), r = `<i>${roleShort(p.role)}</i>`;
    if (!ed) return `<span class="pl">${n}${r}</span>`;
    const on = sel && sel.ri === ri && sel.slot === slot;
    return `<button type="button" class="pl${on ? ' on' : ''}" data-ri="${ri}" data-slot="${slot}" aria-pressed="${!!on}">${n}${r}</button>`;
  }
  function court(m, mi, ri, ed) {
    const side = (tm, k) => { const c = role => tm.p.map((p, pi) => [p, pi]).filter(([p]) => p.role === role).map(([p, pi]) => chip(p, ri, mi + '.' + k + '.' + pi, ed)).join(''); return { b: c(BACK), f: c(FRONT) }; };
    const a = side(m.t1, 1), b = side(m.t2, 2);
    const fl = [m.t1, m.t2].filter(x => x.type !== T_NORMAL).map(x => `<span class="flag${ruleOf(x.type) === 'ng' ? ' ng' : ''}">${esc(t('opt.team_type.' + x.type))}：${esc(x.p.map(p => name(p.id)).join('・'))}</span>`).join(' ');
    return `<div><div class="cn">${esc(t('ui.court', { n: m.court }))}</div><div class="court"><div class="in"><div class="row">${a.b}</div><div class="row">${a.f}</div><div class="net"></div><div class="row">${b.f}</div><div class="row">${b.b}</div></div></div>${fl}</div>`;
  }
  const tt = x => x.p.map(p => name(p.id) + '(' + roleShort(p.role) + ')').join('・');
  function warnText(code) {
    const [c, arg] = code.split(':');
    return c === 'ng_unavoidable' ? t('warn.ng_unavoidable', { type: t('opt.team_type.' + arg) }) : t('warn.' + c);
  }
  function roundWarn(r) {
    if (!r.matches.length) return (r.warn || []).map(warnText);
    const w = [], tm = {};
    for (const m of r.matches) for (const x of [m.t1, m.t2]) {
      x.p.forEach(p => (tm[p.id] = x));
      for (const p of x.p) {
        const ps = (member(p.id) || {}).pos;
        if ((ps === BACK && p.role === FRONT) || (ps === FRONT && p.role === BACK)) w.push(t('warn.out_of_pos', { name: name(p.id), role: t('opt.round_role.' + p.role), pos: t('ui.pos_only.' + ps) }));
      }
      if (x.type !== T_NORMAL && ruleOf(x.type) === 'ng') w.push(t('warn.ng_team', { type: t('opt.team_type.' + x.type), names: x.p.map(p => name(p.id)).join('・') }));
    }
    const has = id => id in tm || r.rest.includes(id);
    for (const p of st.pair_rules) if (p.kind === 'must' && has(p.a) && has(p.b) && tm[p.a] !== tm[p.b]) w.push(t('warn.must_split', { a: name(p.a), b: name(p.b) }));
    if (Object.keys(tm).some(id => !member(id))) w.push(t('warn.deleted_in'));
    if (Object.keys(tm).some(id => member(id) && !member(id).active)) w.push(t('warn.away_in'));
    return w;
  }
  function manualSwap(ri, s1, s2) {
    const r = st.rounds[ri];
    const S = stats(st.rounds.slice(0, ri)), pos = Object.fromEntries(st.members.map(m => [m.id, m.pos]));
    const ref = s => { const a = s.split('.'); if (a[0] === 'r') return { team: null, get: () => r.rest[+a[1]], set: v => (r.rest[+a[1]] = v) }; const team = r.matches[+a[0]]['t' + a[1]], p = team.p[+a[2]]; return { team, p, get: () => p.id, set: v => (p.id = v) }; };
    const A = ref(s1), B = ref(s2);
    if (!A.team && !B.team) return false;                                         // 休みの人どうし：並びが変わるだけ
    if (A.team && A.team === B.team && A.p.role === B.p.role) return false;       // ダブル後衛・前衛の2人：役割が同じ
    undo.push({ ri, json: JSON.stringify(r) }); if (undo.length > 30) undo.shift();
    let msg;
    if (A.team && A.team === B.team) { [A.p.role, B.p.role] = [B.p.role, A.p.role]; A.team.type = teamTypeOf(A.team); msg = t('msg.role_swapped'); }
    else {
      const x = A.get(), y = B.get(); A.set(y); B.set(x);
      for (const tm of [A.team, B.team]) if (tm) {
        if (tm.p.some(p => (pos[p.id] === BACK && p.role === FRONT) || (pos[p.id] === FRONT && p.role === BACK))) tm.p = assignRoles(tm.p[0].id, tm.p[1].id, pos, S).p;
        tm.type = teamTypeOf(tm);
      }
      msg = t('msg.swapped', { a: name(x), b: name(y) });
      if (st.rounds.slice(ri + 1).some(q => !q.done)) msg += t('msg.swapped_hint');
    }
    r.manual = true; toast(msg);
    return true;
  }
  function roundCard(r, i, cur) {
    const stale = !r.done && r.sig !== sig(), ed = !r.done;
    const warn = roundWarn(r).map(w => `<p class="warn">⚠ ${esc(w)}</p>`).join('');
    const rb = (id, k) => { const on = sel && sel.ri === i && sel.slot === 'r.' + k; return `<button type="button" class="rb${on ? ' on' : ''}" data-ri="${i}" data-slot="r.${k}" aria-pressed="${!!on}">${esc(name(id))}</button>`; };
    const rest = r.rest.length ? `<p class="rest"><b>${esc(t('opt.round_state.rest'))}</b>　${ed ? r.rest.map(rb).join('') : esc(r.rest.map(name).join('、'))}</p>` : '';
    const state = r.done ? 'done' : cur ? 'current' : stale ? 'stale' : 'planned';
    const head = `<div class="rh"><h3>${esc(t('ui.round', { n: i + 1 }))}</h3><span class="chip">${esc(t('ui.round_status.' + state))}</span>${r.manual ? `<span class="chip man">${esc(t('ui.manual'))}</span>` : ''}<button data-act="done" data-i="${i}">${esc(t(r.done ? 'ui.mark_undone' : 'ui.mark_done'))}</button>${r.done ? '' : `<button data-act="regen" data-i="${i}">${esc(t('ui.regen_here'))}</button>`}</div>`;
    if (r.done) return `<article class="round">${head}<ul class="txt">${r.matches.map(m => `<li>${esc(t('ui.court', { n: m.court }))}：${esc(tt(m.t1))} ${esc(t('ui.vs'))} ${esc(tt(m.t2))}</li>`).join('')}</ul>${rest}</article>`;
    return `<article class="round${cur ? ' cur' : ''}">${head}${warn}<div class="courts">${r.matches.map((m, mi) => court(m, mi, i, ed)).join('')}</div>${rest}</article>`;
  }
  function renderRounds() {
    $('#samplenote').hidden = !st.sample; $('#undoBtn').hidden = !undo.length;
    const ci = curIdx(), s = sig();
    const stale = st.rounds.some(r => !r.done && r.sig !== s);
    $('#banner').innerHTML = stale ? `<div class="banner"><b>${esc(t('ui.banner_stale', { n: ci + 1 }))}</b><button class="pri" data-act="regen" data-i="${ci}">${esc(t('ui.regen'))}</button></div>` : '';
    if (!st.rounds.length) { $('#rounds').innerHTML = `<div class="empty">${t('ui.empty_rounds', { n: st.members.filter(m => m.active).length })}</div>`; return; }
    const open = st.rounds.map((r, i) => [r, i]).filter(([r]) => !r.done), done = st.rounds.map((r, i) => [r, i]).filter(([r]) => r.done).reverse();
    $('#rounds').innerHTML = open.map(([r, i]) => roundCard(r, i, i === ci)).join('') + (done.length ? `<details class="old"${open.length ? '' : ' open'}><summary>${esc(t('ui.done_rounds', { n: done.length }))}</summary>${done.map(([r, i]) => roundCard(r, i, false)).join('')}</details>` : '');
  }

  // ---- メンバー ----
  function renderMembers() {
    const S = stats(st.rounds);
    $('#mcount').value = st.members.length;
    $('#mlist').innerHTML = st.members.length ? st.members.map((m, i) => `<div class="mrow${m.active ? '' : ' off'}" data-id="${esc(m.id)}"><span class="no">${i + 1}</span><input class="nm" value="${esc(m.name)}" maxlength="20" aria-label="${esc(t('ui.name'))}"><span class="seg">${POS_VALUES.map(k => `<button type="button" data-pos="${k}" aria-pressed="${m.pos === k}">${esc(t('ui.pos_short.' + k))}</button>`).join('')}</span><button class="tog${m.active ? ' on' : ''}" data-act="toggle">${esc(t('ui.member_state.' + (m.active ? 'active' : 'away')))}</button><button class="del" data-act="del" aria-label="${esc(t('ui.delete'))}">✕</button><span class="ms">${esc(t('ui.member_stats', { played: S.played[m.id] || 0, rest: (S.present[m.id] || 0) - (S.played[m.id] || 0) }))}</span></div>`).join('') : `<p class="empty">${esc(t('ui.no_members'))}</p>`;
  }

  // ---- 条件・ペア ----
  function renderCond() {
    $('#courtn').textContent = st.courts;
    const a = st.members.filter(m => m.active).length, p = Math.min(st.courts, Math.floor(a / 4)) * 4;
    $('#courtnote').textContent = t('ui.court_note', { a, p, r: a - p });
    seg('#rDB', opts('rule', RULE_VALUES), st.rules.double_back, 'rdb');
    seg('#rDF', opts('rule', RULE_VALUES), st.rules.double_front, 'rdf');
    if (!$('#ptype').dataset.v) $('#ptype').dataset.v = 'must';
    seg('#ptype', opts('pair_kind', KIND_VALUES), $('#ptype').dataset.v, 'pt');
    const o = st.members.map(m => `<option value="${esc(m.id)}">${esc(m.name)}（${esc(t('ui.pos_only.' + m.pos))}）</option>`).join('');
    const va = $('#pa').value, vb = $('#pb').value; $('#pa').innerHTML = o; $('#pb').innerHTML = o;
    if (va && member(va)) $('#pa').value = va;
    if (vb && member(vb)) $('#pb').value = vb; else if (st.members[1]) $('#pb').value = st.members[1].id;
    $('#plist').innerHTML = st.pair_rules.map((p, i) => {
      const ty = pairType((member(p.a) || {}).pos, (member(p.b) || {}).pos), r = ty !== T_NORMAL ? ruleOf(ty) : '';
      return `<li><span class="tag${p.kind === 'prefer' ? ' pref' : ''}">${esc(t('ui.pair_kind_short.' + p.kind))}</span><span>${esc(name(p.a))} ・ ${esc(name(p.b))}${ty !== T_NORMAL ? ` <small class="${r === 'ng' ? 'warn' : ''}">${esc(t('ui.pair_becomes', { type: t('opt.team_type.' + ty) }))}</small>` : ''}</span><button class="del" data-act="delpair" data-i="${i}" aria-label="${esc(t('ui.delete'))}">✕</button></li>`;
    }).join('') || `<li><span class="note">${esc(t('ui.no_pairs'))}</span></li>`;
  }

  // ---- 集計 ----
  function renderStats() {
    const S = stats(st.rounds);
    // 後衛・前衛の列は、回戦での役割の回数（12章の opt.round_role）
    const h = [t('ui.st_name'), t('ui.st_state'), t('ui.st_played'), t('ui.st_rest'), t('opt.round_role.back'), t('opt.round_role.front'), t('ui.st_double'), t('ui.st_partner')];
    $('#stab').innerHTML = `<thead><tr><th>${h[0]}</th><th>${h[1]}</th><th class="n">${h[2]}</th><th class="n">${h[3]}</th><th class="n">${h[4]}</th><th class="n">${h[5]}</th><th class="n">${h[6]}</th><th>${h[7]}</th></tr></thead><tbody>` + st.members.map(m => {
      let bp = null, bn = 0; for (const o of st.members) { const n = S.partner[key(m.id, o.id)] || 0; if (o.id !== m.id && n > bn) { bn = n; bp = o; } }
      return `<tr><td data-l="${esc(h[0])}"><b>${esc(m.name)}</b></td><td data-l="${esc(h[1])}">${esc(t('ui.member_state.' + (m.active ? 'active' : 'away')))}・${esc(t('ui.pos_only.' + m.pos))}</td><td class="n" data-l="${esc(h[2])}">${S.played[m.id] || 0}</td><td class="n" data-l="${esc(h[3])}">${(S.present[m.id] || 0) - (S.played[m.id] || 0)}</td><td class="n" data-l="${esc(h[4])}">${S.back[m.id] || 0}</td><td class="n" data-l="${esc(h[5])}">${S.front[m.id] || 0}</td><td class="n" data-l="${esc(h[6])}">${S.db[m.id] || 0} / ${S.df[m.id] || 0}</td><td data-l="${esc(h[7])}">${bp ? esc(bp.name) + ' ×' + bn : '—'}</td></tr>`;
    }).join('') + '</tbody>';
  }

  function render(skipSave) {
    for (const k of ['r', 'm', 'c', 's']) $('#p-' + k).hidden = k !== tab;
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    $('#heldOn').value = st.session.held_on || ''; if (document.activeElement !== $('#sessTitle')) $('#sessTitle').value = st.session.title || '';
    renderRounds(); renderMembers(); renderCond(); renderStats();
    seg('#addpos', opts('pos_only', POS_VALUES, 'ui'), $('#addpos').dataset.v || ALL, 'ap');
    if (!skipSave) save();
  }
  function toText() {
    const head = [st.session.held_on, st.session.title].filter(Boolean).join(' ');
    return (head && st.rounds.length ? head + '\n\n' : '') + st.rounds.map((r, i) => [t('ui.round', { n: i + 1 }) + (r.done ? t('ui.round_done_suffix') : ''), ...r.matches.map(m => `${t('ui.court', { n: m.court })}：${tt(m.t1)} ${t('ui.vs')} ${tt(m.t2)}`), r.rest.length ? t('opt.round_state.rest') + '：' + r.rest.map(name).join('、') : ''].filter(Boolean).join('\n')).join('\n\n');
  }

  // ---- 操作 ----
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (busy) return;
    if (b.dataset.slot) {
      const ri = +b.dataset.ri, sl = b.dataset.slot;
      if (!sel || sel.ri !== ri) { sel = { ri, slot: sl }; renderRounds(); return; }
      if (sel.slot === sl) { sel = null; renderRounds(); return; }
      const changed = manualSwap(ri, sel.slot, sl); sel = null; if (changed) render(); else renderRounds(); return;
    }
    if (b.dataset.tab) { tab = b.dataset.tab; sel = null; render(); return; }
    const row = b.closest('.mrow'), m = row && member(row.dataset.id);
    if (b.dataset.pos && m) { m.pos = b.dataset.pos; edited(); render(); return; }
    if (b.dataset.rdb) { st.rules.double_back = b.dataset.rdb; render(); return; }
    if (b.dataset.rdf) { st.rules.double_front = b.dataset.rdf; render(); return; }
    if (b.dataset.pt) { $('#ptype').dataset.v = b.dataset.pt; renderCond(); return; }
    if (b.dataset.ap) { $('#addpos').dataset.v = b.dataset.ap; seg('#addpos', opts('pos_only', POS_VALUES, 'ui'), b.dataset.ap, 'ap'); return; }
    const a = b.dataset.act, i = +b.dataset.i;
    const need4 = () => st.members.filter(x => x.active).length < 4;
    const job = (fn, msg) => { busy = true; fn().then(() => { busy = false; render(); toast(msg()); }, err => { busy = false; render(); toast(String(err && err.message || err)); }); };
    if (a === 'next') { if (need4()) { toast(t('msg.need4')); return; } job(() => gen(1), () => t('msg.made_one', { n: st.rounds.length })); return; }
    else if (a === 'batch') { const n = Math.max(1, Math.min(30, +$('#batch').value || 1)); if (need4()) { toast(t('msg.need4')); return; } job(() => gen(n), () => t('msg.made_many', { n })); return; }
    else if (a === 'regen') { if (need4()) { toast(t('msg.need4')); return; } job(() => regenFrom(i), () => t('msg.regen', { n: i + 1 })); return; }
    else if (a === 'done') { st.rounds[i].done = !st.rounds[i].done; sel = null; }
    else if (a === 'undo') {
      // 戻すのは入れ替えだけ。終了にした・戻したは、そのまま残す
      const u = undo.pop(); if (u) { const old = JSON.parse(u.json); if (st.rounds[u.ri]) old.done = st.rounds[u.ri].done; st.rounds[u.ri] = old; toast(t('msg.undo')); } sel = null;
    }
    else if (a === 'copy') {
      const s = toText(); if (!s) { toast(t('msg.no_rounds')); return; }
      navigator.clipboard.writeText(s).then(() => toast(t('msg.copied'))).catch(() => modal(`<h2>${esc(t('ui.text'))}</h2><textarea readonly>${esc(s)}</textarea><div class="mact"><button data-act="close">${esc(t('ui.close'))}</button></div>`));
      return;
    }
    else if (a === 'reset') { modal(`<h2>${esc(t('ui.reset'))}</h2><p>${esc(t('ui.reset_q'))}</p><div class="mact"><button class="pri" data-act="clearR">${esc(t('ui.clear_rounds'))}</button><button data-act="clearAll">${esc(t('ui.clear_all'))}</button><button data-act="close">${esc(t('ui.cancel'))}</button></div>`); return; }
    else if (a === 'clearR') { st.rounds = []; st.session = newSession(); undo = []; sel = null; $('#modal').hidden = true; toast(t('msg.cleared')); }
    else if (a === 'clearAll') { st = sample(); undo = []; sel = null; $('#modal').hidden = true; toast(t('msg.reset')); }
    else if (a === 'close') { $('#modal').hidden = true; return; }
    else if (a === 'toggle' && m) { m.active = !m.active; edited(); toast(t(m.active ? 'msg.back' : 'msg.away', { name: m.name })); }
    else if (a === 'del' && m) { st.members = st.members.filter(x => x !== m); st.pair_rules = st.pair_rules.filter(p => p.a !== m.id && p.b !== m.id); edited(); }
    else if (a === 'setcount') {
      const n = Math.max(0, Math.min(80, +$('#mcount').value || 0));
      while (st.members.length < n) { const c = k => st.members.filter(x => x.pos === k).length, pos = c(BACK) <= c(FRONT) ? BACK : FRONT; st.members.push(newMember(autoName(pos), pos)); }
      if (st.members.length > n) { const cut = st.members.slice(n).map(x => x.id); st.members = st.members.slice(0, n); st.pair_rules = st.pair_rules.filter(p => !cut.includes(p.a) && !cut.includes(p.b)); }
      edited();
    }
    else if (a === 'court-') { st.courts = Math.max(1, st.courts - 1); }
    else if (a === 'court+') { st.courts = Math.min(20, st.courts + 1); }
    else if (a === 'addpair') {
      const pa = $('#pa').value, pb = $('#pb').value, kind = $('#ptype').dataset.v || 'must', msg = $('#pmsg'); msg.textContent = '';
      if (!pa || !pb || pa === pb) { msg.textContent = t('msg.pick_two'); return; }
      if (kind === 'must' && st.pair_rules.some(p => p.kind === 'must' && key(p.a, p.b) !== key(pa, pb) && [p.a, p.b].some(x => x === pa || x === pb))) { msg.textContent = t('msg.already_must'); return; }
      st.pair_rules = st.pair_rules.filter(p => key(p.a, p.b) !== key(pa, pb)); st.pair_rules.push({ a: pa, b: pb, kind }); edited();
    }
    else if (a === 'delpair') { st.pair_rules.splice(i, 1); }
    else return;
    render();
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'heldOn') { st.session.held_on = /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : Store.today(); render(); return; }
    if (e.target.id === 'sessTitle') { st.session.title = e.target.value.trim(); save(); return; }
    if (!e.target.classList.contains('nm')) return;
    const m = member(e.target.closest('.mrow').dataset.id);
    if (m) { m.name = e.target.value.trim() || autoName(m.pos); edited(); render(); }
  });
  $('#addf').addEventListener('submit', e => {
    e.preventDefault();
    const pos = $('#addpos').dataset.v || ALL, n = $('#addname').value.trim() || autoName(pos);
    st.members.push(newMember(n, pos)); $('#addname').value = ''; edited(); toast(t('msg.added', { name: n })); render();
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') e.target.hidden = true; });

  // ---- 起動 ----
  const BROKEN_KEY = Store.KEY + ':broken-backup';
  function keepBroken(raw) { try { if (raw && localStorage.getItem(BROKEN_KEY) === null) localStorage.setItem(BROKEN_KEY, raw); } catch (e) { /* 残せなくても続ける */ } }
  function boot() {
    let raw = null; try { raw = localStorage.getItem(Store.KEY); } catch (e) { /* 端末に保存できない */ }
    let rawSv = null; try { rawSv = raw ? Number(JSON.parse(raw).sv) || 1 : null; } catch (e) { /* 読めない */ }
    if (rawSv && rawSv > Migrate.SV) {
      // 新しい版のアプリで保存されたデータ：上書きしないで、更新を案内する
      noSave = true; st = sample();
      return () => modal(`<h2>${esc(t('ui.newer_title'))}</h2><p>${esc(t('ui.newer_body'))}</p><div class="mact"><button class="pri" data-act="close">${esc(t('ui.close'))}</button></div>`);
    }
    let after = null;
    try {
      const migrated = Store.needsMigration();
      const loaded = Store.load();
      if (loaded) {
        const r = Migrate.repair(loaded); st = r.st;
        if (r.fixed) { keepBroken(raw); after = () => toast(r.dropped ? t('msg.repaired', { n: r.dropped }) : t('msg.repaired0')); }
        else if (migrated) after = () => toast(t('msg.migrated'));
      } else if (raw) { keepBroken(raw); after = () => toast(t('msg.broken')); }
    } catch (e) { keepBroken(raw); st = null; after = () => toast(t('msg.broken')); }
    if (!st) { st = sample(); st.rounds.push(makeRound([], sig(), affinityOpt())); }
    if (!st.session.held_on) st.session.held_on = Store.today();   // 変換したデータは練習日が分からないので今日にする
    return after;
  }
  const afterBoot = boot();
  render();
  if (afterBoot) afterBoot();

  // ---- ほかのタブ・画面で変えられたとき：読みこみ直す（古い画面で上書きしないように） ----
  window.addEventListener('storage', e => {
    if (e.key !== Store.KEY || !e.newValue || busy || noSave) return;
    try { const d = Store.load(); if (d) { st = Migrate.repair(d).st; sel = null; undo = []; render(true); toast(t('msg.synced')); } } catch (err) { /* 読めなければ今の画面のまま */ }
  });

  // ---- PWA ----
  let deferred = null; const ib = $('#installBtn');
  if (ib) {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ib.hidden = false; });
    window.addEventListener('appinstalled', () => { ib.hidden = true; deferred = null; toast(t('msg.installed')); });
    if (ios && !standalone) ib.hidden = false;
    ib.addEventListener('click', async () => {
      if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; ib.hidden = true; return; }
      modal(`<h2>${esc(t('ui.a2hs_title'))}</h2><p>${esc(t('ui.a2hs_body'))}</p><div class="mact"><button class="pri" data-act="close">${esc(t('ui.close'))}</button></div>`);
    });
  }
  let framed = true; try { framed = window.self !== window.top; } catch (e) { /* 別の場所の枠の中 */ }
  // 枠の中（claude.ai の表示など）では登録しない。PWA として開いたときだけ
  if ('serviceWorker' in navigator && !framed && /^https?:$/.test(location.protocol) && document.querySelector('link[rel=manifest]')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
