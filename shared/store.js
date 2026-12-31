/*
 * 保存の窓口（全アプリ共通の土台・schema.md 2章「保存の順番」）
 *   まず端末に保存し、クラウドには「送信待ち」を通して送る。電波がなくても記録できる。
 * - アプリごとの決まり（端末のキー名・データ形式の版・古い形からの変換）は createStore() に渡す。
 * - アプリだけの「クラウドに送る形」は、各アプリの側に置く（乱数表は js/cloud.js）。
 * - クラウド（Supabase）にはまだつながない。SUPABASE が null のあいだは送信待ちも作らない。
 *
 * ※ Supabase の秘密の鍵（service_role）は、どのファイルにも書かないこと。
 *   つなぐときに書いてよいのは、公開用の URL と anon キーだけ（権限は RLS が守る）。
 */
(function (root) {
  'use strict';

  const SUPABASE = null;   // つなぐときの例：{ url: 'https://<project>.supabase.co', anonKey: '<anon key>', teamId: '<team uuid>' }

  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }

  /** 新しい ID（UUID 版4） */
  function newId() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === 'function') { try { return c.randomUUID(); } catch (e) { /* 下へ */ } }
    const b = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  /** 端末の今日の日付（YYYY-MM-DD・その端末の時刻。toISOString は使わない） */
  function today(d) { d = d || new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  /** 名簿の選手と結びついているか（player_id があるか）。結びついていない人＝ゲストはクラウドに送らない */
  const isLinked = m => !!(m && m.player_id);

  /**
   * アプリの保存の窓口を作る。
   * opts.key      端末のキー名（例 'stennis-ranshu-v1'）
   * opts.sv       いまのデータ形式の版
   * opts.migrate  古い版のデータをいまの版にする関数（同じ入力には同じ結果を返すこと）。いまの版なら同じものを返す
   * opts.isValid  読みこんだデータが使えるか（省略時は「オブジェクトなら使える」）
   */
  function createStore(opts) {
    const KEY = opts.key, SV = opts.sv;
    const backupKey = sv => KEY + ':sv' + sv + '-backup';
    const OUTBOX_KEY = KEY + ':outbox';
    const isValid = opts.isValid || (d => !!d && typeof d === 'object');

    /** 保存してある状態を読む。なければ null。古い版なら、変換前を backupKey(もとの版) に残してから変換して保存し直す */
    function load() {
      const s = ls(); if (!s) return null;
      let raw = null;
      try { raw = s.getItem(KEY); } catch (e) { return null; }
      if (!raw) return null;
      let d;
      try { d = JSON.parse(raw); } catch (e) { return null; }
      if (!isValid(d)) return null;
      const sv = Number(d.sv) || 1;
      if (sv < SV) {
        try { if (s.getItem(backupKey(sv)) === null) s.setItem(backupKey(sv), raw); } catch (e) { /* 残せなくても変換は続ける */ }
        d = opts.migrate(d);
        save(d);
      }
      return d;
    }
    /** 読みこむ前に、古い版かどうかだけを見る（画面で「変換しました」と出すため） */
    function needsMigration() {
      const s = ls(); if (!s) return false;
      try { const raw = s.getItem(KEY); return !!raw && (Number(JSON.parse(raw).sv) || 1) < SV; } catch (e) { return false; }
    }
    function save(st) {
      const s = ls(); if (!s) return false;
      try { s.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { return false; }
    }
    /** 送信待ちに積む。SUPABASE が null のあいだは何もしない */
    function enqueue(op) {
      if (!SUPABASE) return false;
      const s = ls(); if (!s) return false;
      try { const q = JSON.parse(s.getItem(OUTBOX_KEY) || '[]'); q.push(op); s.setItem(OUTBOX_KEY, JSON.stringify(q)); return true; } catch (e) { return false; }
    }
    /** 送信待ちを送る。いまはつながないので送らない */
    function sync() { return Promise.resolve({ ok: false, reason: SUPABASE ? 'not_implemented' : 'local_only' }); }
    return { KEY, SV, backupKey, BACKUP_KEY: backupKey(1), OUTBOX_KEY, load, needsMigration, save, enqueue, sync, newId, today, isLinked, SUPABASE };
  }

  const api = { SUPABASE, createStore, newId, today, isLinked };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SharedStore = api;
})(typeof self !== 'undefined' ? self : this);
