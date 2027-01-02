/* ==========================================================================
   IPMAT Indore 2027 — Revision Cycle v5 (ZERO-LOOPHOLE PER-ATOM SYNC)
   Every single video, note, AB test level, and EUG layer is tracked as an
   EXACT boolean atom synced 2-way across ALL 5 tabs + Chapter Workspace:
     1. AB Videos (1.5× speed) → 2. Notes → 3. AB Test → 4. EUG Test
   Partial states render LIVE everywhere: crossed ✓ L2̶ L3̶, circled ◯ L4!
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "ipmat_indore_2027_v7";
  const LEGACY_KEY_V6 = "ipmat_indore_2027_v6";
  const LEGACY_KEY_V5 = "ipmat_indore_2027_v5";
  const LEGACY_KEY_V4 = "ipmat_indore_2027_v4";
  const VOLUMES = window.IPMAT_VOLUMES;
  const BASE_CHAPTERS = window.IPMAT_CHAPTERS;
  const QUOTES = window.IPMAT_QUOTES || [];
  const CFG = window.IPMAT_CONFIG;
  const CHAPTER_MAP = new Map(BASE_CHAPTERS.map(c => [c.id, c]));
  const VALID_TABS = ["today", "why", "dashboard", "journey", "chapters", "weekly"];

  /* -------------------- Date & Format Helpers -------------------- */
  const parseISO = str => { const [y, m, d] = str.split("-").map(Number); return new Date(y, m - 1, d); };
  const dateOnly = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fmtShort = d => (typeof d === "string" ? parseISO(d) : d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const fmtForecastDate = d => {
    const dt = typeof d === "string" ? parseISO(d) : d;
    const baseY = parseISO(CFG.startDate).getFullYear();
    return dt.toLocaleDateString("en-IN", dt.getFullYear() !== baseY ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });
  };
  const fmtDayShort = d => (typeof d === "string" ? parseISO(d) : d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const fmtFull = d => (typeof d === "string" ? parseISO(d) : d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const pct = x => `${Math.round((x || 0) * 100)}%`;
  const hrs = x => `${(Math.round(Math.max(0, x) * 10) / 10).toFixed(1)}h`;
  const matchChip = t => `<span class="chip ${ { Direct:"chip-direct", Partial:"chip-partial", Included:"chip-included", Separate:"chip-separate", Shared:"chip-shared" }[t] || "" }">${esc(t)}</span>`;

  /* -------------------- Sub-topic ↔ Flat Index Mapping -------------------- */
  function mapFlatVidToSub(ch, flatIdx) {
    let cur = flatIdx;
    for (const sub of ch.subTopics || []) {
      if (cur < sub.videos) return { subId: sub.id, localIdx: cur };
      cur -= sub.videos;
    }
    return null;
  }
  function getSubVidRange(ch, subId) {
    let offset = 0;
    for (const sub of ch.subTopics || []) {
      if (sub.id === subId) return { start: offset, end: offset + sub.videos, count: sub.videos };
      offset += sub.videos;
    }
    return { start: 0, end: 0, count: 0 };
  }
  function mapFlatAbToSub(ch, flatIdx) {
    let cur = flatIdx;
    for (const sub of ch.subTopics || []) {
      if (cur < sub.abLevels) return { subId: sub.id, localIdx: cur };
      cur -= sub.abLevels;
    }
    return null;
  }
  function getSubAbRange(ch, subId) {
    let offset = 0;
    for (const sub of ch.subTopics || []) {
      if (sub.id === subId) return { start: offset, end: offset + sub.abLevels, count: sub.abLevels };
      offset += sub.abLevels;
    }
    return { start: 0, end: 0, count: 0 };
  }

  /* -------------------- Per-Atom Helpers (SINGLE SOURCE OF TRUTH!) -------------------- */
  const getVidDoneCount = (ch, p) => (p.vidDone || []).filter(Boolean).length;
  const getSubVidDoneCount = (ch, p, subId) => {
    const r = getSubVidRange(ch, subId);
    let c = 0;
    for (let i = r.start; i < r.end; i++) if (p.vidDone[i]) c++;
    return c;
  };
  const setSubVidDoneCount = (ch, p, subId, count) => {
    const r = getSubVidRange(ch, subId);
    const clamped = Math.max(0, Math.min(r.count, count));
    for (let i = 0; i < r.count; i++) p.vidDone[r.start + i] = i < clamped;
  };
  const setFlatVidCount = (ch, p, count) => {
    const clamped = Math.max(0, Math.min(ch.videosTotal, count));
    for (let i = 0; i < ch.videosTotal; i++) p.vidDone[i] = i < clamped;
  };

  /* -------------------- Canonical Schedule Builder (Honest Daily Cap — ZERO Multi-Day Cramming!) -------------------- */
  function buildStageQueue(order, settings, progressMap) {
    const vidMin = settings.videoMinBase / settings.videoSpeed;
    const dailyCap = Math.max(0.25, Number(settings.dailyHours) || 2.5);
    const queue = [];
    for (const chId of order) {
      const ch = CHAPTER_MAP.get(chId);
      if (!ch) continue;
      const vol = VOLUMES.find(v => v.id === ch.volumeId);
      const bp = progressMap[chId] || {};

      // Stage 1: AB Videos — stays whole on ONE day if <= dailyCap; splits across real days if > dailyCap!
      const initV = ch.subTopics ? 0 : (ch.initialVideosDone || 0);
      if (ch.videosTotal - initV > 0) {
        const totalV = ch.videosTotal - initV;
        const hUnit = vidMin / 60;
        const labels = ch.subTopics
          ? ch.subTopics.flatMap(sub => Array.from({ length: sub.videos }, (_, i) => `${sub.name} #${i + 1}`))
          : Array.from({ length: ch.videosTotal }, (_, i) => `#${i + 1}`);
        queue.push({
          chapterId: ch.id, masterName: ch.masterName, volumeCode: vol.code,
          stage: "vid", stageLabel: "AB Videos", atomic: (totalV * hUnit) <= dailyCap + 0.08,
          startOffset: initV, total: totalV, labels,
          hrsPerUnit: hUnit, subName: ch.abVideoName || ch.masterName
        });
      }

      // Stage 2: Notes Revision — whole on ONE day if <= dailyCap; splits by exact page budget if > dailyCap (e.g. 92 pg or 20,000 pg)!
      const notesActual = Number(bp.notesActual ?? ch.notesActual) || 0;
      const notesEst = settings.includeEstNotes ? (Number(bp.notesEst ?? ch.notesEst) || 0) : 0;
      const totalPg = notesActual + notesEst;
      if (ch.kind === "qa" && !ch.isSharedAssessment && totalPg > 0) {
        const hUnit = settings.notesMinPerPage / 60;
        queue.push({
          chapterId: ch.id, masterName: ch.masterName, volumeCode: vol.code,
          stage: "note", stageLabel: "Notes", isNotes: true,
          atomic: (totalPg * hUnit) <= dailyCap + 0.08,
          startOffset: 0, total: totalPg, hrsPerUnit: hUnit
        });
      }

      // Stage 3: AB Topic Test — splits smoothly across days up to real daily capacity
      if (ch.abLevels > 0) {
        const labels = ch.subTopics
          ? ch.subTopics.flatMap(sub => Array.from({ length: sub.abLevels }, (_, i) => `${sub.name} L${i + 1}`))
          : Array.from({ length: ch.abLevels }, (_, i) => `L${i + 1}`);
        queue.push({
          chapterId: ch.id, masterName: ch.masterName, volumeCode: vol.code,
          stage: "ab", stageLabel: "AB Test", atomic: false,
          startOffset: 0, total: ch.abLevels, labels,
          hrsPerUnit: (settings.abMinPerAttempt * settings.abAvgAttempts) / 60,
          subName: ch.abTestName || ch.masterName
        });
      }

      // Stage 4: Entrance UG Test — whole if <= dailyCap; splits cleanly across real days when > dailyCap (no fake 1-day cramming!)
      if (ch.eugLevelNames.length > 0) {
        const totalE = ch.eugLevelNames.length;
        const hUnit = settings.eugMinPerLevel / 60;
        const labels = Array.from({ length: totalE }, (_, i) => `L${i + 1}`);
        queue.push({
          chapterId: ch.id, masterName: ch.masterName, volumeCode: vol.code,
          stage: "eug", stageLabel: "EUG Test", atomic: (totalE * hUnit) <= dailyCap + 0.08,
          startOffset: 0, total: totalE, labels,
          hrsPerUnit: hUnit,
          subName: ch.eugTestName || ch.eugLessonName || ch.masterName
        });
      }
    }
    return queue;
  }

  function packStageQueue(queue, capPerDay = 2.5, startStr = CFG.startDate, maxDays = 420) {
    const start = parseISO(startStr);
    const budget = Math.max(0.25, Number(capPerDay) || 2.5);
    const comboMax = budget + 0.08; // Real daily capacity (~5m rounding slack ONLY — ZERO +30m/day hidden overtime!)
    const days = [];
    let qIdx = 0, cursor = 0, dayNum = 1;

    while (qIdx < queue.length && dayNum <= maxDays) {
      const dt = addDays(start, dayNum - 1);
      const dk = dateKey(dt);
      const weekNum = Math.floor((dayNum - 1) / 7) + 1;
      let used = 0;
      const tasks = [];

      while (qIdx < queue.length) {
        const q = queue[qIdx];
        const stageHrs = q.total * q.hrsPerUnit;

        if (q.atomic && stageHrs <= comboMax) {
          if (tasks.length === 0 || (used + stageHrs <= comboMax)) {
            if (q.isNotes) {
              tasks.push({
                id: `${q.chapterId}:note:d${dayNum}:0-${q.total - 1}`,
                dateKey: dk, dayNum, weekNum,
                chapterId: q.chapterId, masterName: q.masterName, volumeCode: q.volumeCode,
                stage: "note", stageLabel: "Notes",
                indices: [], labels: [], units: q.total, totalPages: q.total,
                startPage: 1, endPage: q.total, hrsPerUnit: q.hrsPerUnit
              });
            } else {
              const indices = Array.from({ length: q.total }, (_, k) => q.startOffset + k);
              const labels = q.labels ? indices.map(i => q.labels[i]) : [];
              const id = `${q.chapterId}:${q.stage}:d${dayNum}:${indices[0]}-${indices[indices.length - 1]}`;
              tasks.push({
                id, dateKey: dk, dayNum, weekNum,
                chapterId: q.chapterId, masterName: q.masterName, volumeCode: q.volumeCode,
                stage: q.stage, stageLabel: q.stageLabel,
                indices, labels, units: q.total, hrsPerUnit: q.hrsPerUnit,
                subName: q.subName || q.masterName
              });
            }
            used += stageHrs; qIdx++; cursor = 0;
            if (used >= budget - 0.05) break;
          } else {
            break;
          }
        } else {
          // Multi-day realistic split respecting dailyHours budget
          const left = q.total - cursor;
          const free = Math.max(0, comboMax - used);
          let maxFit = Math.floor((free + 0.05) / q.hrsPerUnit);
          if (tasks.length === 0 && maxFit < 1) maxFit = 1;
          if (maxFit <= 0) break;
          const take = Math.min(left, maxFit);
          if (q.isNotes) {
            const startPage = cursor + 1, endPage = cursor + take;
            tasks.push({
              id: `${q.chapterId}:note:d${dayNum}:${cursor}-${endPage - 1}`,
              dateKey: dk, dayNum, weekNum,
              chapterId: q.chapterId, masterName: q.masterName, volumeCode: q.volumeCode,
              stage: "note", stageLabel: "Notes",
              indices: [], labels: [], units: take, totalPages: q.total,
              startPage, endPage, hrsPerUnit: q.hrsPerUnit
            });
          } else {
            const indices = Array.from({ length: take }, (_, k) => q.startOffset + cursor + k);
            const labels = q.labels ? indices.map(i => q.labels[i]) : [];
            const id = `${q.chapterId}:${q.stage}:d${dayNum}:${indices[0]}-${indices[indices.length - 1]}`;
            tasks.push({
              id, dateKey: dk, dayNum, weekNum,
              chapterId: q.chapterId, masterName: q.masterName, volumeCode: q.volumeCode,
              stage: q.stage, stageLabel: q.stageLabel,
              indices, labels, units: take, hrsPerUnit: q.hrsPerUnit,
              subName: q.subName || q.masterName
            });
          }
          used += take * q.hrsPerUnit;
          cursor += take;
          if (cursor >= q.total) { qIdx++; cursor = 0; }
          if (used >= budget - 0.05) break;
        }
      }
      days.push({ dayNum, dateKey: dk, weekNum, usedHrs: used, tasks });
      dayNum++;
    }
    let overflowHrs = 0;
    if (qIdx < queue.length) {
      overflowHrs += (queue[qIdx].total - cursor) * queue[qIdx].hrsPerUnit;
      for (let i = qIdx + 1; i < queue.length; i++) overflowHrs += queue[i].total * queue[i].hrsPerUnit;
    }
    days.overflowHrs = overflowHrs;
    days.overflowDays = overflowHrs > 0 ? Math.ceil(overflowHrs / budget) : 0;
    return days;
  }

  function buildMasterSchedule(order, settings, progressMap) {
    const queue = buildStageQueue(order, settings, progressMap);
    const effDaily = ((Number(settings.dailyHours) || 2.5) * (Number(settings.daysPerWeek) || 7)) / 7;
    return packStageQueue(queue, effDaily, CFG.startDate, 420);
  }

  /* -------------------- State Factory & Migration (v4 → v5 Lossless!) -------------------- */
  function createDefaultState() {
    const progress = {};
    const order = BASE_CHAPTERS.map(c => c.id);
    const settings = { ...CFG.defaultSettings };
    for (const ch of BASE_CHAPTERS) {
      const initV = ch.subTopics ? 0 : (ch.initialVideosDone || 0);
      progress[ch.id] = {
        vidDone: Array.from({ length: ch.videosTotal }, (_, i) => i < initV),
        notesActual: ch.notesActual, notesEst: ch.notesEst, notesDone: false,
        abDone: new Array(ch.abLevels).fill(false),
        eugDone: new Array(ch.eugLevelNames.length).fill(false)
      };
    }
    const realToday = dateKey();
    const masterSchedule = buildMasterSchedule(order, settings, progress);
    const todayDay = masterSchedule.find(d => d.dateKey === realToday);
    return {
      version: 7,
      activeTab: "today",
      selectedWeek: todayDay ? todayDay.weekNum : 1,
      quoteIdx: 0,
      order, settings, progress, masterSchedule,
      showedUpDates: []
    };
  }
  const WPME = window.WPME_BOOK || { bufferTotalPages: 1600, actualTotalPages: 1406, sections: [], units: [] };
  const WPME_CORE = WPME.units.filter(u => u.passes >= 2);
  function createDefaultWpme() {
    return {
      pass1Done: new Array(WPME.units.length).fill(false),
      pass2Done: new Array(WPME_CORE.length).fill(false),
      pass3Done: new Array(WPME_CORE.length).fill(false),
      extraPages: 0,
      pagesLoggedByDate: {},
      habitsByDate: {}
    };
  }
  function normalizeWpme(raw) {
    const d = createDefaultWpme();
    if (!raw || typeof raw !== "object") return d;
    return {
      pass1Done: Array.from({ length: WPME.units.length }, (_, i) => Boolean(raw.pass1Done?.[i])),
      pass2Done: Array.from({ length: WPME_CORE.length }, (_, i) => Boolean(raw.pass2Done?.[i])),
      pass3Done: Array.from({ length: WPME_CORE.length }, (_, i) => Boolean(raw.pass3Done?.[i])),
      extraPages: Math.max(0, Number(raw.extraPages) || 0),
      pagesLoggedByDate: (raw.pagesLoggedByDate && typeof raw.pagesLoggedByDate === "object") ? { ...raw.pagesLoggedByDate } : {},
      habitsByDate: (raw.habitsByDate && typeof raw.habitsByDate === "object") ? { ...raw.habitsByDate } : {}
    };
  }

  function loadState() {
    try {
      const raw7 = localStorage.getItem(STORAGE_KEY);
      const raw6 = !raw7 ? localStorage.getItem(LEGACY_KEY_V6) : null;
      const raw5 = !raw7 && !raw6 ? localStorage.getItem(LEGACY_KEY_V5) : null;
      const raw4 = !raw7 && !raw6 && !raw5 ? localStorage.getItem(LEGACY_KEY_V4) : null;
      const raw = raw7 || raw6 || raw5 || raw4;
      const migrating = !raw7 && Boolean(raw6 || raw5 || raw4);
      const migratingOldPreV6 = !raw7 && !raw6 && Boolean(raw5 || raw4);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      const merged = {
        ...def, ...parsed,
        settings: { ...def.settings, ...(parsed.settings || {}), ...(migrating ? { glassMode: "frosted", glassAlpha: 0.34, glassBlur: 12 } : {}) },
        showedUpDates: Array.isArray(parsed.showedUpDates) ? parsed.showedUpDates : []
      };
      const seen = new Set();
      merged.order = (parsed.order || []).filter(id => CHAPTER_MAP.has(id) && !seen.has(id) && seen.add(id));

      for (const ch of BASE_CHAPTERS) {
        if (!seen.has(ch.id)) merged.order.push(ch.id);
        const oldP = parsed.progress?.[ch.id] || {};
        const defP = def.progress[ch.id];

        // Normalize vidDone (on pre-v6 migration, reset Profit & Loss videos to 0/22 per user confirmation)
        let vidDone;
        if (migratingOldPreV6 && ch.id === "profit-loss") {
          vidDone = defP.vidDone;
        } else if (Array.isArray(oldP.vidDone) && oldP.vidDone.length === ch.videosTotal) {
          vidDone = oldP.vidDone.map(Boolean);
        } else if (ch.subTopics && oldP.subVideos) {
          vidDone = new Array(ch.videosTotal).fill(false);
          let off = 0;
          for (const sub of ch.subTopics) {
            const cnt = Math.min(sub.videos, Number(oldP.subVideos[sub.id]) || 0);
            for (let i = 0; i < cnt; i++) vidDone[off + i] = true;
            off += sub.videos;
          }
        } else if (typeof oldP.videosDone === "number") {
          vidDone = Array.from({ length: ch.videosTotal }, (_, i) => i < oldP.videosDone);
        } else {
          vidDone = defP.vidDone;
        }

        // Normalize abDone (including subAb → flat!)
        let abDone;
        if (Array.isArray(oldP.abDone) && oldP.abDone.length === ch.abLevels && !ch.subTopics) {
          abDone = oldP.abDone.map(Boolean);
        } else if (ch.subTopics && oldP.subAb) {
          abDone = [];
          for (const sub of ch.subTopics) {
            const a = Array.isArray(oldP.subAb[sub.id]) ? oldP.subAb[sub.id] : [];
            for (let i = 0; i < sub.abLevels; i++) abDone.push(Boolean(a[i]));
          }
        } else if (Array.isArray(oldP.abDone) && oldP.abDone.length === ch.abLevels) {
          abDone = oldP.abDone.map(Boolean);
        } else {
          abDone = defP.abDone;
        }

        // Normalize eugDone
        const eugDone = Array.from({ length: ch.eugLevelNames.length }, (_, i) => Boolean((oldP.eugDone || [])[i]));

        merged.progress[ch.id] = {
          vidDone,
          notesActual: Number(oldP.notesActual ?? defP.notesActual) || 0,
          notesEst: Number(oldP.notesEst ?? defP.notesEst) || 0,
          notesDone: Boolean(oldP.notesDone),
          abDone, eugDone
        };
      }

      // Always rebuild schedule labels cleanly with v7 whole-stage shape (keeps fixed 1 Jan start!)
      merged.masterSchedule = buildMasterSchedule(merged.order, merged.settings, merged.progress);
      merged.wpme = normalizeWpme(parsed.wpme);
      merged.version = 7;
      return merged;
    } catch {
      const def = createDefaultState();
      def.wpme = createDefaultWpme();
      return def;
    }
  }

  let state = loadState();
  if (!state.wpme) state.wpme = createDefaultWpme();
  let filterState = { search: "", volume: "all", match: "all", status: "all", redOnly: false };
  let chaptersSubMode = "ipmat"; // "ipmat" | "wpme"
  let wpmeFilter = "all";
  let wpmeSearch = "";
  let detailChapterId = null;
  let detailReturnTab = "today";
  let detailStage = "note";
  let pendingFlashDateKey = null;
  const tabScrollY = new Map();
  const saveState = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} };

  /* -------------------- WORD POWER MADE EASY (1,600 BUFFER / 47 SESSIONS ×3 + END ×1) -------------------- */
  function getWpmeQueue() {
    const w = state.wpme || createDefaultWpme();
    const q = [];
    WPME.units.forEach((u, i) => q.push({ pass: 1, key: `p1:${i}`, passIdx: i, unit: u, done: Boolean(w.pass1Done[i]) }));
    WPME_CORE.forEach((u, i) => q.push({ pass: 2, key: `p2:${i}`, passIdx: i, unit: u, done: Boolean(w.pass2Done[i]) }));
    WPME_CORE.forEach((u, i) => q.push({ pass: 3, key: `p3:${i}`, passIdx: i, unit: u, done: Boolean(w.pass3Done[i]) }));
    return q;
  }
  function getWpmeStats(todayKey = dateKey()) {
    const w = state.wpme || createDefaultWpme();
    const queue = getWpmeQueue();
    const totalBlocks = queue.length;
    const blocksDone = queue.filter(b => b.done).length;
    const sessionPagesDone = queue.reduce((s, b) => s + (b.done ? b.unit.pages : 0), 0);
    const extraPages = Math.max(0, Number(w.extraPages) || 0);
    const bookPagesDone = Math.min(WPME.actualTotalPages, sessionPagesDone + extraPages);
    const bookPagesRem = Math.max(0, WPME.actualTotalPages - bookPagesDone);
    const bufferTotal = WPME.bufferTotalPages || 1600;
    const bufferPagesRem = bookPagesRem === 0 ? 0 : Math.round((bookPagesRem / WPME.actualTotalPages) * bufferTotal);
    const todayD = dateOnly(new Date());
    const baseDate = todayD > parseISO(CFG.startDate) ? todayD : parseISO(CFG.startDate);
    const daysToApr1 = Math.max(1, Math.round((parseISO(CFG.targetDate) - baseDate) / 86400000) + 1);
    const dailyTarget = bufferPagesRem === 0 ? 0 : Math.max(1, Math.ceil(bufferPagesRem / daysToApr1));
    const todayLogged = Math.max(0, Number(w.pagesLoggedByDate[todayKey]) || 0);
    const todayGoalRem = Math.max(0, dailyTarget - todayLogged);

    const pending = queue.filter(b => !b.done);
    const todayQueue = [];
    if (pending.length) {
      if (todayGoalRem > 0) {
        let acc = 0;
        for (const item of pending) {
          todayQueue.push(item);
          acc += item.unit.pages;
          if (acc >= todayGoalRem) break;
        }
      } else {
        todayQueue.push(pending[0]);
      }
    }
    const p1Done = w.pass1Done.filter(Boolean).length;
    const p2Done = w.pass2Done.filter(Boolean).length;
    const p3Done = w.pass3Done.filter(Boolean).length;
    const curPass = pending[0]?.pass || 4;
    const todayHabits = w.habitsByDate[todayKey] || {};
    const habitStreak = key => {
      let c = 0;
      for (let k = 0; k < 7; k++) {
        if (w.habitsByDate[dateKey(addDays(new Date(), -k))]?.[key]) c++;
      }
      return c;
    };
    return {
      queue, pending, todayQueue, totalBlocks, blocksDone,
      sessionPagesDone, extraPages, bookPagesDone, bookPagesRem,
      bufferTotal, bufferPagesRem, bufferPagesDone: bufferTotal - bufferPagesRem,
      daysToApr1, dailyTarget, todayLogged, todayGoalRem,
      p1Done, p1Total: w.pass1Done.length, p2Done, p2Total: w.pass2Done.length, p3Done, p3Total: w.pass3Done.length,
      curPass, todayHabits, calc7: habitStreak("calc"), rote7: habitStreak("rote")
    };
  }
  function toggleWpmePass(pass, passIdx) {
    const w = state.wpme || (state.wpme = createDefaultWpme());
    const arr = pass === 1 ? w.pass1Done : (pass === 2 ? w.pass2Done : w.pass3Done);
    const unit = pass === 1 ? WPME.units[passIdx] : WPME_CORE[passIdx];
    if (!arr || !unit || passIdx < 0 || passIdx >= arr.length) return;
    const nextVal = !arr[passIdx];
    arr[passIdx] = nextVal;
    const tk = dateKey();
    w.pagesLoggedByDate[tk] = Math.max(0, (Number(w.pagesLoggedByDate[tk]) || 0) + (nextVal ? unit.pages : -unit.pages));
    if (nextVal && !state.showedUpDates.includes(tk)) state.showedUpDates.push(tk);
    saveState(); renderAllViews();
    if (nextVal) {
      launchHearts(14);
      showToast(`✓ WPME Pass ${pass} · ${unit.label} (${unit.pages} pg) logged!`);
    } else {
      showToast(`Unchecked WPME Pass ${pass} · ${unit.label}`);
    }
  }
  function adjustWpmeTodayPages(delta) {
    const w = state.wpme || (state.wpme = createDefaultWpme());
    const tk = dateKey();
    const prevExtra = Math.max(0, Number(w.extraPages) || 0);
    const nextExtra = Math.max(0, prevExtra + delta);
    const applied = nextExtra - prevExtra;
    if (applied === 0 && delta < 0 && (Number(w.pagesLoggedByDate[tk]) || 0) <= 0) return;
    w.extraPages = nextExtra;
    w.pagesLoggedByDate[tk] = Math.max(0, (Number(w.pagesLoggedByDate[tk]) || 0) + delta);
    if (delta > 0 && !state.showedUpDates.includes(tk)) state.showedUpDates.push(tk);
    saveState(); renderAllViews();
  }
  function toggleDailyHabit(habitKey) {
    const w = state.wpme || (state.wpme = createDefaultWpme());
    const tk = dateKey();
    const dayObj = w.habitsByDate[tk] || (w.habitsByDate[tk] = {});
    const nowOn = !dayObj[habitKey];
    dayObj[habitKey] = nowOn;
    if (nowOn && !state.showedUpDates.includes(tk)) state.showedUpDates.push(tk);
    saveState(); renderAllViews();
    if (nowOn) launchHearts(12);
  }

  /* -------------------- LIVE TASK STATUS ENGINE (Powers Every Single Badge, Bar & Chip!) -------------------- */
  function getTaskStatus(task) {
    const ch = CHAPTER_MAP.get(task.chapterId);
    const p = state.progress[ch.id];

    if (task.stage === "vid") {
      const done = task.indices.filter(i => Boolean(p.vidDone[i])).length;
      const total = task.indices.length;
      const rem = total - done;
      const vidMin = state.settings.videoMinBase / state.settings.videoSpeed;
      return {
        state: done === 0 ? "todo" : (done >= total ? "done" : "partial"),
        done, total, rem,
        totalHrs: (total * vidMin) / 60,
        remHrs: (rem * vidMin) / 60,
        chips: []
      };
    }

    if (task.stage === "note") {
      const pgTotal = (Number(p.notesActual) || 0) + (state.settings.includeEstNotes ? (Number(p.notesEst) || 0) : 0);
      const isSlice = Boolean(task.totalPages && task.totalPages > task.units);
      const pg = isSlice ? task.units : pgTotal;
      const tHrs = (pg * state.settings.notesMinPerPage) / 60;
      const done = Boolean(p.notesDone);
      return {
        state: done ? "done" : "todo",
        done: done ? 1 : 0, total: 1, rem: done ? 0 : 1,
        pg, totalHrs: tHrs, remHrs: done ? 0 : tHrs,
        pgTag: isSlice
          ? `pp. ${task.startPage}–${task.endPage} of ${task.totalPages}`
          : (p.notesEst > 0 && state.settings.includeEstNotes
              ? (p.notesActual > 0 ? `${p.notesActual} actual + ${p.notesEst} est.` : `~${p.notesEst} est.`)
              : `${p.notesActual} actual`),
        chips: []
      };
    }

    if (task.stage === "ab" || task.stage === "eug") {
      const arr = task.stage === "ab" ? p.abDone : p.eugDone;
      const chips = task.indices.map((atomIdx, k) => ({
        atomIdx,
        label: task.labels[k] || `L${atomIdx + 1}`,
        done: Boolean(arr[atomIdx])
      }));
      const done = chips.filter(c => c.done).length;
      const total = chips.length;
      const rem = total - done;
      const hUnit = task.stage === "ab"
        ? (state.settings.abMinPerAttempt * state.settings.abAvgAttempts) / 60
        : state.settings.eugMinPerLevel / 60;
      return {
        state: done === 0 ? "todo" : (done >= total ? "done" : "partial"),
        done, total, rem,
        totalHrs: total * hUnit,
        remHrs: rem * hUnit,
        chips
      };
    }

    return { state: "todo", done: 0, total: 1, rem: 1, totalHrs: 0, remHrs: 0, chips: [] };
  }

  function findTaskById(taskId) {
    for (const day of state.masterSchedule) {
      const hit = day.tasks.find(t => t.id === taskId);
      if (hit) return hit;
    }
    return null;
  }

  // Toggle ONE SINGLE level chip (e.g. just L2 or just L4) right inside Today or Weekly!
  function toggleAtom(taskId, atomIdx) {
    const task = findTaskById(taskId); if (!task) return;
    const ch = CHAPTER_MAP.get(task.chapterId); if (!ch) return;
    const p = state.progress[ch.id];
    const wasDone = getChapterStats(ch).isComplete;
    let nowOn = false;

    if (task.stage === "ab") { p.abDone[atomIdx] = !p.abDone[atomIdx]; nowOn = p.abDone[atomIdx]; }
    else if (task.stage === "eug") { p.eugDone[atomIdx] = !p.eugDone[atomIdx]; nowOn = p.eugDone[atomIdx]; }
    else if (task.stage === "vid") { p.vidDone[atomIdx] = !p.vidDone[atomIdx]; nowOn = p.vidDone[atomIdx]; }

    if (nowOn) { const tk = dateKey(); if (!state.showedUpDates.includes(tk)) state.showedUpDates.push(tk); }
    const isNowDone = getChapterStats(ch).isComplete;
    saveState(); renderAllViews();
    if (nowOn) launchHearts(isNowDone && !wasDone ? 36 : 12);
    showToast(nowOn
      ? (isNowDone && !wasDone ? `♥ ${ch.masterName} cycle complete!` : `✓ Synced ${ch.masterName} level everywhere`)
      : `Unchecked ${ch.masterName} level across all tabs`);
  }

  // Toggle entire task row (when partial → completes remaining atoms! when done → reverts slice!)
  function toggleWholeTask(taskId) {
    const task = findTaskById(taskId); if (!task) return;
    const ch = CHAPTER_MAP.get(task.chapterId); if (!ch) return;
    const p = state.progress[ch.id];
    const ts = getTaskStatus(task);
    const wasDone = getChapterStats(ch).isComplete;
    const makeDone = ts.state !== "done";

    if (task.stage === "vid") { for (const i of task.indices) p.vidDone[i] = makeDone; }
    else if (task.stage === "note") { p.notesDone = makeDone; }
    else if (task.stage === "ab") { for (const i of task.indices) p.abDone[i] = makeDone; }
    else if (task.stage === "eug") { for (const i of task.indices) p.eugDone[i] = makeDone; }

    if (makeDone) { const tk = dateKey(); if (!state.showedUpDates.includes(tk)) state.showedUpDates.push(tk); }
    const isNowDone = getChapterStats(ch).isComplete;
    saveState(); renderAllViews();
    if (makeDone) {
      launchHearts(isNowDone && !wasDone ? 36 : 16);
      showToast(isNowDone && !wasDone ? `♥ ${ch.masterName} cycle complete!` : `✓ ${task.masterName} · ${task.stageLabel} synced everywhere`);
    } else {
      showToast(`Undone across all tabs — ${task.masterName}`);
    }
  }

  /* -------------------- Chapter & Global Stats -------------------- */
  const getOrderedChapters = () => state.order.map(id => CHAPTER_MAP.get(id)).filter(Boolean);
  const getNotesTotal = (ch, p) => (Number(p.notesActual) || 0) + (state.settings.includeEstNotes ? (Number(p.notesEst) || 0) : 0);

  function getChapterStats(ch) {
    const p = state.progress[ch.id];
    const videosDone = getVidDoneCount(ch, p);
    const abDoneCount = p.abDone.filter(Boolean).length;
    const eugDoneCount = p.eugDone.filter(Boolean).length;
    const notesTotal = getNotesTotal(ch, p);
    const vidApp = ch.videosTotal > 0, noteApp = notesTotal > 0, abApp = ch.abLevels > 0, eugApp = ch.eugLevelNames.length > 0;
    const vidPct = vidApp ? videosDone / ch.videosTotal : 1;
    const notePct = noteApp ? (p.notesDone ? 1 : 0) : 1;
    const abPct = abApp ? abDoneCount / ch.abLevels : 1;
    const eugPct = eugApp ? eugDoneCount / ch.eugLevelNames.length : 1;
    const app = [];
    if (vidApp) app.push(vidPct); if (noteApp) app.push(notePct); if (abApp) app.push(abPct); if (eugApp) app.push(eugPct);
    const overallPct = app.length ? app.reduce((a, b) => a + b, 0) / app.length : 1;
    return {
      videosDone, videosTotal: ch.videosTotal, videosRem: Math.max(0, ch.videosTotal - videosDone),
      notesActualTotal: Number(p.notesActual) || 0, notesEstTotal: Number(p.notesEst) || 0, notesTotal,
      notesDone: p.notesDone, notesRem: noteApp && !p.notesDone ? notesTotal : 0,
      abDoneCount, abTotal: ch.abLevels, abRem: Math.max(0, ch.abLevels - abDoneCount),
      eugDoneCount, eugTotal: ch.eugLevelNames.length, eugRem: Math.max(0, ch.eugLevelNames.length - eugDoneCount),
      vidApp, noteApp, abApp, eugApp, vidPct, notePct, abPct, eugPct,
      overallPct, isComplete: app.every(x => x >= 1)
    };
  }

  function getGlobalStats() {
    let vidDone = 0, vidTotal = 0, qaVidDone = 0, qaVidTotal = 0, lrdiVidDone = 0, lrdiVidTotal = 0;
    let noteDone = 0, noteTotal = 0, actualPg = 0, estPg = 0;
    let abDone = 0, abTotal = 0, eugDone = 0, eugTotal = 0, chDone = 0;
    for (const ch of getOrderedChapters()) {
      const s = getChapterStats(ch);
      vidDone += s.videosDone; vidTotal += s.videosTotal;
      if (ch.kind === "qa") { qaVidDone += s.videosDone; qaVidTotal += s.videosTotal; }
      else { lrdiVidDone += s.videosDone; lrdiVidTotal += s.videosTotal; }
      actualPg += s.notesActualTotal; estPg += s.notesEstTotal; noteTotal += s.notesTotal;
      if (s.notesDone) noteDone += s.notesTotal;
      abDone += s.abDoneCount; abTotal += s.abTotal;
      eugDone += s.eugDoneCount; eugTotal += s.eugTotal;
      if (s.isComplete) chDone++;
    }
    const vidPct = vidTotal ? vidDone / vidTotal : 0;
    const notePct = noteTotal ? noteDone / noteTotal : 0;
    const abPct = abTotal ? abDone / abTotal : 0;
    const eugPct = eugTotal ? eugDone / eugTotal : 0;
    return {
      vidDone, vidTotal, qaVidDone, qaVidTotal, lrdiVidDone, lrdiVidTotal,
      noteDone, noteTotal, actualPg, estPg, abDone, abTotal, eugDone, eugTotal,
      chDone, chTotal: BASE_CHAPTERS.length, vidPct, notePct, abPct, eugPct,
      totalPct: (vidPct + notePct + abPct + eugPct) / 4
    };
  }

  function calcRemainingHours(override = {}) {
    const s = { ...state.settings, ...override };
    const vidMin = s.videoMinBase / s.videoSpeed;
    let hVid = 0, hNote = 0, hAb = 0, hEug = 0;
    for (const ch of getOrderedChapters()) {
      const st = getChapterStats(ch);
      hVid  += (st.videosRem * vidMin) / 60;
      hNote += (st.notesRem * s.notesMinPerPage) / 60;
      hAb   += (st.abRem * s.abMinPerAttempt * s.abAvgAttempts) / 60;
      hEug  += (st.eugRem * s.eugMinPerLevel) / 60;
    }
    return { hVid, hNote, hAb, hEug, total: hVid + hNote + hAb + hEug };
  }

  function computeFinishProjection(abAvgAttempts = state.settings.abAvgAttempts, dailyHrsOverride = null) {
    const start = parseISO(CFG.startDate), today = dateOnly(new Date());
    const baseDate = today > start ? today : start;
    const baseKey = dateKey(baseDate);
    const simDaily = Math.max(0.25, Number(dailyHrsOverride ?? state.settings.dailyHours) || 2.5);
    const effDaily = simDaily * ((Number(state.settings.daysPerWeek) || 7) / 7);
    const rem = calcRemainingHours({ abAvgAttempts });
    const daysNeeded = rem.total <= 0.001 ? 0 : Math.max(1, Math.ceil((rem.total - 1e-6) / effDaily));
    const finishDate = daysNeeded === 0 ? baseDate : addDays(baseDate, daysNeeded - 1);
    return { baseKey, baseDate, effDaily, totalHrs: rem.total, daysNeeded, finishDate };
  }
  function computeFinishDate(abAvgAttempts = state.settings.abAvgAttempts, dailyHrsOverride = null) {
    return computeFinishProjection(abAvgAttempts, dailyHrsOverride).finishDate;
  }

  function getWeeksFromSchedule() {
    const map = new Map();
    for (const day of state.masterSchedule) {
      if (!map.has(day.weekNum)) map.set(day.weekNum, { num: day.weekNum, days: [] });
      map.get(day.weekNum).days.push(day);
    }
    return Array.from(map.values()).map(w => {
      const allTasks = w.days.flatMap(d => d.tasks);
      const start = w.days[0].dateKey, end = w.days[w.days.length - 1].dateKey;
      const totalHrs = allTasks.reduce((a, t) => a + getTaskStatus(t).totalHrs, 0);
      const remHrs = allTasks.reduce((a, t) => a + getTaskStatus(t).remHrs, 0);
      return { num: w.num, start, end, days: w.days, allTasks, totalHrs, remHrs, overDeadline: start > CFG.targetDate };
    });
  }

  /* -------------------- Shared Dynamic Task Row Renderer (Today + Weekly!) -------------------- */
  function renderInteractiveDetail(task, ts) {
    if (task.stage === "vid") {
      const first = task.indices[0] + 1, last = task.indices[task.indices.length - 1] + 1;
      const rng = task.units === 1 ? `Video #${first}` : `Videos #${first}–${last} (${task.units} vids)`;
      const bar = ts.state === "partial"
        ? `<div class="inline-vid-prog"><div class="prog-bar"><div class="prog-fill" style="width:${Math.round(ts.done / ts.total * 100)}%;background:linear-gradient(90deg,#fbbf24,#fb923c)"></div></div><span>${ts.done}/${ts.total} watched · ${ts.rem} left</span></div>`
        : "";
      return `<div class="tt-detail">AfterBoards · ${esc(task.subName)} · ${rng}</div>${bar}`;
    }
    if (task.stage === "note") {
      return `<div class="tt-detail">Notebook revision · ${ts.pg} pg (${ts.pgTag})</div>`;
    }
    if (task.stage === "ab" || task.stage === "eug") {
      const plat = task.stage === "ab" ? "AfterBoards" : "Entrance UG";
      const isPartial = ts.state === "partial";
      const chipsHtml = ts.chips.map(c => {
        if (c.done) {
          return `<button class="lvl-chip done" data-atom-task="${task.id}" data-atom-idx="${c.atomIdx}" title="Click to undo ${esc(c.label)}">${esc(c.label)}</button>`;
        }
        return `<button class="lvl-chip todo ${isPartial ? "spotlight" : ""}" data-atom-task="${task.id}" data-atom-idx="${c.atomIdx}" title="Click to mark ${esc(c.label)} done">${esc(c.label)}</button>`;
      }).join("");
      return `<div class="tt-detail">${plat} · ${esc(task.subName)}${isPartial ? ` · <strong style="color:#fde68a;">${ts.rem} left!</strong>` : ""}</div><div class="inline-chips">${chipsHtml}</div>`;
    }
    return "";
  }

  function renderTodayTaskCard(it, num, numClass = "") {
    const ts = getTaskStatus(it);
    const badge = ts.state === "done" ? "✓" : (ts.state === "partial" ? `${ts.done}/${ts.total}` : num);
    const btnLbl = ts.state === "done" ? "✓ Undo" : (ts.state === "partial" ? `Finish ${ts.rem}` : "Done");
    const hrsTxt = ts.state === "done" ? hrs(ts.totalHrs) : (ts.state === "partial" ? `${hrs(ts.remHrs)} left` : hrs(ts.totalHrs));
    return `
      <div class="today-task ${ts.state === "done" ? "is-done" : (ts.state === "partial" ? "is-partial" : "")}">
        <div class="step-num ${numClass} tabular" style="${ts.state === "partial" ? "font-size:10px;" : ""}">${badge}</div>
        <div class="tt-body" data-open-ch="${it.chapterId}" data-stage="${it.stage}">
          <div class="tt-top">
            <span class="tt-name">${esc(it.masterName)}</span>
            <span class="stage-pill ${it.stage}">${it.stageLabel}</span>
          </div>
          ${renderInteractiveDetail(it, ts)}
        </div>
        <div class="tt-actions">
          <span class="tt-hrs tabular">${hrsTxt}</span>
          <button class="done-btn is-sm ${ts.state === "done" ? "is-undo" : ""}" data-sync-task="${it.id}">${btnLbl}</button>
        </div>
      </div>`;
  }

  /* -------------------- Hearts, Toast & Live Clock -------------------- */
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }
  function launchHearts(count = 20) {
    const c = document.getElementById("confetti-canvas"), ctx = c.getContext("2d");
    const W = (c.width = innerWidth), H = (c.height = innerHeight);
    const cols = ["#f472b6","#fb7185","#fb923c","#fbbf24","#fda4af","#f9a8d4"];
    const pts = Array.from({ length: count }, () => ({ x: W*0.5+(Math.random()-0.5)*260, y: H*0.44, vx: (Math.random()-0.5)*9, vy: -Math.random()*8-2.5, s: 9+Math.random()*7, c: cols[Math.floor(Math.random()*cols.length)], a: 1, r: (Math.random()-0.5)*0.6 }));
    let f = 0;
    const drawHeart = (x, y, s) => {
      ctx.beginPath(); ctx.moveTo(x, y + s*0.35);
      ctx.bezierCurveTo(x, y, x-s*0.55, y, x-s*0.55, y+s*0.32);
      ctx.bezierCurveTo(x-s*0.55, y+s*0.68, x, y+s*0.9, x, y+s*1.1);
      ctx.bezierCurveTo(x, y+s*0.9, x+s*0.55, y+s*0.68, x+s*0.55, y+s*0.32);
      ctx.bezierCurveTo(x+s*0.55, y, x, y, x, y+s*0.35); ctx.fill();
    };
    const step = () => {
      ctx.clearRect(0, 0, W, H); let alive = false;
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.22; p.a -= 0.014;
        if (p.a > 0.02 && p.y < H + 30) { alive = true; ctx.save(); ctx.globalAlpha = p.a; ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; drawHeart(0, -p.s*0.5, p.s); ctx.restore(); }
      }
      if (alive && ++f < 95) requestAnimationFrame(step); else ctx.clearRect(0, 0, W, H);
    };
    requestAnimationFrame(step);
  }
  const launchConfetti = () => { if (state.settings.confetti) launchHearts(38); };

  function updateClock() {
    const now = new Date();
    const rem = Math.max(0, new Date(2027, 3, 1, 0, 0, 0).getTime() - now.getTime());
    const d = Math.floor(rem/86400000), h = Math.floor((rem%86400000)/3600000), m = Math.floor((rem%3600000)/60000), s = Math.floor((rem%60000)/1000);
    const pad = n => String(n).padStart(2, "0");
    const hdr = document.querySelector("#header-countdown strong"); if (hdr) hdr.textContent = `${d}d`;
    document.querySelectorAll("[data-cd-d]").forEach(n => n.textContent = d);
    document.querySelectorAll("[data-cd-h]").forEach(n => n.textContent = pad(h));
    document.querySelectorAll("[data-cd-m]").forEach(n => n.textContent = pad(m));
    document.querySelectorAll("[data-cd-s]").forEach(n => n.textContent = pad(s));
    const el = document.getElementById("today-live-clock");
    if (el) el.textContent = `${now.toLocaleDateString("en-IN", { weekday:"short", day:"numeric", month:"short" })} · ${now.toLocaleTimeString("en-IN", { hour:"numeric", minute:"2-digit", second:"2-digit" })}`;
  }

  /* -------------------- Wire Interactive Atom & Task Events Inside Any Container -------------------- */
  function bindTaskEvents(root, returnTab) {
    root.querySelectorAll("[data-atom-task]").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      toggleAtom(b.dataset.atomTask, Number(b.dataset.atomIdx));
    }));
    root.querySelectorAll("[data-sync-task]").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      toggleWholeTask(b.dataset.syncTask);
    }));
    root.querySelectorAll("[data-open-ch]").forEach(b => b.addEventListener("click", () => {
      openChapter(b.dataset.openCh, returnTab, b.dataset.stage);
    }));
  }

  /* -------------------- TAB 1: TODAY -------------------- */
  function renderToday() {
    const el = document.getElementById("view-today");
    const realToday = dateKey();
    const isPreStart = realToday < CFG.startDate;
    const activeDay = isPreStart
      ? state.masterSchedule[0]
      : (state.masterSchedule.find(d => d.dateKey === realToday) || state.masterSchedule[state.masterSchedule.length - 1]);
    const nextKey = dateKey(addDays(parseISO(activeDay.dateKey), 1));
    const nextDay = state.masterSchedule.find(d => d.dateKey === nextKey) || null;
    const weeks = getWeeksFromSchedule();
    const activeWeek = weeks.find(w => w.num === activeDay.weekNum) || weeks[0];

    const backlogTasks = isPreStart ? [] : state.masterSchedule
      .filter(d => d.dateKey < realToday)
      .flatMap(d => d.tasks.filter(t => getTaskStatus(t).state !== "done"));

    const quote = QUOTES[state.quoteIdx % QUOTES.length];
    const d1Stats = activeDay.tasks.map(getTaskStatus);
    const d1Done = d1Stats.filter(s => s.state === "done").length;
    const d1Part = d1Stats.filter(s => s.state === "partial").length;
    const d1RemHrs = d1Stats.reduce((a, s) => a + s.remHrs, 0);

    const last7 = [];
    for (let k = 6; k >= 0; k--) last7.push(state.showedUpDates.includes(dateKey(addDays(new Date(), -k))));
    const shownUp = last7.filter(Boolean).length;

    const daysToStart = Math.max(0, Math.round((parseISO(CFG.startDate) - dateOnly(new Date())) / 86400000));
    const primaryHeading = isPreStart ? `Due on ${fmtShort(activeDay.dateKey)} (Day 1)` : `Do Today · ${fmtShort(activeDay.dateKey)}`;
    const nextHeading = isPreStart ? `Next · ${fmtShort(nextDay.dateKey)} (Day 2)` : `Tomorrow · ${fmtShort(nextDay.dateKey)}`;

    const backlogBlock = backlogTasks.length ? `
      <div class="lane-card glass backlog-lane" style="margin-bottom:14px;">
        <div class="lane-header">
          <h3>⏰ Backlog (Unfinished)</h3>
          <span class="lane-tag backlog tabular">${backlogTasks.length} pending</span>
        </div>
        <div class="today-list">
          ${backlogTasks.slice(0, 6).map(it => renderTodayTaskCard(it, "!", "")).join("")}
        </div>
        ${backlogTasks.length > 6 ? `
          <details style="margin-top:10px;">
            <summary style="cursor:pointer;font-size:12px;font-weight:700;color:#fecdd3;">Show ${backlogTasks.length - 6} more overdue tasks ▾</summary>
            <div class="today-list" style="margin-top:8px;">${backlogTasks.slice(6).map(it => renderTodayTaskCard(it, "!", "")).join("")}</div>
          </details>` : ""}
      </div>` : "";

    const wp = getWpmeStats(realToday);
    const wpPct = Math.min(100, Math.round((wp.bookPagesDone / WPME.actualTotalPages) * 100));
    const wpGoalDone = wp.dailyTarget > 0 && wp.todayGoalRem === 0;
    const habitCardHTML = `
      <div class="lane-card glass habit-cycle-card" id="today-wpme-cycle">
        <div class="lane-header" style="align-items:flex-start;">
          <div>
            <h3>+1h Daily Memory &amp; Speed <span class="chip" style="font-size:10px;padding:2px 8px;margin-left:4px;border-color:rgba(251,146,60,0.45);color:#fed7aa;">Separate from 2.5h IPMAT</span></h3>
            <div style="font-size:11.5px;color:var(--text-tertiary);margin-top:3px;">Word Power Made Easy (~30m) + Speed Calculations (~15m) + Formulas &amp; Rote Recall (~15m)</div>
          </div>
          <div class="wpme-head-meta">
            <span class="lane-tag tabular" style="${wpGoalDone ? "background:rgba(52,211,153,0.22);color:#6ee7b7;border-color:rgba(52,211,153,0.48);" : ""}">${wpGoalDone ? `✓ Today ${wp.todayLogged}/${wp.dailyTarget} pg` : `Need ${wp.dailyTarget} pg/day`}</span>
            <button class="btn btn-glass btn-sm" id="btn-open-wpme-table" type="button">WPME Table →</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--text-secondary);" class="tabular">
          <span>Book: <strong>${wp.bookPagesDone}</strong> / ${WPME.actualTotalPages} pg (${wp.blocksDone}/${wp.totalBlocks} blocks · P1 ${wp.p1Done}/${wp.p1Total} · P2 ${wp.p2Done}/${wp.p2Total} · P3 ${wp.p3Done}/${wp.p3Total})</span>
          <span>1,600 Buffer Target: <strong>${wp.bufferPagesRem} pg left</strong> ÷ ${wp.daysToApr1}d = <strong>${wp.dailyTarget} pg/d</strong></span>
        </div>
        <div class="wpme-prog-bar"><div class="wpme-prog-fill" style="width:${wpPct}%"></div></div>
        <div class="wpme-pg-bar tabular">
          <span>${wp.curPass <= 3 ? `Active Pass ${wp.curPass}/3 · Today's target: <strong>${wp.dailyTarget} pages</strong>` : "🎉 All 47×3 sessions + ending sections completed!"}</span>
          <div class="wpme-pg-step">
            <span style="color:var(--text-tertiary);">Today logged: <strong>${wp.todayLogged} pg</strong></span>
            <button type="button" id="wpme-pg-minus" title="Subtract 1 page">−</button>
            <button type="button" id="wpme-pg-plus" title="Add 1 manual page read">+1p</button>
            <button type="button" id="wpme-pg-plus5" style="width:auto;padding:0 8px;border-radius:99px;font-size:10.5px;" title="Add 5 manual pages">+5p</button>
          </div>
        </div>
        ${wp.todayQueue.length ? `
          <div class="wpme-sess-list">
            ${wp.todayQueue.map(item => `
              <div class="wpme-sess-row">
                <div class="wpme-sess-info">
                  <strong>Pass ${item.pass} · ${esc(item.unit.label)} — ${esc(item.unit.secTitle)}</strong>
                  <small>Pages ${item.unit.pageStart}–${item.unit.pageEnd} (${item.unit.pages} pg) · ${wpGoalDone ? "Read ahead (bonus!)" : `${wp.todayGoalRem} pg needed for today's ${wp.dailyTarget} pg quota`}</small>
                </div>
                <button class="done-btn is-sm" type="button" data-wpme-pass="${item.pass}" data-wpme-idx="${item.passIdx}">${wpGoalDone ? "+ Advance" : "✓ Done"}</button>
              </div>
            `).join("")}
          </div>` : ""}
        <div class="habit-drills-grid">
          <button type="button" class="habit-drill-btn ${wp.todayHabits.calc ? "is-done" : ""}" id="btn-habit-calc">
            <div>
              <strong>Speed Math &amp; Calculations (~15m)</strong>
              <small>Tables, squares, cubes, fractions ↔ %, mental drills · ${wp.calc7}/7d</small>
            </div>
            <span class="habit-drill-tick">${wp.todayHabits.calc ? "✓" : "○"}</span>
          </button>
          <button type="button" class="habit-drill-btn ${wp.todayHabits.rote ? "is-done" : ""}" id="btn-habit-rote">
            <div>
              <strong>Formulas &amp; Rote Memory (~15m)</strong>
              <small>Identities, logs, geometry rules, vocab roots · ${wp.rote7}/7d</small>
            </div>
            <span class="habit-drill-tick">${wp.todayHabits.rote ? "✓" : "○"}</span>
          </button>
        </div>
      </div>`;

    el.innerHTML = `
      <div class="today-hero glass">
        <div>
          <div class="live-clock-row tabular"><span class="dot-pulse"></span><span>LIVE NOW · <span id="today-live-clock">--</span></span></div>
          <div class="today-eyebrow">${isPreStart ? `Starts 1 Jan 2027 (${daysToStart}d away) · Tap any individual level chip to tick live` : `${fmtFull(realToday)} · Cycle Schedule`}</div>
          <h1 class="today-greeting">Hey Shub, what's up? <span style="color:#f472b6;">♥</span></h1>
          <p class="today-sub">Completed levels cross out emerald; remaining levels glow circled across Today &amp; Weekly.</p>
        </div>
        <div class="live-countdown tabular">
          <div class="cd-unit"><b data-cd-d>--</b><span>DAYS</span></div>
          <div class="cd-unit"><b data-cd-h>--</b><span>HRS</span></div>
          <div class="cd-unit"><b data-cd-m>--</b><span>MIN</span></div>
          <div class="cd-unit"><b data-cd-s>--</b><span>SEC</span></div>
          <div class="cd-caption">BEFORE 1 APRIL 2027</div>
        </div>
      </div>

      <div class="quote-bar glass">
        <span class="qm">“</span>
        <div><blockquote>${esc(quote.text)}</blockquote><cite>— ${esc(quote.author)}</cite></div>
        <button class="icon-circle" id="btn-next-q" aria-label="Next quote">↻</button>
      </div>

      ${backlogBlock}

      <div class="today-lanes-grid">
        <div>
          <div class="lane-card glass">
            <div class="lane-header">
              <h2>${primaryHeading}</h2>
              <span class="lane-tag tabular">${d1Done}/${activeDay.tasks.length} done${d1Part ? ` · ${d1Part} partial` : ""} · ${hrs(d1RemHrs)} left</span>
            </div>
            <div class="today-list">${activeDay.tasks.map((it, idx) => renderTodayTaskCard(it, idx + 1, "")).join("")}</div>
          </div>
          <div class="heart-consistency glass">
            <span class="hb">♥</span>
            <div>
              <strong>Consistency Hearts</strong>
              <div style="font-size:11px;opacity:0.82;">${shownUp ? `Showed up ${shownUp} of last 7 days — keep returning.` : "Tick any task or level to light up today's heart."}</div>
            </div>
            <div class="heart-dots">${last7.map(lit => `<span class="heart-dot ${lit ? "lit" : ""}">${lit ? "♥" : "·"}</span>`).join("")}</div>
          </div>
        </div>

        <div>
          ${nextDay ? (() => {
            const ns = nextDay.tasks.map(getTaskStatus);
            const nd = ns.filter(s => s.state === "done").length;
            const np = ns.filter(s => s.state === "partial").length;
            const nr = ns.reduce((a, s) => a + s.remHrs, 0);
            return `<div class="lane-card glass">
              <div class="lane-header">
                <h3>${nextHeading}</h3>
                <span class="lane-tag tmr tabular">${nd}/${nextDay.tasks.length}${np ? ` · ${np}p` : ""} · ${hrs(nr)} left</span>
              </div>
              <div class="today-list">${nextDay.tasks.map((it, idx) => renderTodayTaskCard(it, idx + 1, "tmr")).join("")}</div>
            </div>`;
          })() : ""}

          ${activeWeek ? (() => {
            const wd = activeWeek.allTasks.filter(t => getTaskStatus(t).state === "done").length;
            return `<div class="lane-card glass">
              <div class="lane-header">
                <h3>Week ${activeWeek.num} (${fmtShort(activeWeek.start)}–${fmtShort(activeWeek.end)})</h3>
                <button class="btn btn-glass btn-sm" id="btn-go-wk">${wd}/${activeWeek.allTasks.length} · Open →</button>
              </div>
              <div class="week-mini-list">
                ${activeWeek.days.map(d => {
                  const ds = d.tasks.map(getTaskStatus);
                  const dd = ds.filter(x => x.state === "done").length;
                  const dp = ds.filter(x => x.state === "partial").length;
                  const lbl = dd === d.tasks.length ? `${dd}/${d.tasks.length} ✓` : (dp ? `${dd}/${d.tasks.length} · ${dp}p` : `${dd}/${d.tasks.length}`);
                  const col = dd === d.tasks.length ? "#6ee7b7" : (dp ? "#fde68a" : "#ffe4cb");
                  return `<div class="week-mini-row" data-jump-wk="${activeWeek.num}" data-jump-day="${d.dateKey}">
                    <div style="min-width:0;">
                      <strong>${fmtDayShort(d.dateKey)}${d.dateKey === realToday ? " · Today" : ""}</strong>
                      <small>${esc(d.tasks.map(t => `${t.masterName} (${t.stageLabel})`).slice(0, 2).join(" · "))}${d.tasks.length > 2 ? ` +${d.tasks.length - 2}` : ""}</small>
                    </div>
                    <span class="tt-hrs tabular" style="color:${col};">${lbl}</span>
                  </div>`;
                }).join("")}
              </div>
            </div>`;
          })() : ""}
        </div>
      </div>
      ${habitCardHTML}
    `;

    el.querySelector("#btn-next-q").addEventListener("click", () => { state.quoteIdx = (state.quoteIdx + 1) % QUOTES.length; saveState(); renderToday(); });
    el.querySelector("#btn-go-wk")?.addEventListener("click", () => { state.selectedWeek = activeWeek.num; switchTab("weekly"); });
    el.querySelector("#btn-open-wpme-table")?.addEventListener("click", () => { chaptersSubMode = "wpme"; renderedTabs.delete("chapters"); switchTab("chapters"); });
    el.querySelector("#wpme-pg-minus")?.addEventListener("click", () => adjustWpmeTodayPages(-1));
    el.querySelector("#wpme-pg-plus")?.addEventListener("click", () => adjustWpmeTodayPages(1));
    el.querySelector("#wpme-pg-plus5")?.addEventListener("click", () => adjustWpmeTodayPages(5));
    el.querySelectorAll("[data-wpme-pass]").forEach(b => b.addEventListener("click", () => toggleWpmePass(Number(b.dataset.wpmePass), Number(b.dataset.wpmeIdx))));
    el.querySelector("#btn-habit-calc")?.addEventListener("click", () => toggleDailyHabit("calc"));
    el.querySelector("#btn-habit-rote")?.addEventListener("click", () => toggleDailyHabit("rote"));
    el.querySelectorAll("[data-jump-day]").forEach(r => r.addEventListener("click", () => {
      state.selectedWeek = Number(r.dataset.jumpWk);
      pendingFlashDateKey = r.dataset.jumpDay;
      switchTab("weekly");
      renderWeekly();
    }));
    bindTaskEvents(el, "today");
    updateClock();
  }

  /* -------------------- TAB 2: DASHBOARD -------------------- */
  function renderDashboard() {
    const el = document.getElementById("view-dashboard");
    const g = getGlobalStats(), rem = calcRemainingHours();

    const rings = [
      { r: 72, color: "#fb923c", pct: g.vidPct,  label: "AB Videos", val: `${g.vidDone}/${g.vidTotal}`, sub: `QA ${g.qaVidDone}/${g.qaVidTotal} · LR/DI ${g.lrdiVidDone}/${g.lrdiVidTotal}` },
      { r: 56, color: "#fbbf24", pct: g.notePct, label: "Notes",     val: `${g.noteDone}/${g.noteTotal} pg`, sub: `${g.actualPg} actual + ${g.estPg} est.` },
      { r: 40, color: "#f472b6", pct: g.abPct,   label: "AB Tests",  val: `${g.abDone}/${g.abTotal} lvl`, sub: "37 QA + 8 VARC × 4 lvls" },
      { r: 24, color: "#38bdf8", pct: g.eugPct,  label: "EUG Tests", val: `${g.eugDone}/${g.eugTotal} lvl`, sub: "All layers synced" }
    ];
    const svgRings = rings.map(rg => {
      const c = 2 * Math.PI * rg.r;
      return `<circle class="ring-track" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="10"/>
              <circle class="ring-prog" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="10" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.max(0.015, rg.pct))}"/>`;
    }).join("");

    const maxB = Math.max(1, rem.hVid, rem.hNote, rem.hAb, rem.hEug);
    const bars = [
      { label: "AB Videos (1.5× speed)", h: rem.hVid, col: "linear-gradient(90deg,#fb923c,#f59e0b)" },
      { label: "Notebook Revision", h: rem.hNote, col: "linear-gradient(90deg,#fbbf24,#fde68a)" },
      { label: "AfterBoards Topic Tests", h: rem.hAb, col: "linear-gradient(90deg,#f472b6,#a78bfa)" },
      { label: "Entrance UG Topic Tests", h: rem.hEug, col: "linear-gradient(90deg,#38bdf8,#34d399)" }
    ].map(b => `<div class="breakdown-row"><div class="top"><span>${b.label}</span><span class="tabular">${hrs(b.h)} (${Math.round(b.h / Math.max(0.1, rem.total) * 100)}%)</span></div>
      <div class="prog-bar" style="height:8px;"><div class="prog-fill" style="width:${(b.h / maxB * 100).toFixed(1)}%;background:${b.col}"></div></div></div>`).join("");

    const dailyPace = Math.max(0.25, Number(state.settings.dailyHours) || 2.5);
    const effDaily = dailyPace * ((Number(state.settings.daysPerWeek) || 7) / 7);
    const todayD = dateOnly(new Date());
    const realToday = dateKey(todayD);
    const simStart = parseISO(CFG.startDate);
    const baseDate = todayD > simStart ? todayD : simStart;
    const daysToApr1 = Math.max(1, Math.round((parseISO(CFG.targetDate) - baseDate) / 86400000) + 1);
    const daysToExam = Math.max(1, Math.round((parseISO(CFG.examDate) - baseDate) / 86400000));
    const capBeforeApr1 = daysToApr1 * effDaily;
    const capBeforeExam = daysToExam * effDaily;
    const expProj = computeFinishProjection(state.settings.abAvgAttempts);
    const reqApr1 = rem.total / daysToApr1;
    const reqExam = rem.total / daysToExam;
    const deltaDaysApr1 = expProj.daysNeeded - daysToApr1;
    const deltaDaysExam = expProj.daysNeeded - daysToExam;
    const backlogTasks = realToday < CFG.startDate ? [] : state.masterSchedule
      .filter(d => d.dateKey < realToday)
      .flatMap(d => d.tasks.filter(t => getTaskStatus(t).state !== "done"));
    const backlogHrs = backlogTasks.reduce((a, t) => a + getTaskStatus(t).remHrs, 0);

    let rcCls = "is-good", rcBadgeCls = "good", rcVerdict = `ON TRACK · ${Math.abs(deltaDaysApr1)}d buffer before 1 Apr`;
    if (expProj.daysNeeded === 0) {
      rcCls = "is-good"; rcBadgeCls = "good"; rcVerdict = "ALL TASKS COMPLETE";
    } else if (deltaDaysExam > 0) {
      rcCls = "is-danger"; rcBadgeCls = "danger";
      rcVerdict = `MISSES EXAM (+${deltaDaysExam}d past 24 Apr · +${deltaDaysApr1}d past 1 Apr)`;
    } else if (deltaDaysApr1 > 0) {
      rcCls = "is-warn"; rcBadgeCls = "warn";
      rcVerdict = `BEHIND 1 APR TARGET (+${deltaDaysApr1}d · +${hrs(rem.total - capBeforeApr1)})`;
    }
    const showResetPace = Math.abs(dailyPace - CFG.defaultSettings.dailyHours) > 0.01;
    const realityCard = `
      <div class="reality-card glass ${rcCls}" id="dash-reality-check">
        <div class="rc-top">
          <div class="rc-title-wrap">
            <h3>Reality Check</h3>
            <span class="rc-verdict ${rcBadgeCls} tabular" id="rc-verdict">${rcVerdict}</span>
          </div>
          <div class="rc-pace-ctrl tabular">
            <span style="color:var(--text-tertiary);">Pace</span>
            <button type="button" id="rc-pace-d" title="Decrease daily study hours">−</button>
            <strong id="rc-pace-val">${dailyPace.toFixed(1)}h/d</strong>
            <button type="button" id="rc-pace-u" title="Increase daily study hours">+</button>
            ${showResetPace ? `<button type="button" class="rc-reset" id="rc-pace-reset">Reset 2.5h</button>` : ""}
          </div>
        </div>
        <div class="rc-grid tabular">
          <div class="rc-cell"><span>True Finish @ ${dailyPace.toFixed(1)}h/d</span><strong id="rc-true-date">${fmtForecastDate(expProj.finishDate)}</strong><small>${expProj.daysNeeded}d needed from ${fmtShort(baseDate)}</small></div>
          <div class="rc-cell"><span>Need for 1 Apr (${daysToApr1}d left)</span><strong id="rc-req-apr1">${reqApr1.toFixed(2)} h/day</strong><small>Cap at ${dailyPace.toFixed(1)}h/d: ${hrs(capBeforeApr1)}</small></div>
          <div class="rc-cell"><span>Need for Exam (${daysToExam}d left)</span><strong id="rc-req-exam">${reqExam.toFixed(2)} h/day</strong><small>${deltaDaysExam > 0 ? `+${hrs(rem.total - capBeforeExam)} over exam budget` : `${hrs(capBeforeExam - rem.total)} exam margin`}</small></div>
          <div class="rc-cell"><span>Backlog (&lt; Today)</span><strong id="rc-backlog-hrs">${backlogTasks.length ? hrs(backlogHrs) : "0.0h"}</strong><small>${backlogTasks.length ? `${backlogTasks.length} overdue tasks` : "Up to date"}</small></div>
        </div>
      </div>`;

    const forecasts = [
      { label: "Fast Pace", att: 1.0, col: "#34d399" },
      { label: "Expected Finish", att: 1.5, col: "#fbbf24" },
      { label: "Safe Buffer", att: 2.0, col: "#fb7185" }
    ].map(sc => {
      const p = computeFinishProjection(sc.att);
      return `<div class="forecast-card glass"><div class="fc-label" style="color:${sc.col}">${sc.label}</div><div class="fc-date tabular">${fmtForecastDate(p.finishDate)}</div><div class="fc-sub tabular">${hrs(p.totalHrs)} left · ${p.daysNeeded}d @ ${effDaily.toFixed(1)}h/d</div></div>`;
    }).join("");

    const vols = VOLUMES.map(v => {
      const chs = getOrderedChapters().filter(c => c.volumeId === v.id);
      const avg = chs.reduce((a, c) => a + getChapterStats(c).overallPct, 0) / Math.max(1, chs.length);
      const done = chs.filter(c => getChapterStats(c).isComplete).length;
      return `<div class="vol-tile glass" data-jvol="${v.id}">
        <div class="vol-tile-top"><span class="vol-badge" style="background:${v.gradient}">VOL ${v.code}</span><span class="chip tabular">${done}/${chs.length}</span></div>
        <h4>${esc(v.title)}</h4><p>${esc(v.subtitle)}</p>
        <div class="prog-bar"><div class="prog-fill" style="width:${pct(avg)};background:${v.gradient}"></div></div>
        <div class="vol-tile-foot tabular"><strong>${pct(avg)}</strong><span>Open →</span></div></div>`;
    }).join("");

    const wpDash = getWpmeStats(realToday);
    const wpDashPct = Math.min(100, Math.round((wpDash.bookPagesDone / WPME.actualTotalPages) * 100));
    const wpDashCard = `
      <div class="panel-card glass" style="margin-bottom:16px;">
        <div class="rc-top" style="margin-bottom:8px;">
          <div class="rc-title-wrap">
            <h3>Word Power Made Easy · +1h Cycle</h3>
            <span class="chip tabular">${wpDash.dailyTarget} pg/day to 1 Apr (${wpDash.daysToApr1}d left)</span>
          </div>
          <button class="btn btn-glass btn-sm" id="dash-open-wpme" type="button">Open WPME Table →</button>
        </div>
        <div class="wpme-summary-strip tabular" style="margin-bottom:8px;">
          <div class="rc-cell"><span>Actual Book Progress</span><strong>${wpDash.bookPagesDone} / ${WPME.actualTotalPages}</strong><small>${wpDashPct}% complete (${wpDash.blocksDone}/${wpDash.totalBlocks} blocks)</small></div>
          <div class="rc-cell"><span>1,600 Buffer Target</span><strong>${wpDash.bufferPagesRem} pg left</strong><small>${wpDash.dailyTarget} pg/day needed</small></div>
          <div class="rc-cell"><span>3 Passes (47×3 + End)</span><strong>P1 ${wpDash.p1Done}/${wpDash.p1Total}</strong><small>P2 ${wpDash.p2Done}/${wpDash.p2Total} · P3 ${wpDash.p3Done}/${wpDash.p3Total}</small></div>
          <div class="rc-cell"><span>Daily Calc &amp; Formulas</span><strong>${(wpDash.todayHabits.calc ? 1 : 0) + (wpDash.todayHabits.rote ? 1 : 0)}/2 Today</strong><small>Calc ${wpDash.calc7}/7d · Formulas ${wpDash.rote7}/7d</small></div>
        </div>
      </div>`;

    el.innerHTML = `
      <div class="section-header glass"><div><h2>Dashboard</h2><p>${dailyPace.toFixed(1)}h/day · ${state.settings.videoSpeed}× videos · ${g.chDone}/${g.chTotal} chapters completed</p></div><span class="chip chip-done tabular">${hrs(rem.total)} left</span></div>
      <div class="dash-grid-top">
        <div class="rings-card glass"><div class="rings-header"><h3>Mastery Rings</h3><span class="rings-total tabular">${pct(g.totalPct)}</span></div>
          <div class="rings-body"><div class="rings-svg-wrap"><svg viewBox="0 0 168 168">${svgRings}</svg><div class="rings-center"><div class="big tabular">${pct(g.totalPct)}</div><div class="cap">Done</div></div></div>
          <div class="ring-legend">${rings.map(rg => `<div class="legend-item"><span class="legend-dot" style="background:${rg.color}"></span><div style="flex:1;min-width:0;"><div class="legend-top"><span>${rg.label}</span><span class="tabular" style="color:${rg.color}">${rg.val}</span></div><div class="legend-sub">${rg.sub}</div></div></div>`).join("")}</div></div>
        </div>
        <div class="panel-card glass"><h3>Workload Breakdown</h3>${bars}</div>
      </div>
      ${realityCard}
      <div class="forecasts-row">${forecasts}</div>
      ${wpDashCard}
      <div class="vol-tiles">${vols}</div>
      <div class="two-col">
        <div class="panel-card glass">
          <h3>Background Transparency</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <button class="btn ${state.settings.glassMode === "dynamic" ? "btn-primary" : "btn-glass"} btn-sm" data-gm="dynamic">Dynamic</button>
            <button class="btn ${state.settings.glassMode === "raw" ? "btn-primary" : "btn-glass"} btn-sm" data-gm="raw">Transparent</button>
            <button class="btn ${state.settings.glassMode === "clear" ? "btn-primary" : "btn-glass"} btn-sm" data-gm="clear">Clear Glass</button>
            <button class="btn ${state.settings.glassMode === "frosted" ? "btn-primary" : "btn-glass"} btn-sm" data-gm="frosted">Frosted</button>
            <button class="btn ${state.settings.glassMode === "fav" ? "btn-primary" : "btn-glass"} btn-sm" data-gm="fav">★ My Fav</button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:2px 0 4px;">
            <div id="gc-dyn-note" style="font-size:11px;color:var(--text-tertiary);">${getGlassModeNote()}</div>
            <button class="btn btn-glass btn-sm" id="gc-save-fav" style="padding:4px 10px;font-size:11px;">Save as My Fav</button>
          </div>
          <div class="glass-clarity-row">
            <div class="gc-slider"><label>Opacity <span id="gc-a-lbl">${Math.round((state.settings.glassAlpha ?? 0.15) * 100)}%</span></label><input type="range" id="gc-alpha" min="0" max="70" step="1" value="${Math.round((state.settings.glassAlpha ?? 0.15) * 100)}"/></div>
            <div class="gc-slider"><label>Blur <span id="gc-b-lbl">${state.settings.glassBlur ?? 5}px</span></label><input type="range" id="gc-blur" min="0" max="28" step="1" value="${state.settings.glassBlur ?? 5}"/></div>
          </div>
        </div>
        <div class="panel-card glass"><h3>Backup &amp; Offline Cache</h3>
          <div id="cache-status-pill" class="cache-status-pill is-pending">Checking offline cinema cache…</div>
          <div class="data-actions">
            <button class="btn btn-primary btn-sm" id="d-exp-json">Export Backup JSON</button>
            <button class="btn btn-glass btn-sm" id="d-imp-json">Import Backup</button>
            <button class="btn btn-glass btn-sm" id="d-exp-csv">Export CSV / Excel</button>
            <button class="btn btn-glass btn-sm" id="d-cache-redl">Re-download Media Cache</button>
            <button class="btn btn-danger btn-sm" id="d-reset">Reset Progress</button>
          </div>
        </div>
      </div>`;

    const syncModeBtns = () => el.querySelectorAll("[data-gm]").forEach(x => {
      x.classList.toggle("btn-primary", x.dataset.gm === state.settings.glassMode);
      x.classList.toggle("btn-glass", x.dataset.gm !== state.settings.glassMode);
    });
    el.querySelectorAll("[data-gm]").forEach(b => b.addEventListener("click", () => {
      applyGlassPreset(b.dataset.gm); saveState(); syncModeBtns();
    }));
    el.querySelector("#gc-alpha").addEventListener("input", e => {
      state.settings.glassAlpha = Number(e.target.value) / 100;
      if (state.settings.glassMode === "fav") state.settings.favAlpha = state.settings.glassAlpha;
      else state.settings.glassMode = "custom";
      applyGlassVars(); syncModeBtns();
    });
    el.querySelector("#gc-alpha").addEventListener("change", saveState);
    el.querySelector("#gc-blur").addEventListener("input", e => {
      state.settings.glassBlur = Number(e.target.value);
      if (state.settings.glassMode === "fav") state.settings.favBlur = state.settings.glassBlur;
      else state.settings.glassMode = "custom";
      applyGlassVars(); syncModeBtns();
    });
    el.querySelector("#gc-blur").addEventListener("change", saveState);
    el.querySelector("#gc-save-fav").addEventListener("click", () => {
      state.settings.favAlpha = state.settings.glassAlpha;
      state.settings.favBlur = state.settings.glassBlur;
      state.settings.glassMode = "fav";
      applyGlassVars(); syncModeBtns(); saveState();
      showToast(`Saved My Fav (${Math.round(state.settings.favAlpha * 100)}% · ${state.settings.favBlur}px)`);
    });
    const updateDailyPace = nextHrs => {
      state.settings.dailyHours = Math.max(0.5, Math.min(16, Math.round(nextHrs * 10) / 10));
      state.masterSchedule = buildMasterSchedule(state.order, state.settings, state.progress);
      saveState(); renderAllViews();
    };
    el.querySelector("#rc-pace-d")?.addEventListener("click", () => updateDailyPace((state.settings.dailyHours || 2.5) - 0.5));
    el.querySelector("#rc-pace-u")?.addEventListener("click", () => updateDailyPace((state.settings.dailyHours || 2.5) + 0.5));
    el.querySelector("#rc-pace-reset")?.addEventListener("click", () => updateDailyPace(CFG.defaultSettings.dailyHours));

    el.querySelector("#dash-open-wpme")?.addEventListener("click", () => { chaptersSubMode = "wpme"; renderedTabs.delete("chapters"); switchTab("chapters"); });
    el.querySelectorAll("[data-jvol]").forEach(t => t.addEventListener("click", () => { switchTab("journey"); setTimeout(() => document.getElementById(`journey-${t.dataset.jvol}`)?.scrollIntoView({ behavior: "smooth" }), 60); }));
    el.querySelector("#d-exp-json").addEventListener("click", exportJSON);
    el.querySelector("#d-imp-json").addEventListener("click", () => document.getElementById("json-file-input").click());
    el.querySelector("#d-exp-csv").addEventListener("click", exportCSV);
    el.querySelector("#d-cache-redl")?.addEventListener("click", () => redownloadCinemaCache());
    updateCacheStatusUI();
    el.querySelector("#d-reset").addEventListener("click", () => {
      if (confirm("Reset ALL progress back to your clean 1 Jan baseline (Percentage videos 8/8)?")) {
        localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(LEGACY_KEY_V6); localStorage.removeItem(LEGACY_KEY_V5); localStorage.removeItem(LEGACY_KEY_V4);
        detailChapterId = null;
        state = createDefaultState(); pushRoute("today", null, true); renderAll(); applyGlassVars(); window.scrollTo(0, 0); showToast("Reset complete");
      }
    });
  }

  /* -------------------- TAB 3: JOURNEY -------------------- */
  function renderJourney() {
    const el = document.getElementById("view-journey"); let n = 0;
    const blocks = VOLUMES.map(vol => {
      const chs = getOrderedChapters().filter(c => c.volumeId === vol.id);
      const avg = chs.reduce((s, c) => s + getChapterStats(c).overallPct, 0) / Math.max(1, chs.length);
      const done = chs.filter(c => getChapterStats(c).isComplete).length;
      return `<div class="journey-volume glass" id="journey-${vol.id}">
        <div class="journey-vol-head">
          <div class="journey-vol-left"><span class="vol-badge" style="background:${vol.gradient};padding:5px 11px;">VOL ${vol.code}</span><div><h3>${esc(vol.title)}</h3><p>${esc(vol.subtitle)}</p></div></div>
          <div style="display:flex;align-items:center;gap:10px;"><span class="chip chip-done tabular">${done}/${chs.length}</span><strong class="tabular" style="font-size:17px;color:${vol.accent}">${pct(avg)}</strong></div>
        </div>
        <div class="journey-track">${chs.map(ch => {
          n++; const st = getChapterStats(ch);
          const tip = `Vids ${st.videosDone}/${st.videosTotal} · Notes ${st.notesDone ? "✓" : st.notesTotal + "pg"} · AB ${st.abDoneCount}/${st.abTotal} · EUG ${st.eugDoneCount}/${st.eugTotal}`;
          return `<div class="node-card ${st.isComplete ? "done" : ""} ${ch.isSharedAssessment ? "shared" : ""}" data-open-ch="${ch.id}" title="${esc(tip)}">
            <div class="node-top"><span class="node-index tabular">${st.isComplete ? "✓" : n}</span>${ch.excelRedTag ? `<span class="chip chip-red" style="font-size:9px;padding:2px 6.5px;">Excel Red</span>` : matchChip(ch.matchType)}</div>
            <div class="node-title">${esc(ch.masterName)}</div>
            <div class="node-dots">
              <div class="stage-bar s-vid ${st.vidApp ? "" : "na"}"><span style="width:${pct(st.vidPct)}"></span></div>
              <div class="stage-bar s-note ${st.noteApp ? "" : "na"}"><span style="width:${pct(st.notePct)}"></span></div>
              <div class="stage-bar s-ab ${st.abApp ? "" : "na"}"><span style="width:${pct(st.abPct)}"></span></div>
              <div class="stage-bar s-eug ${st.eugApp ? "" : "na"}"><span style="width:${pct(st.eugPct)}"></span></div>
            </div>
            <div class="node-foot tabular"><span>${st.abApp ? `AB ${st.abDoneCount}/${st.abTotal}` : (st.videosTotal ? `${st.videosDone}/${st.videosTotal}v` : "Shared")}</span><strong>${pct(st.overallPct)}</strong></div>
          </div>`;
        }).join("")}</div></div>`;
    }).join("");
    el.innerHTML = `<div class="section-header glass"><div><h2>Journey</h2><p>Hover any card for exact breakdown. Tap to open its 4-step tracker.</p></div></div>${blocks}`;
    el.querySelectorAll("[data-open-ch]").forEach(c => c.addEventListener("click", () => openChapter(c.dataset.openCh, "journey")));
  }

  /* -------------------- CLEAN MULTI-URL ROUTING (ZERO # HASHTAGS · /Study/ ALWAYS = HOME!) -------------------- */
  const APP_BASE = (() => {
    const m = location.pathname.match(/^(\/Study)(?:\/|$)/i);
    if (m) return `${m[1]}/`;
    return "/";
  })();
  const routeUrl = (tab = "today", chId = null) => {
    if (!location.protocol.startsWith("http")) return location.pathname + location.search;
    if (chId && CHAPTER_MAP.has(chId)) {
      const base = `${APP_BASE}chapters/${encodeURIComponent(chId)}/`;
      return (tab && tab !== "chapters") ? `${base}?from=${encodeURIComponent(tab)}` : base;
    }
    if (!tab || tab === "today") return APP_BASE;
    if (VALID_TABS.includes(tab)) return `${APP_BASE}${tab}/`;
    return APP_BASE;
  };
  const cleanRouteUrl = () => routeUrl(detailChapterId ? detailReturnTab : (state?.activeTab || "today"), detailChapterId);
  function parsePathRoute(rawPath, rawSearch = "") {
    const str = String(rawPath || location.pathname || "/");
    const qIdx = str.indexOf("?");
    let rel = qIdx >= 0 ? str.slice(0, qIdx) : str;
    const qs = qIdx >= 0 ? str.slice(qIdx) : String(rawSearch || location.search || "");
    if (APP_BASE !== "/" && rel.toLowerCase().startsWith(APP_BASE.toLowerCase())) {
      rel = rel.slice(APP_BASE.length);
    } else {
      rel = rel.replace(/^\/+/, "");
    }
    rel = rel.replace(/\/+$/, "").replace(/\/index\.html$/i, "").replace(/^index\.html$/i, "");
    if (!rel) return { tab: "today", chId: null };
    const parts = rel.split("/").filter(Boolean);
    const head = (parts[0] || "").toLowerCase();
    if (head === "chapters" && parts[1]) {
      const decId = decodeURIComponent(parts[1]);
      if (CHAPTER_MAP.has(decId)) {
        let fromQ = "";
        try { fromQ = new URLSearchParams(qs).get("from") || ""; } catch {}
        return { tab: VALID_TABS.includes(fromQ) ? fromQ : "chapters", chId: decId };
      }
    }
    if (VALID_TABS.includes(head)) return { tab: head, chId: null };
    return { tab: "today", chId: null };
  }
  function parseRouteFromState(histState = history.state, preferPath = false) {
    try {
      const deep = sessionStorage.getItem("study_deep_path");
      if (deep) {
        sessionStorage.removeItem("study_deep_path");
        return parsePathRoute(deep);
      }
    } catch {}
    const rawHash = (location.hash || "").replace(/^#/, "").trim();
    if (rawHash) {
      const [t, c] = rawHash.split("/");
      if (VALID_TABS.includes(t)) return { tab: t, chId: c && CHAPTER_MAP.has(c) ? c : null };
    }
    if (!preferPath && histState && VALID_TABS.includes(histState.tab)) {
      return { tab: histState.tab, chId: histState.chId && CHAPTER_MAP.has(histState.chId) ? histState.chId : null };
    }
    // Preserve ?from=<door> even on direct reloads or 404 deep-path restores!
    return parsePathRoute(location.pathname, location.search);
  }
  function pushRoute(tab, chId = null, replace = false) {
    if (!location.protocol.startsWith("http")) return;
    const normCh = chId || null;
    const targetUrl = routeUrl(tab, normCh);
    const cur = history.state;
    const curFull = location.pathname + location.search;
    if (cur && cur.tab === tab && (cur.chId || null) === normCh && curFull === targetUrl && !location.hash) return;
    const nextState = { tab, chId: normCh, appAnchored: true };
    if (replace) history.replaceState(nextState, "", targetUrl);
    else history.pushState(nextState, "", targetUrl);
  }
  function getSavedTabScroll(tab) {
    if (tabScrollY.has(tab)) return tabScrollY.get(tab) || 0;
    try { return Number(sessionStorage.getItem(`study_scroll_${tab}`)) || 0; } catch { return 0; }
  }
  function saveCurrentTabScroll(tab) {
    if (!tab || detailChapterId) return;
    const y = window.scrollY || 0;
    tabScrollY.set(tab, y);
    try { sessionStorage.setItem(`study_scroll_${tab}`, String(Math.round(y))); } catch {}
  }
  function firstPendingStage(ch) {
    const st = getChapterStats(ch);
    if (st.vidApp && st.vidPct < 1) return "vid";
    if (st.noteApp && !st.notesDone) return "note";
    if (st.abApp && st.abPct < 1) return "ab";
    if (st.eugApp && st.eugPct < 1) return "eug";
    return st.vidApp ? "vid" : (st.noteApp ? "note" : (st.abApp ? "ab" : "eug"));
  }
  function openChapter(id, fromTab = state.activeTab, focusStage = null, opts = {}) {
    const ch = CHAPTER_MAP.get(id); if (!ch) return;
    if (!detailChapterId && !opts.fromHistory) saveCurrentTabScroll(fromTab || state.activeTab);
    detailChapterId = id;
    if (fromTab && fromTab !== "chapter-detail" && VALID_TABS.includes(fromTab)) detailReturnTab = fromTab;
    detailStage = focusStage || firstPendingStage(ch);
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === detailReturnTab));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-chapter-detail"));
    syncDock(detailReturnTab);
    renderChapterDetail();
    if (!opts.fromHistory) pushRoute(detailReturnTab, id, Boolean(opts.replace));
    window.scrollTo(0, 0);
  }
  function closeChapter() {
    const door = detailReturnTab || "journey";
    const restoreY = getSavedTabScroll(door);
    detailChapterId = null;
    switchTab(door, { scrollTop: false });
    requestAnimationFrame(() => window.scrollTo(0, restoreY));
  }

  function renderChapterDetail() {
    const ch = CHAPTER_MAP.get(detailChapterId); if (!ch) return;
    const wasComplete = getChapterStats(ch).isComplete;
    const el = document.getElementById("view-chapter-detail");
    const p = state.progress[ch.id], st = getChapterStats(ch), vol = VOLUMES.find(v => v.id === ch.volumeId);
    const ordered = getOrderedChapters(), curIdx = ordered.findIndex(x => x.id === ch.id);
    const prevCh = curIdx > 0 ? ordered[curIdx - 1] : null, nextCh = curIdx < ordered.length - 1 ? ordered[curIdx + 1] : null;
    const backLabel = { today: "Today", why: "Why", dashboard: "Dashboard", journey: "Journey", chapters: "Chapters", weekly: "Weekly" }[detailReturnTab] || "Journey";
    const showNotes = ch.kind === "qa" && !ch.isSharedAssessment;
    const nextPending = firstPendingStage(ch);

    const steps = [
      { key: "vid",  num: 1, col: "#fb923c", name: "AB Videos", val: st.vidApp ? `${st.videosDone}/${ch.videosTotal}` : "N/A", app: st.vidApp, done: st.vidApp && st.vidPct >= 1, partial: st.vidApp && st.videosDone > 0 && st.vidPct < 1, remTxt: `${st.videosRem} left` },
      { key: "note", num: 2, col: "#fbbf24", name: "Notes",     val: st.noteApp ? (st.notesDone ? "Revised" : `${st.notesTotal} pg`) : "N/A", app: st.noteApp, done: st.noteApp && st.notesDone, partial: false, remTxt: "" },
      { key: "ab",   num: 3, col: "#f472b6", name: "AB Test",   val: st.abApp ? `${st.abDoneCount}/${ch.abLevels} lvls` : "N/A", app: st.abApp, done: st.abApp && st.abPct >= 1, partial: st.abApp && st.abDoneCount > 0 && st.abPct < 1, remTxt: `${st.abRem} left` },
      { key: "eug",  num: 4, col: "#38bdf8", name: "EUG Test",  val: st.eugApp ? `${st.eugDoneCount}/${ch.eugLevelNames.length} lvls` : "N/A", app: st.eugApp, done: st.eugApp && st.eugPct >= 1, partial: st.eugApp && st.eugDoneCount > 0 && st.eugPct < 1, remTxt: `${st.eugRem} left` }
    ];

    let stageHtml = "";
    if (detailStage === "vid") {
      if (!st.vidApp) stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Videos</h3><p>Not available on AfterBoards for this chapter.</p></div></div>`;
      else if (ch.subTopics) {
        stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Videos (${st.videosDone}/${ch.videosTotal})</h3><p>Each sub-topic syncs directly to Today, Weekly & Dashboard.</p></div>
          <button class="btn ${st.vidPct >= 1 ? "btn-emerald" : "btn-primary"} btn-sm" id="cw-vid-all">${st.vidPct >= 1 ? "✓ All Watched" : "Mark All Watched"}</button></div>
          <div class="subtopic-grid">${ch.subTopics.map(sub => {
            const vd = getSubVidDoneCount(ch, p, sub.id);
            return `<div class="subtopic-card"><div class="subtopic-top"><span>${esc(sub.name)}</span><span class="tabular muted">${vd}/${sub.videos}</span></div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <div class="stepper" style="padding:3px;"><button style="width:30px;height:30px;font-size:16px;" data-sv-d="${sub.id}">−</button><input style="width:40px;font-size:14px;" type="number" min="0" max="${sub.videos}" value="${vd}" data-sv-i="${sub.id}" class="tabular"/><button style="width:30px;height:30px;font-size:16px;" data-sv-u="${sub.id}">+</button></div>
                <div class="prog-bar" style="flex:1;"><div class="prog-fill" style="width:${(vd / sub.videos * 100).toFixed(0)}%;background:var(--accent-bright)"></div></div>
              </div></div>`;
          }).join("")}</div>`;
      } else {
        stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Videos</h3><p>${esc(ch.abVideoName || ch.masterName)} · ${pct(st.vidPct)} complete at 1.5× speed</p></div>
          <button class="btn ${st.vidPct >= 1 ? "btn-emerald" : "btn-primary"}" id="cw-vid-all">${st.vidPct >= 1 ? "✓ All Watched" : "Mark All Watched"}</button></div>
          <div class="cw-video-bar"><div class="stepper"><button id="cw-vid-d">−</button><input type="number" id="cw-vid-i" min="0" max="${ch.videosTotal}" value="${st.videosDone}" class="tabular"/><button id="cw-vid-u">+</button></div>
          <div style="flex:1;min-width:180px;"><div class="prog-bar" style="height:10px;"><div class="prog-fill" style="width:${pct(st.vidPct)};background:linear-gradient(90deg,#fb923c,#fbbf24)"></div></div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:6px;" class="tabular">${st.videosDone} of ${ch.videosTotal} videos watched</div></div></div>`;
      }
    } else if (detailStage === "note") {
      stageHtml = showNotes ? `<div class="cw-stage-head"><div><h3>Notebook Revision</h3><p>Revise your handwritten notes, then hit Mark Revised (syncs everywhere!).</p></div>
        <button class="btn ${p.notesDone ? "btn-emerald" : "btn-primary"} btn-lg" id="cw-note-btn">${p.notesDone ? "✓ Notes Revised" : "Mark Notes Revised"}</button></div>
        <div class="cw-notes-box">
          <div class="chip" style="padding:10px 16px;font-size:13px;">Total: <strong class="tabular">${st.notesTotal} pg</strong></div>
          <div class="num-input-box"><label>Actual Pages</label><input type="number" id="cw-na" min="0" value="${p.notesActual}" class="tabular"/></div>
          <div class="num-input-box"><label>Estimated Pages</label><input type="number" id="cw-ne" min="0" value="${p.notesEst}" class="tabular"/></div>
        </div>` : `<div class="cw-stage-head"><div><h3>Notes</h3><p>${esc(ch.notesLabel || "No separate notes needed for this item.")}</p></div></div>`;
    } else if (detailStage === "ab") {
      if (!st.abApp) stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Topic Test</h3><p>No standalone AfterBoards test for this chapter.</p></div></div>`;
      else if (ch.subTopics) {
        stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Tests (${st.abDoneCount}/${ch.abLevels})</h3><p>Cleared levels cross out emerald inside Today & Weekly; pending levels glow circled!</p></div></div>
          <div class="subtopic-grid">${ch.subTopics.filter(x => x.abLevels > 0).map(sub => {
            const rng = getSubAbRange(ch, sub.id);
            const doneCnt = p.abDone.slice(rng.start, rng.end).filter(Boolean).length;
            return `<div class="subtopic-card"><div class="subtopic-top"><span>${esc(sub.name)}</span><span class="muted tabular">${doneCnt}/${sub.abLevels}</span></div>
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">${Array.from({ length: sub.abLevels }, (_, i) => {
                const flat = rng.start + i, d = p.abDone[flat];
                return `<button class="lvl-pill ${d ? "ab-done" : ""}" style="padding:10px 6px;justify-content:center;font-size:12px;" data-ab="${flat}">${d ? "✓ " : ""}L${i + 1}</button>`;
              }).join("")}</div></div>`;
          }).join("")}</div>`;
      } else {
        stageHtml = `<div class="cw-stage-head"><div><h3>AfterBoards Topic Test (${st.abDoneCount}/${ch.abLevels})</h3><p>${esc(ch.abTestName || ch.masterName)} · Every single level syncs live as crossed/circled chips in Today & Weekly.</p></div></div>
          <div class="cw-levels-grid">${p.abDone.map((d, i) => `<button class="lvl-pill ${d ? "ab-done" : ""}" data-ab="${i}"><span>Level ${i + 1}</span><span>${d ? "✓" : "○"}</span></button>`).join("")}</div>`;
      }
    } else if (detailStage === "eug") {
      stageHtml = st.eugApp ? `<div class="cw-stage-head"><div><h3>Entrance UG Topic Test (${st.eugDoneCount}/${ch.eugLevelNames.length})</h3><p>All ${ch.eugLevelNames.length} levels · Single-attempt assessments (slashed/circled live in Today & Weekly).</p></div></div>
        <div class="cw-levels-grid">${ch.eugLevelNames.map((_, i) => `<button class="lvl-pill ${p.eugDone[i] ? "eug-done" : ""}" data-eug="${i}"><span>Level ${i + 1}</span><span>${p.eugDone[i] ? "✓" : "○"}</span></button>`).join("")}</div>`
      : `<div class="cw-stage-head"><div><h3>Entrance UG Topic Test</h3><p>No standalone Entrance UG test for this chapter.</p></div></div>`;
    }

    const ringBg = `conic-gradient(${st.isComplete ? "#34d399" : "#fb923c"} ${Math.round(st.overallPct * 360)}deg, rgba(255,240,224,0.14) 0deg)`;
    el.innerHTML = `
      <div class="cw-nav-row glass">
        <div class="cw-breadcrumb"><button class="btn btn-glass btn-sm" id="cw-back">← Back to ${backLabel}</button><span class="muted" style="font-size:12px;">${curIdx + 1} / ${ordered.length}</span></div>
        <div class="cw-prevnext"><button class="btn btn-glass btn-sm" id="cw-prev" ${!prevCh ? "disabled style='opacity:0.4'" : ""}>‹ Prev</button><button class="btn btn-glass btn-sm" id="cw-next" ${!nextCh ? "disabled style='opacity:0.4'" : ""}>Next ›</button></div>
      </div>
      <div class="cw-hero glass">
        <div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><span class="vol-badge" style="background:${vol.gradient}">VOL ${vol.code}</span>${matchChip(ch.matchType)}${ch.excelRedTag ? `<span class="chip chip-red">Red: ${esc(ch.excelRedTag)}</span>` : ""}</div>
          <h2>${esc(ch.masterName)}</h2>
          <div style="font-size:12.5px;color:var(--text-secondary);">${esc(ch.statusNote)}</div>
          <div class="cw-sync-row"><span class="chip">AB Vid: ${esc(ch.abVideoName || "—")}</span><span class="chip">AB Test: ${esc(ch.abTestName || "—")}</span><span class="chip">EUG: ${esc(ch.eugTestName || ch.eugLessonName || "—")}</span></div>
        </div>
        <div class="cw-pct-ring" style="background:${ringBg}"><div style="position:absolute;inset:7px;border-radius:50%;background:rgba(20,14,18,0.88);display:grid;place-items:center;"><span class="tabular">${pct(st.overallPct)}</span></div></div>
      </div>
      <div class="cw-pipeline">${steps.map(sp => {
        const tag = sp.done ? "DONE" : (sp.partial ? sp.remTxt : (!sp.app ? "N/A" : (sp.key === nextPending ? "NEXT" : `STEP ${sp.num}`)));
        return `<button class="pipe-step ${sp.key === detailStage ? "active" : ""} ${sp.done ? "done" : ""} ${sp.partial ? "partial" : ""} ${!sp.app ? "na" : ""} ${sp.key === nextPending ? "is-next" : ""}" data-pstage="${sp.key}">
          <div class="ps-top"><span class="ps-num" style="background:${sp.col}">${sp.done ? "✓" : sp.num}</span><span>${tag}</span></div>
          <div class="ps-name">${sp.name}</div><div class="ps-val tabular">${sp.val}</div></button>`;
      }).join("")}</div>
      <div class="cw-stage-card glass">${stageHtml}</div>
      <div class="cw-footer-bar glass">
        <span style="font-size:13px;color:var(--text-secondary);">Overall progress: <strong class="tabular" style="color:#fde68a">${pct(st.overallPct)}</strong></span>
        <button class="btn ${st.isComplete ? "btn-emerald" : "btn-primary"}" id="cw-all-done">${st.isComplete ? "✓ Cycle Completed (Click to Reset)" : "Mark Entire Chapter Complete"}</button>
      </div>`;

    const refresh = (markShowed = true) => {
      if (markShowed) { const tk = dateKey(); if (!state.showedUpDates.includes(tk)) state.showedUpDates.push(tk); }
      const nowComplete = getChapterStats(ch).isComplete;
      saveState(); renderChapterDetail(); renderAllViews();
      if (!wasComplete && nowComplete) { launchConfetti(); showToast(`♥ ${ch.masterName} cycle completed!`); }
    };

    el.querySelector("#cw-back").addEventListener("click", closeChapter);
    el.querySelector("#cw-prev").addEventListener("click", () => { if (prevCh) openChapter(prevCh.id, detailReturnTab, null, { replace: true }); });
    el.querySelector("#cw-next").addEventListener("click", () => { if (nextCh) openChapter(nextCh.id, detailReturnTab, null, { replace: true }); });
    el.querySelectorAll("[data-pstage]").forEach(b => b.addEventListener("click", () => { detailStage = b.dataset.pstage; renderChapterDetail(); }));

    el.querySelector("#cw-vid-d")?.addEventListener("click", () => { setFlatVidCount(ch, p, st.videosDone - 1); refresh(false); });
    el.querySelector("#cw-vid-u")?.addEventListener("click", () => { setFlatVidCount(ch, p, st.videosDone + 1); refresh(true); });
    el.querySelector("#cw-vid-i")?.addEventListener("change", e => { setFlatVidCount(ch, p, Number(e.target.value) || 0); refresh(true); });
    el.querySelector("#cw-vid-all")?.addEventListener("click", () => { const all = st.videosDone >= ch.videosTotal; p.vidDone.fill(!all); refresh(!all); });

    el.querySelectorAll("[data-sv-d]").forEach(b => b.addEventListener("click", () => { const id = b.dataset.svD; setSubVidDoneCount(ch, p, id, getSubVidDoneCount(ch, p, id) - 1); refresh(false); }));
    el.querySelectorAll("[data-sv-u]").forEach(b => b.addEventListener("click", () => { const id = b.dataset.svU; setSubVidDoneCount(ch, p, id, getSubVidDoneCount(ch, p, id) + 1); refresh(true); }));
    el.querySelectorAll("[data-sv-i]").forEach(i => i.addEventListener("change", () => { setSubVidDoneCount(ch, p, i.dataset.svI, Number(i.value) || 0); refresh(true); }));

    el.querySelector("#cw-note-btn")?.addEventListener("click", () => { p.notesDone = !p.notesDone; refresh(p.notesDone); });
    const naEl = el.querySelector("#cw-na"), neEl = el.querySelector("#cw-ne");
    naEl?.addEventListener("input", e => {
      p.notesActual = Math.max(0, Number(e.target.value) || 0);
      saveState(); renderedTabs.clear();
    });
    naEl?.addEventListener("change", e => {
      p.notesActual = Math.max(0, Number(e.target.value) || 0);
      state.masterSchedule = buildMasterSchedule(state.order, state.settings, state.progress);
      refresh(false);
    });
    neEl?.addEventListener("input", e => {
      p.notesEst = Math.max(0, Number(e.target.value) || 0);
      saveState(); renderedTabs.clear();
    });
    neEl?.addEventListener("change", e => {
      p.notesEst = Math.max(0, Number(e.target.value) || 0);
      state.masterSchedule = buildMasterSchedule(state.order, state.settings, state.progress);
      refresh(false);
    });

    el.querySelectorAll("[data-ab]").forEach(b => b.addEventListener("click", () => { const i = Number(b.dataset.ab); p.abDone[i] = !p.abDone[i]; refresh(p.abDone[i]); }));
    el.querySelectorAll("[data-eug]").forEach(b => b.addEventListener("click", () => { const i = Number(b.dataset.eug); p.eugDone[i] = !p.eugDone[i]; refresh(p.eugDone[i]); }));

    el.querySelector("#cw-all-done").addEventListener("click", () => {
      const m = !st.isComplete;
      p.vidDone.fill(m);
      if (showNotes && getNotesTotal(ch, p) > 0) p.notesDone = m;
      p.abDone.fill(m); p.eugDone.fill(m);
      refresh(m);
    });
  }

  /* -------------------- TAB 4: CHAPTERS SYNC TABLE -------------------- */
  function filteredChapters() {
    const q = filterState.search.trim().toLowerCase();
    return getOrderedChapters().filter(ch => {
      const st = getChapterStats(ch);
      if (filterState.volume !== "all" && ch.volumeId !== filterState.volume) return false;
      if (filterState.match !== "all" && ch.matchType !== filterState.match) return false;
      if (filterState.redOnly && !ch.excelRedTag) return false;
      if (filterState.status === "done" && !st.isComplete) return false;
      if (filterState.status === "pending" && st.isComplete) return false;
      if (q && !`${ch.masterName} ${ch.abVideoName || ""} ${ch.abTestName || ""} ${ch.eugLessonName || ""} ${ch.eugTestName || ""} ${ch.excelRedTag || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function renderChapterRows(tbody) {
    tbody.innerHTML = filteredChapters().map(ch => {
      const st = getChapterStats(ch), vol = VOLUMES.find(v => v.id === ch.volumeId), idx = state.order.indexOf(ch.id);
      const notes = st.notesTotal > 0 ? `<span class="tabular">${st.notesActualTotal}${st.notesEstTotal ? ` <span class="muted">+${st.notesEstTotal}e</span>` : ""} pg</span>${st.notesDone ? ' <span style="color:#6ee7b7">✓</span>' : ""}` : `<span class="muted">${esc(ch.notesLabel || "—")}</span>`;
      return `<tr class="${st.isComplete ? "is-done" : ""} ${ch.isSharedAssessment ? "is-shared" : ""}" data-open-ch="${ch.id}">
        <td style="width:42px;" onclick="event.stopPropagation()"><div class="reorder-btns"><button data-mv="-1" data-id="${ch.id}" ${idx <= 0 ? "disabled" : ""}>▲</button><button data-mv="1" data-id="${ch.id}" ${idx >= state.order.length - 1 ? "disabled" : ""}>▼</button></div></td>
        <td class="sync-name-cell"><strong>${esc(ch.masterName)}</strong><div class="sub-tags"><span class="chip" style="padding:1.5px 6px;font-size:9px;border-color:${vol.accent}66;color:${vol.accent}">VOL ${vol.code}</span>${ch.excelRedTag ? `<span class="chip chip-red" style="padding:1.5px 6px;font-size:9px;">Red: ${esc(ch.excelRedTag)}</span>` : ""}</div></td>
        <td class="plat-cell">${ch.abVideoName ? esc(ch.abVideoName) : '<span class="muted">—</span>'}<small>${ch.videosTotal ? `${st.videosDone}/${st.videosTotal}` : "No AB vid"}</small></td>
        <td class="plat-cell">${ch.abTestName ? esc(ch.abTestName) : '<span class="muted">—</span>'}<small>${ch.abLevels ? `${st.abDoneCount}/${st.abTotal} lvl` : "No AB test"}</small></td>
        <td class="plat-cell">${esc(ch.eugTestName || ch.eugLessonName || "—")}<small>${ch.eugLevelNames.length ? `${st.eugDoneCount}/${st.eugTotal} lvl` : "No EUG test"}</small></td>
        <td>${matchChip(ch.matchType)}</td><td>${notes}</td>
        <td class="tabular" style="min-width:98px;"><div style="font-size:11px;margin-bottom:3px;font-weight:750;">${pct(st.overallPct)}</div><div class="prog-bar"><div class="prog-fill" style="width:${pct(st.overallPct)};background:${vol.gradient}"></div></div></td>
      </tr>`;
    }).join("") || `<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--text-tertiary);">No chapters match.</td></tr>`;

    tbody.querySelectorAll("tr[data-open-ch]").forEach(r => r.addEventListener("click", () => openChapter(r.dataset.openCh, "chapters")));
    tbody.querySelectorAll("button[data-mv]").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      const i = state.order.indexOf(b.dataset.id), j = i + Number(b.dataset.mv);
      if (j < 0 || j >= state.order.length) return;
      [state.order[i], state.order[j]] = [state.order[j], state.order[i]];
      state.masterSchedule = buildMasterSchedule(state.order, state.settings, state.progress);
      saveState(); renderAllViews(); showToast("Order updated — schedule re-synced (progress kept!)");
    }));
  }
  function renderWpmeRows(tbody) {
    const w = state.wpme || createDefaultWpme();
    const q = wpmeSearch.trim().toLowerCase();
    let coreCursor = 0;
    const rows = WPME.units.map((u, uIdx) => {
      const hasMulti = u.passes >= 2;
      const coreIdx = hasMulti ? coreCursor++ : -1;
      const d1 = Boolean(w.pass1Done[uIdx]);
      const d2 = hasMulti ? Boolean(w.pass2Done[coreIdx]) : false;
      const d3 = hasMulti ? Boolean(w.pass3Done[coreIdx]) : false;
      const allDone = hasMulti ? (d1 && d2 && d3) : d1;
      return { u, uIdx, coreIdx, hasMulti, d1, d2, d3, allDone };
    }).filter(r => {
      if (wpmeFilter === "pending" && r.allDone) return false;
      if (wpmeFilter === "done" && !r.allDone) return false;
      if (wpmeFilter === "p1" && r.d1) return false;
      if (wpmeFilter === "p2" && (!r.hasMulti || r.d2)) return false;
      if (wpmeFilter === "p3" && (!r.hasMulti || r.d3)) return false;
      if (q && !`sec ${r.u.sec} ${r.u.secTitle} ${r.u.label} pp ${r.u.pageStart}-${r.u.pageEnd}`.toLowerCase().includes(q)) return false;
      return true;
    });

    tbody.innerHTML = rows.map(r => `
      <tr class="${r.allDone ? "is-done" : ""}">
        <td class="tabular" style="width:48px;font-weight:780;color:var(--text-tertiary);">§${r.u.sec}</td>
        <td class="sync-name-cell"><strong>${esc(r.u.secTitle)}</strong><div class="sub-tags"><span class="chip" style="padding:1.5px 6px;font-size:9px;">${r.hasMulti ? "3× Core" : "1× End Part"}</span></div></td>
        <td style="font-weight:750;">${esc(r.u.label)}</td>
        <td class="tabular">${r.u.pageStart}–${r.u.pageEnd}</td>
        <td class="tabular">${r.u.pages} pg</td>
        <td>
          <div class="wpme-pass-pills">
            <button type="button" class="wpme-pass-btn ${r.d1 ? "is-done" : ""}" data-wt-p="1" data-wt-i="${r.uIdx}">${r.d1 ? "✓ P1" : "Pass 1"}</button>
            ${r.hasMulti
              ? `<button type="button" class="wpme-pass-btn ${r.d2 ? "is-done" : ""}" data-wt-p="2" data-wt-i="${r.coreIdx}">${r.d2 ? "✓ P2" : "Pass 2"}</button>
                 <button type="button" class="wpme-pass-btn ${r.d3 ? "is-done" : ""}" data-wt-p="3" data-wt-i="${r.coreIdx}">${r.d3 ? "✓ P3" : "Pass 3"}</button>`
              : `<span class="wpme-pass-btn is-na">1× Only</span>`}
          </div>
        </td>
      </tr>`).join("") || `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-tertiary);">No WPME sessions match.</td></tr>`;

    tbody.querySelectorAll("[data-wt-p]").forEach(btn => btn.addEventListener("click", () => {
      toggleWpmePass(Number(btn.dataset.wtP), Number(btn.dataset.wtI));
    }));
  }
  function renderChapters() {
    const el = document.getElementById("view-chapters");
    const modeSwitch = `<div class="chapters-mode-switch" role="tablist">
      <button type="button" class="${chaptersSubMode === "ipmat" ? "is-active" : ""}" data-ch-mode="ipmat">IPMAT (${BASE_CHAPTERS.length})</button>
      <button type="button" class="${chaptersSubMode === "wpme" ? "is-active" : ""}" data-ch-mode="wpme">Word Power Made Easy (${WPME.units.length})</button>
    </div>`;

    if (chaptersSubMode === "wpme") {
      const wp = getWpmeStats();
      el.innerHTML = `<div class="section-header glass"><div><h2>Word Power Made Easy</h2><p>Index §§3–19 (pp. 31–514) · 47 core sessions ×3 + Ch 18–19 ×1 · Preserved 1,600 buffer before 1 Apr</p></div>${modeSwitch}</div>
        <div class="wpme-summary-strip tabular">
          <div class="wpme-kpi glass"><span>Actual Book Done</span><strong>${wp.bookPagesDone} / ${WPME.actualTotalPages}</strong><small>${wp.blocksDone}/${wp.totalBlocks} session-passes</small></div>
          <div class="wpme-kpi glass"><span>1,600 Buffer Target</span><strong>${wp.bufferPagesRem} left</strong><small>Divided by ${wp.daysToApr1}d left before 1 Apr</small></div>
          <div class="wpme-kpi glass"><span>Daily Rounded Goal</span><strong>${wp.dailyTarget} pg/day</strong><small>Today logged: ${wp.todayLogged} pg</small></div>
          <div class="wpme-kpi glass"><span>Pass Breakdown</span><strong>P1 ${wp.p1Done}/${wp.p1Total}</strong><small>P2 ${wp.p2Done}/${wp.p2Total} · P3 ${wp.p3Done}/${wp.p3Total}</small></div>
        </div>
        <div class="toolbar glass">
          <input class="search-input" id="w-q" type="search" placeholder="Search section, Session #, or page range..." value="${esc(wpmeSearch)}" />
          <select class="filter-select" id="w-flt">
            <option value="all" ${wpmeFilter === "all" ? "selected" : ""}>All 49 Index Units</option>
            <option value="pending" ${wpmeFilter === "pending" ? "selected" : ""}>Remaining Any Pass</option>
            <option value="p1" ${wpmeFilter === "p1" ? "selected" : ""}>Pending Pass 1</option>
            <option value="p2" ${wpmeFilter === "p2" ? "selected" : ""}>Pending Pass 2</option>
            <option value="p3" ${wpmeFilter === "p3" ? "selected" : ""}>Pending Pass 3</option>
            <option value="done" ${wpmeFilter === "done" ? "selected" : ""}>Completed All Passes</option>
          </select>
        </div>
        <div class="chapter-table-wrap glass"><div class="chapter-table-scroll"><table class="sync-table"><thead><tr><th>Sec</th><th>Index Chapter (Starting §3)</th><th>Unit</th><th>Pages Range</th><th>Length</th><th>3-Pass Sync</th></tr></thead><tbody id="w-tb"></tbody></table></div></div>`;
      const tb = el.querySelector("#w-tb"); renderWpmeRows(tb);
      el.querySelectorAll("[data-ch-mode]").forEach(b => b.addEventListener("click", () => { chaptersSubMode = b.dataset.chMode; renderChapters(); }));
      el.querySelector("#w-q").addEventListener("input", e => { wpmeSearch = e.target.value; renderWpmeRows(tb); });
      el.querySelector("#w-flt").addEventListener("change", e => { wpmeFilter = e.target.value; renderWpmeRows(tb); });
      return;
    }

    el.innerHTML = `<div class="section-header glass"><div><h2>Chapters</h2><p>Master · AB Videos · AB Test · Entrance UG side-by-side.</p></div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">${modeSwitch}<button class="btn btn-glass btn-sm" id="btn-csv">Export CSV</button></div></div>
      <div class="toolbar glass">
        <input class="search-input" id="c-q" type="search" placeholder="Search chapter, AB name, EUG name, red row..." value="${esc(filterState.search)}" />
        <select class="filter-select" id="c-vol"><option value="all">All Volumes</option>${VOLUMES.map(v => `<option value="${v.id}" ${filterState.volume === v.id ? "selected" : ""}>VOL ${v.code}</option>`).join("")}</select>
        <select class="filter-select" id="c-mat"><option value="all">All Matches</option>${["Direct","Partial","Included","Separate","Shared"].map(m => `<option value="${m}" ${filterState.match === m ? "selected" : ""}>${m}</option>`).join("")}</select>
        <select class="filter-select" id="c-st"><option value="all">All Status</option><option value="pending" ${filterState.status === "pending" ? "selected" : ""}>Pending</option><option value="done" ${filterState.status === "done" ? "selected" : ""}>Done</option></select>
        <button class="btn ${filterState.redOnly ? "btn-primary" : "btn-glass"} btn-sm" id="c-red">Excel Red</button>
      </div>
      <div class="chapter-table-wrap glass"><div class="chapter-table-scroll"><table class="sync-table"><thead><tr><th>#</th><th>Master Chapter</th><th>AB Videos</th><th>AB Test</th><th>Entrance UG</th><th>Match</th><th>Notes</th><th>Progress</th></tr></thead><tbody id="c-tb"></tbody></table></div></div>`;
    const tb = el.querySelector("#c-tb"); renderChapterRows(tb);
    el.querySelectorAll("[data-ch-mode]").forEach(b => b.addEventListener("click", () => { chaptersSubMode = b.dataset.chMode; renderChapters(); }));
    el.querySelector("#c-q").addEventListener("input", e => { filterState.search = e.target.value; renderChapterRows(tb); });
    el.querySelector("#c-vol").addEventListener("change", e => { filterState.volume = e.target.value; renderChapterRows(tb); });
    el.querySelector("#c-mat").addEventListener("change", e => { filterState.match = e.target.value; renderChapterRows(tb); });
    el.querySelector("#c-st").addEventListener("change", e => { filterState.status = e.target.value; renderChapterRows(tb); });
    el.querySelector("#c-red").addEventListener("click", () => { filterState.redOnly = !filterState.redOnly; renderChapters(); });
    el.querySelector("#btn-csv").addEventListener("click", exportCSV);
  }

  /* -------------------- TAB 5: WEEKLY (LIVE CROSSED/CIRCLED LEVELS + PARTIAL VIDEO BARS!) -------------------- */
  function weekCardHTML(wk, isAll = false) {
    const realToday = dateKey();
    const wkStatuses = wk.allTasks.map(getTaskStatus);
    const doneCount = wkStatuses.filter(s => s.state === "done").length;
    const partCount = wkStatuses.filter(s => s.state === "partial").length;
    const sum = st => wk.allTasks.filter(t => t.stage === st).reduce((a, t) => a + t.units, 0);

    const dayGroups = wk.days.map(day => {
      const ds = day.tasks.map(getTaskStatus);
      const dd = ds.filter(s => s.state === "done").length;
      const dp = ds.filter(s => s.state === "partial").length;
      const dRemHrs = ds.reduce((a, s) => a + s.remHrs, 0);
      const dTotHrs = ds.reduce((a, s) => a + s.totalHrs, 0);
      const isToday = day.dateKey === realToday;
      const isOverdue = realToday >= CFG.startDate && day.dateKey < realToday && dd < day.tasks.length;
      const headCls = isToday ? "is-today" : (isOverdue ? "is-overdue" : "");
      const flashCls = !isAll && pendingFlashDateKey === day.dateKey ? "flash" : "";

      return `<div class="week-day-group ${flashCls}" data-day-anchor="${day.dateKey}">
        <div class="week-day-head ${headCls}">
          <span>Day ${day.dayNum} · ${fmtDayShort(day.dateKey)}${isToday ? " · TODAY" : (isOverdue ? " · OVERDUE" : "")}</span>
          <span class="wd-right tabular">${dd}/${day.tasks.length}${dp ? ` · ${dp} partial` : ""} · ${dd === day.tasks.length ? hrs(dTotHrs) : `${hrs(dRemHrs)} left`}</span>
        </div>
        <div class="week-task-list">
          ${day.tasks.map(it => {
            const ts = getTaskStatus(it);
            const chkCls = ts.state === "done" ? "checked" : (ts.state === "partial" ? "is-partial" : "");
            const chkTxt = ts.state === "done" ? "✓" : (ts.state === "partial" ? `${ts.done}/${ts.total}` : "");
            const rowHrs = ts.state === "done" ? hrs(ts.totalHrs) : (ts.state === "partial" ? `${hrs(ts.remHrs)} left` : hrs(ts.totalHrs));
            return `<div class="week-task ${chkCls}">
              <button class="wt-check ${ts.state === "partial" ? "is-partial" : ""}" data-sync-task="${it.id}" aria-label="${ts.state === "done" ? "Unmark" : "Complete remaining"} ${esc(it.masterName)}">${chkTxt}</button>
              <span class="wt-stage-badge ${it.stage}">${it.stageLabel}</span>
              <div class="wt-body" data-open-ch="${it.chapterId}" data-stage="${it.stage}">
                <div class="wt-title">${esc(it.masterName)} <span style="opacity:0.65;font-size:10px;">(VOL ${esc(it.volumeCode)})</span></div>
                ${renderInteractiveDetail(it, ts)}
              </div>
              <div class="wt-hrs tabular">${rowHrs}</div>
            </div>`;
          }).join("")}
        </div>
      </div>`;
    }).join("");

    return `<div class="week-sheet glass" id="${isAll ? "" : "single-week-sheet"}">
      <div class="week-sheet-head">
        <div>
          <h3>Week ${wk.num} — ${fmtShort(wk.start)} to ${fmtShort(wk.end)}</h3>
          <p>${doneCount}/${wk.allTasks.length} tasks done${partCount ? ` · ${partCount} in progress` : ""} · ${hrs(wk.remHrs)} left of ${hrs(wk.totalHrs)}</p>
        </div>
        <div class="week-kpis tabular">
          <div class="week-kpi">Left<strong>${hrs(wk.remHrs)}</strong></div>
          <div class="week-kpi">Done<strong>${doneCount}/${wk.allTasks.length}</strong></div>
          <div class="week-kpi">Videos<strong>${sum("vid")}</strong></div>
          <div class="week-kpi">AB Test<strong>${sum("ab")} lvl</strong></div>
          <div class="week-kpi">EUG<strong>${sum("eug")} lvl</strong></div>
        </div>
      </div>
      ${dayGroups}
    </div>`;
  }

  function renderWeekly() {
    const root = document.getElementById("weekly-dynamic-root");
    const weeks = getWeeksFromSchedule();
    if (!weeks.some(w => w.num === state.selectedWeek)) state.selectedWeek = weeks[0]?.num || 1;
    const activeWk = weeks.find(w => w.num === state.selectedWeek) || weeks[0];

    const overflowBanner = state.masterSchedule.overflowDays > 0
      ? `<div class="section-header glass" style="border-color:rgba(251,113,133,0.55);margin-bottom:14px;"><div><h2 style="font-size:16px;color:#fecdd3;">Schedule Exceeds ${weeks.length} Weeks</h2><p>+${state.masterSchedule.overflowDays} more days (${hrs(state.masterSchedule.overflowHrs)}) continue past Week ${weeks.length} up to <strong>${fmtForecastDate(computeFinishDate())}</strong> at ${state.settings.dailyHours}h/day.</p></div></div>`
      : "";

    root.innerHTML = `
      <div class="section-header glass">
        <div>
          <h2>Weekly Targets</h2>
          <p>Tap any level chip (<code>L1–L4</code> / <code>L1–L5</code>) right here — cleared levels slash emerald, remaining levels glow circled!</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-glass btn-sm" id="btn-pr1">🖨 Print Week ${activeWk ? activeWk.num : 1}</button>
          <button class="btn btn-primary btn-sm" id="btn-prAll">🖨 Print All ${weeks.length} Weeks</button>
        </div>
      </div>
      ${overflowBanner}
      <div class="week-pills">
        ${weeks.map(wk => {
          const ws = wk.allTasks.map(getTaskStatus);
          const dc = ws.filter(s => s.state === "done").length;
          const pc = ws.filter(s => s.state === "partial").length;
          return `<button class="week-pill ${wk.num === state.selectedWeek ? "active" : ""} ${wk.overDeadline ? "over-deadline" : ""}" data-wn="${wk.num}">
            <div class="wp-num">Week ${wk.num}</div>
            <div class="wp-date">${fmtShort(wk.start)}–${fmtShort(wk.end)}</div>
            <div class="wp-hrs tabular">${dc}/${wk.allTasks.length}${pc ? ` · ${pc}p` : ""}</div>
          </button>`;
        }).join("")}
      </div>
      ${activeWk ? weekCardHTML(activeWk, false) : ""}
      <div id="print-all-weeks-container">${weeks.map(wk => weekCardHTML(wk, true)).join("")}</div>`;

    root.querySelectorAll("[data-wn]").forEach(b => b.addEventListener("click", () => { state.selectedWeek = Number(b.dataset.wn); saveState(); renderWeekly(); }));
    bindTaskEvents(root, "weekly");
    root.querySelector("#btn-pr1").addEventListener("click", () => { document.body.classList.remove("print-mode-all"); print(); });
    root.querySelector("#btn-prAll").addEventListener("click", () => { document.body.classList.add("print-mode-all"); print(); });

    if (pendingFlashDateKey) {
      const target = root.querySelector(`#single-week-sheet [data-day-anchor="${pendingFlashDateKey}"]`);
      pendingFlashDateKey = null;
      if (target) setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    }
  }
  window.addEventListener("afterprint", () => document.body.classList.remove("print-mode-all"));

  /* -------------------- EXPORTS -------------------- */
  const dl = (txt, name, mime) => {
    const u = URL.createObjectURL(new Blob([txt], { type: mime }));
    const a = document.createElement("a"); a.href = u; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 1500);
  };
  const exportJSON = () => { dl(JSON.stringify(state, null, 2), "ipmat-indore-2027-backup.json", "application/json"); showToast("Backup exported!"); };
  const exportCSV = () => {
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Order","Volume","Master Chapter","AB Video","Vids Done","Vids Total","Notes Actual","Notes Est","Notes Done","AB Test","AB Done","AB Total","Entrance UG","EUG Done","EUG Total","Match","Excel Red","Progress"].map(q).join(",")];
    getOrderedChapters().forEach((ch, i) => {
      const s = getChapterStats(ch), v = VOLUMES.find(x => x.id === ch.volumeId);
      rows.push([i + 1, `VOL ${v.code}`, ch.masterName, ch.abVideoName || "—", s.videosDone, s.videosTotal, s.notesActualTotal, s.notesEstTotal, s.notesDone ? "Yes" : "No", ch.abTestName || "—", s.abDoneCount, s.abTotal, ch.eugTestName || ch.eugLessonName || "—", s.eugDoneCount, s.eugTotal, ch.matchType, ch.excelRedTag || "", pct(s.overallPct)].map(q).join(","));
    });
    dl("\uFEFF" + rows.join("\r\n"), "IPMAT_Indore_2027_Sync.csv", "text/csv;charset=utf-8"); showToast("CSV exported!");
  };

  /* -------------------- TAB 2: WHY (SEAMLESS VISION BOARD + 2.8× LIVE BG + 1440P REFLECTION 0:10–1:10) -------------------- */
  let whyBuilt = false, whyIntroLocked = false, whyUnlocked = false, whyMuted = false;
  let whyDelayTimer = 0, whyFallbackTimer = 0;
  let whyNoCap = null, whyWavy = null, whySpotVid = null;
  let whyCurPhotoIdx = 0, whyCurSpotIdx = 0;
  let whyFlagClicks = 0, whyFlagTimer = 0;
  let whyReplayGraceUntil = 0;
  let whyLastLockToastAt = 0;
  let wpRampRaf = 0;
  let whyWavyBufferTimer = 0, whyWavyFadeTimer = 0;
  let whyHoverPreviewActive = false;
  let whySpoilerRaf = 0;
  let whyWakeAudioFn = null;
  let whyPreloadObs = null;
  let whyIntroPrefetchRunning = false;
  let whyPrefetchGen = 0;
  let whyMusicPreloadPromise = null;
  const whyBlobCache = new Map();
  const whyBlobInflight = new Map();

  /* -------------------- PERMANENT OFFLINE CACHE + MANDATORY CINEMA PRELOADER (v30) -------------------- */
  const MEDIA_CACHE_NAME = "study-media-v24"; // Immutable media store preserved across app updates
  const CACHE_FLAG_KEY = "cinema_cache_v30";
  let cinemaCacheState = { status: "checking", cachedBytes: 0, totalBytes: 0, cachedCount: 0, totalCount: 0 };
  let cinemaManifestCache = null;
  let cinemaFillPromise = null;
  let cinemaBgRunning = false;
  let cinemaHydratedBlobs = false;

  function formatMB(bytes) {
    return `${(Math.max(0, bytes) / 1048576).toFixed(1)} MB`;
  }
  function formatSpeed(bps) {
    if (!Number.isFinite(bps) || bps <= 0) return "--";
    return bps >= 1048576 ? `${(bps / 1048576).toFixed(2)} MB/s` : `${Math.round(bps / 1024)} KB/s`;
  }
  function formatETA(sec) {
    if (!Number.isFinite(sec) || sec <= 0 || sec > 36000) return "Calculating…";
    if (sec < 60) return `${Math.ceil(sec)}s left`;
    const m = Math.floor(sec / 60), s = Math.round(sec % 60);
    return `${m}m ${String(s).padStart(2, "0")}s left`;
  }
  function updateCacheStatusUI() {
    const pill = document.getElementById("cache-status-pill");
    if (!pill) return;
    if (!location.protocol.startsWith("http")) {
      pill.className = "cache-status-pill is-pending";
      pill.textContent = "Local mode — full cache runs on GitHub Pages";
      return;
    }
    if (cinemaCacheState.status === "ready") {
      pill.className = "cache-status-pill";
      pill.textContent = `✓ ${formatMB(cinemaCacheState.cachedBytes || cinemaCacheState.totalBytes)} cached offline · Zero-lag max quality`;
    } else if (cinemaCacheState.status === "loading") {
      const pctTxt = cinemaCacheState.totalBytes > 0 ? Math.round((cinemaCacheState.cachedBytes / cinemaCacheState.totalBytes) * 100) : 0;
      pill.className = "cache-status-pill is-pending";
      pill.textContent = `Downloading… ${pctTxt}% (${formatMB(cinemaCacheState.cachedBytes)} / ${formatMB(cinemaCacheState.totalBytes)})`;
    } else {
      pill.className = "cache-status-pill is-pending";
      pill.textContent = "Offline cinema cache not complete yet";
    }
  }
  function guessMediaMime(pathname, fallback) {
    if (fallback) return fallback;
    const p = (pathname || "").toLowerCase();
    if (p.endsWith(".mp4") || p.endsWith(".m4s")) return "video/mp4";
    if (p.endsWith(".mp3")) return "audio/mpeg";
    if (p.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
    if (p.endsWith(".webp")) return "image/webp";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
    if (p.endsWith(".js")) return "application/javascript";
    return "application/octet-stream";
  }
  function registerCinemaSW() {
    if (!location.protocol.startsWith("http") || !("serviceWorker" in navigator)) return;
    const swUrl = new URL("sw.js?v=why42", document.baseURI);
    const swScope = new URL("./", document.baseURI).pathname;
    navigator.serviceWorker.register(swUrl.href, { scope: swScope }).catch(() => {});
    try { navigator.storage?.persist?.().catch(() => {}); } catch {}
  }
  async function loadMediaManifest() {
    if (cinemaManifestCache) return cinemaManifestCache;
    try {
      const mUrl = new URL("media-manifest.json?v=why24", document.baseURI);
      const res = await fetch(mUrl.href, { cache: "no-store" });
      if (!res.ok) return null;
      cinemaManifestCache = await res.json();
      return cinemaManifestCache;
    } catch { return null; }
  }
  async function fetchIntoCacheWithProgress(cache, item, onBytes) {
    const cleanUrl = new URL(item.url, document.baseURI);
    cleanUrl.search = "";
    const existing = await cache.match(cleanUrl.href);
    if (existing) {
      onBytes(item.bytes || 0);
      return true;
    }
    const res = await fetch(cleanUrl.href, { cache: "no-cache" });
    if (!res.ok || res.status !== 200) throw new Error(`HTTP ${res.status}`);
    if (!res.body || typeof res.body.getReader !== "function") {
      const buf = await res.arrayBuffer();
      onBytes(buf.byteLength || item.bytes || 0);
      await cache.put(cleanUrl.href, new Response(buf, { status: 200, headers: res.headers }));
      return true;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.byteLength;
      onBytes(value.byteLength);
    }
    const merged = new Uint8Array(got);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
    const hdrs = new Headers();
    const ct = guessMediaMime(cleanUrl.pathname, res.headers.get("Content-Type"));
    if (ct) hdrs.set("Content-Type", ct);
    hdrs.set("Content-Length", String(got));
    await cache.put(cleanUrl.href, new Response(merged, { status: 200, headers: hdrs }));
    return true;
  }
  function dismissCinemaLoader() {
    const el = document.getElementById("cinema-loader");
    document.documentElement.classList.remove("needs-cinema-load");
    if (!el) return;
    el.classList.add("is-leaving");
    setTimeout(() => { el.classList.remove("is-active", "is-leaving"); }, 420);
  }
  // Hydrate live wallpaper + No Cap + Wavy straight from SSD cache into instant 0 ms Blob URLs!
  async function hydrateCoreMediaFromCache() {
    if (cinemaHydratedBlobs) return;
    cinemaHydratedBlobs = true;
    const wp = document.getElementById("live-wallpaper-video");
    const fallbackWp = () => {
      if (wp && !wp.getAttribute("src")) {
        wp.src = wp.dataset.src || "assets/iim-indore-live.mp4";
        wp.load();
      }
      initLiveWallpaper();
    };
    if (!location.protocol.startsWith("http") || !("caches" in window)) { fallbackWp(); return; }
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const bindBlob = async rel => {
        const u = new URL(rel, document.baseURI); u.search = "";
        const hit = await cache.match(u.href);
        if (!hit) return null;
        const b = await hit.blob();
        const url = URL.createObjectURL(b);
        whyBlobCache.set(rel, url);
        return url;
      };
      const [wpUrl, ncUrl, wvUrl] = await Promise.all([
        bindBlob("assets/iim-indore-live.mp4"),
        bindBlob("assets/why/no-cap.mp3"),
        bindBlob("assets/why/wavy.mp3")
      ]);
      if (wp) {
        wp.src = wpUrl || wp.dataset.src || "assets/iim-indore-live.mp4";
        wp.load();
      }
      bindWhyAudioElements();
      if (whyNoCap && ncUrl) { whyNoCap.src = ncUrl; whyNoCap.load(); }
      if (whyWavy && wvUrl) { whyWavy.src = wvUrl; whyWavy.load(); }
      initLiveWallpaper();
    } catch {
      fallbackWp();
    }
  }
  // Mandatory full-asset download gate — NO skip button! Once 100% finishes, ZERO lag forever!
  function runCinemaCacheFill({ showOverlay = true } = {}) {
    if (cinemaFillPromise) return cinemaFillPromise;
    const loader = document.getElementById("cinema-loader");
    const retryBtn = document.getElementById("cl-retry-btn");
    if (showOverlay && loader) {
      document.documentElement.classList.add("needs-cinema-load");
      loader.classList.remove("is-leaving");
      loader.classList.add("is-active");
    }
    if (retryBtn) retryBtn.classList.remove("show");

    cinemaFillPromise = (async () => {
      if (!location.protocol.startsWith("http") || !("caches" in window)) {
        dismissCinemaLoader();
        cinemaCacheState.status = "idle";
        updateCacheStatusUI();
        await hydrateCoreMediaFromCache();
        return false;
      }
      const manifest = await loadMediaManifest();
      if (!manifest || !Array.isArray(manifest.items) || !manifest.items.length) {
        const stageEl = document.getElementById("cl-stage");
        if (stageEl) stageEl.textContent = "Could not load media list — check your connection.";
        if (retryBtn) {
          retryBtn.classList.add("show");
          retryBtn.onclick = () => { cinemaFillPromise = null; runCinemaCacheFill({ showOverlay: true }); };
        }
        return false;
      }

      const items = manifest.items;
      const totalBytes = manifest.totalBytes || items.reduce((a, x) => a + (x.bytes || 0), 0);
      const cache = await caches.open(MEDIA_CACHE_NAME);

      // Fast check against Cache API: reuse every single file already on disk!
      const missing = [];
      let doneBytes = 0;
      let doneCount = 0;
      await Promise.all(items.map(async item => {
        const cleanUrl = new URL(item.url, document.baseURI);
        cleanUrl.search = "";
        const hit = await cache.match(cleanUrl.href);
        if (hit) { doneBytes += item.bytes || 0; doneCount++; }
        else missing.push(item);
      }));

      cinemaCacheState = { status: missing.length ? "loading" : "ready", cachedBytes: doneBytes, totalBytes, cachedCount: doneCount, totalCount: items.length };
      updateCacheStatusUI();

      if (!missing.length) {
        try { localStorage.setItem(CACHE_FLAG_KEY, "1"); } catch {}
        await hydrateCoreMediaFromCache();
        dismissCinemaLoader();
        return true;
      }

      // Ensure overlay is locked onscreen until 100% of missing assets are safely on disk
      if (loader) {
        document.documentElement.classList.add("needs-cinema-load");
        loader.classList.remove("is-leaving");
        loader.classList.add("is-active");
      }

      const barFill = document.getElementById("cl-bar-fill");
      const pctEl = document.getElementById("cl-pct");
      const mbEl = document.getElementById("cl-mb");
      const stageEl = document.getElementById("cl-stage");
      const speedEl = document.getElementById("cl-speed");
      const etaEl = document.getElementById("cl-eta");
      const startTime = performance.now();
      const baseBytes = doneBytes;
      let paintQueued = false;

      const groupLabels = {
        wallpaper: "Downloading live campus & 4K wallpaper…",
        audio: "Downloading No Cap & Wavy lossless audio…",
        engine: "Downloading HLS playback engine…",
        poster: "Downloading native-resolution video posters…",
        photo: "Downloading 4K Butterfly, Trophy, Podium & Vision Board…",
        video: "Downloading full 2K / 1080p / 60fps videos…"
      };
      let currentGroup = missing[0]?.group || "wallpaper";

      const paintUI = () => {
        paintQueued = false;
        const clamped = Math.min(totalBytes, doneBytes);
        cinemaCacheState.cachedBytes = clamped;
        const ratio = totalBytes > 0 ? Math.min(1, clamped / totalBytes) : 1;
        // Start visually at 3% immediately for engagement and glide cleanly 3% -> 100%!
        const dispRatio = Math.min(1, 0.03 + ratio * 0.97);
        const dispPct = ratio >= 1 ? 100 : Math.min(99, Math.max(3, Math.floor(dispRatio * 100)));
        const elapsedSec = Math.max(0.25, (performance.now() - startTime) / 1000);
        const downloadedNow = Math.max(0, clamped - baseBytes);
        const bps = downloadedNow / elapsedSec;
        const remBytes = Math.max(0, totalBytes - clamped);
        if (barFill) barFill.style.transform = `scaleX(${dispRatio.toFixed(4)})`;
        if (pctEl) pctEl.textContent = `${dispPct}%`;
        if (mbEl) mbEl.textContent = `${formatMB(clamped)} / ${formatMB(totalBytes)}`;
        if (speedEl) speedEl.textContent = `${formatSpeed(bps)} · ${doneCount}/${items.length} files`;
        if (etaEl) etaEl.textContent = remBytes > 0 ? formatETA(remBytes / Math.max(1000, bps)) : "Ready!";
        if (stageEl) stageEl.textContent = groupLabels[currentGroup] || "Downloading max-quality media…";
        updateCacheStatusUI();
      };
      const schedulePaint = () => { if (!paintQueued) { paintQueued = true; requestAnimationFrame(paintUI); } };
      paintUI();

      // 10 parallel HTTP/2 workers + up to 4 retries per file for fastest possible zero-gap caching!
      const workers = 10;
      let qi = 0;
      let failedItems = 0;
      cinemaBgRunning = true;

      const runWorker = async () => {
        while (qi < missing.length) {
          const item = missing[qi++];
          currentGroup = item.group || currentGroup;
          schedulePaint();
          let ok = false;
          for (let attempt = 0; attempt < 4 && !ok; attempt++) {
            let added = 0;
            try {
              await fetchIntoCacheWithProgress(cache, item, b => { added += b; doneBytes += b; schedulePaint(); });
              ok = true;
              doneCount++;
            } catch {
              doneBytes = Math.max(baseBytes, doneBytes - added);
              if (attempt < 3) await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
            }
          }
          if (!ok) failedItems++;
          schedulePaint();
        }
      };

      await Promise.all(Array.from({ length: Math.min(workers, missing.length) }, runWorker));
      cinemaBgRunning = false;

      if (failedItems > 0) {
        cinemaCacheState.status = "partial";
        if (stageEl) stageEl.textContent = `${failedItems} file(s) interrupted — tap Retry to finish.`;
        if (retryBtn) {
          retryBtn.classList.add("show");
          retryBtn.onclick = () => { cinemaFillPromise = null; runCinemaCacheFill({ showOverlay: true }); };
        }
        updateCacheStatusUI();
        return false;
      }

      cinemaCacheState = { status: "ready", cachedBytes: totalBytes, totalBytes, cachedCount: items.length, totalCount: items.length };
      try { localStorage.setItem(CACHE_FLAG_KEY, "1"); } catch {}
      paintUI();
      if (pctEl) pctEl.textContent = "100%";
      if (barFill) barFill.style.transform = "scaleX(1)";
      if (stageEl) stageEl.textContent = "100% downloaded · Launching zero-lag cinema…";
      await hydrateCoreMediaFromCache();
      await new Promise(r => setTimeout(r, 220));
      dismissCinemaLoader();
      updateCacheStatusUI();
      return true;
    })().finally(() => { cinemaFillPromise = null; });
    return cinemaFillPromise;
  }
  async function redownloadCinemaCache() {
    if (!location.protocol.startsWith("http") || !("caches" in window)) {
      showToast("Offline cache only runs on the live GitHub Pages site.");
      return;
    }
    try { localStorage.removeItem(CACHE_FLAG_KEY); } catch {}
    cinemaHydratedBlobs = false;
    cinemaFillPromise = null;
    try { await caches.delete(MEDIA_CACHE_NAME); } catch {}
    whyWarmedUrls.clear();
    whyPlaylistSegs.clear();
    whyBlobCache.clear();
    document.documentElement.classList.add("needs-cinema-load");
    const loader = document.getElementById("cinema-loader");
    if (loader) loader.classList.remove("is-leaving");
    runCinemaCacheFill({ showOverlay: true });
  }
  async function initCinemaCacheGate(onReady) {
    registerCinemaSW();
    if (!location.protocol.startsWith("http") || !("caches" in window)) {
      dismissCinemaLoader();
      await hydrateCoreMediaFromCache();
      onReady?.();
      return;
    }
    const alreadyDone = localStorage.getItem(CACHE_FLAG_KEY) === "1";
    if (alreadyDone) {
      // Fast <15ms integrity check: confirm Cache API actually still holds all assets!
      try {
        const cache = await caches.open(MEDIA_CACHE_NAME);
        const keys = await cache.keys();
        if (keys.length >= 220) {
          cinemaCacheState = { status: "ready", cachedBytes: 153812422, totalBytes: 153812422, cachedCount: keys.length, totalCount: keys.length };
          updateCacheStatusUI();
          // One-time surgical 130 KB refresh for cropped borderless podium.webp without re-downloading 146.7 MB!
          if (localStorage.getItem("podium_fix_v32") !== "1") {
            (async () => {
              try {
                const u = new URL("assets/why/podium.webp", document.baseURI); u.search = "";
                await cache.delete(u.href);
                await fetchIntoCacheWithProgress(cache, { url: "assets/why/podium.webp", bytes: 130230 }, () => {});
                localStorage.setItem("podium_fix_v32", "1");
              } catch {}
            })();
          }
          await hydrateCoreMediaFromCache();
          dismissCinemaLoader();
          onReady?.();
          return;
        }
      } catch {}
    }
    // Not fully cached -> mandatory download screen (NO skip!) until 100% ready!
    const ok = await runCinemaCacheFill({ showOverlay: true });
    if (ok) onReady?.();
    else {
      // Wait for user to retry cleanly until all files succeed
      const waitLoop = async () => {
        while (cinemaCacheState.status !== "ready") {
          await new Promise(r => setTimeout(r, 600));
        }
        onReady?.();
      };
      waitLoop();
    }
  }

  function bindWhyAudioElements() {
    if (!whyNoCap) whyNoCap = document.getElementById("why-no-cap-audio");
    if (!whyWavy) whyWavy = document.getElementById("why-wavy-audio");
  }
  function prewarmWhyMedia(src, onDone, highPriority = false) {
    if (!src || !location.protocol.startsWith("http") || navigator.connection?.saveData) { onDone?.(null); return; }
    if (whyBlobCache.has(src)) { onDone?.(whyBlobCache.get(src)); return; }
    if (whyBlobInflight.has(src)) { whyBlobInflight.get(src).then(onDone); return; }
    const p = fetch(src, highPriority ? { priority: "high" } : undefined)
      .then(r => (r.ok ? r.blob() : null))
      .then(b => {
        const url = b ? URL.createObjectURL(b) : null;
        if (url) whyBlobCache.set(src, url);
        whyBlobInflight.delete(src);
        onDone?.(url);
        return url;
      })
      .catch(() => { whyBlobInflight.delete(src); onDone?.(null); return null; });
    whyBlobInflight.set(src, p);
  }
  /* ---- Live Wallpaper 1s Velocity Speed-Ramp (ZERO Zoom! Stepped GPU-friendly rate strictly on Why entry!) ---- */
  const WP_BURST_SPEED = 5.2;
  const WP_DIP_SPEED = 0.85;
  const WP_CRUISE_SPEED = 1.5;

  function runWallpaperCinemaRamp({ syncAudio = false, audioEl = null } = {}) {
    const wp = document.getElementById("live-wallpaper-video");
    if (!wp) return;
    cancelAnimationFrame(wpRampRaf);
    wp.defaultMuted = true;
    wp.muted = true;
    wp.loop = true;
    wp.playsInline = true;
    wp.preload = "auto";
    wp.style.transform = "";
    if (syncAudio) {
      try { wp.currentTime = 0; } catch {}
    }
    if (wp.paused) wp.play?.().catch(() => {});

    const waitStart = performance.now();
    let rampStartMs = 0;
    let lastRate = WP_CRUISE_SPEED;
    let lastRateAt = 0;

    const step = now => {
      if (!document.body.classList.contains("why-active")) {
        wp.playbackRate = WP_CRUISE_SPEED;
        wpRampRaf = 0;
        return;
      }
      const hasAudibleAudio = Boolean(syncAudio && audioEl && !audioEl.paused && audioEl.volume > 0.05);
      if (syncAudio && audioEl && !hasAudibleAudio && (now - waitStart) < 550) {
        if (Math.abs(lastRate - 1.3) > 0.1) { wp.playbackRate = 1.3; lastRate = 1.3; }
        wpRampRaf = requestAnimationFrame(step);
        return;
      }
      if (!rampStartMs) {
        rampStartMs = now;
        if (wp.paused) wp.play?.().catch(() => {});
      }
      const t = hasAudibleAudio ? audioEl.currentTime : ((now - rampStartMs) / 1000);
      let sp = WP_CRUISE_SPEED;

      if (t < 0.20) {
        const u = Math.max(0, t / 0.20);
        sp = 1.8 + (WP_BURST_SPEED - 1.8) * (u * u);
      } else if (t < 0.78) {
        sp = WP_BURST_SPEED;
      } else if (t < 1.18) {
        const u = (t - 0.78) / 0.40;
        sp = WP_BURST_SPEED - (WP_BURST_SPEED - WP_DIP_SPEED) * (1 - Math.pow(1 - u, 4));
      } else if (t < 1.55) {
        sp = WP_DIP_SPEED;
      } else if (t < 2.10) {
        const u = (t - 1.55) / 0.55;
        sp = WP_DIP_SPEED + (WP_CRUISE_SPEED - WP_DIP_SPEED) * (1 - Math.pow(1 - u, 3));
      } else {
        wp.playbackRate = WP_CRUISE_SPEED;
        wpRampRaf = 0;
        return;
      }

      const clamped = Math.max(0.6, Math.min(5.5, sp));
      // Throttle playbackRate updates to >=55ms steps so Chromium's media clock never stalls at 120Hz!
      if (Math.abs(clamped - lastRate) >= 0.16 && (now - lastRateAt) >= 55) {
        wp.playbackRate = clamped;
        lastRate = clamped;
        lastRateAt = now;
      }
      wpRampRaf = requestAnimationFrame(step);
    };
    wpRampRaf = requestAnimationFrame(step);
  }
  function ensureLiveWallpaperPlaying({ ramp = false, syncAudio = false, audioEl = null } = {}) {
    const wp = document.getElementById("live-wallpaper-video");
    if (!wp) return;
    wp.defaultMuted = true;
    wp.muted = true;
    wp.loop = true;
    wp.playsInline = true;
    wp.preload = "auto";
    wp.style.transform = "";
    if (ramp && document.body.classList.contains("why-active")) { runWallpaperCinemaRamp({ syncAudio, audioEl }); return; }
    if (!wpRampRaf) wp.playbackRate = WP_CRUISE_SPEED;
    if (wp.paused) wp.play?.().catch(() => {});
  }
  /* ---- Lightweight Coordinated Campus FX (Pre-baked Sprites · Zero GC Churn · Paused on Frosted Scroll for 120fps!) ---- */
  let wpFxStarted = false;
  function initWallpaperAtmosphereFX() {
    if (wpFxStarted) return;
    const cv = document.getElementById("wallpaper-fx-canvas");
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    wpFxStarted = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Pre-render feathered cloud sprites ONCE so draw() never allocates gradients per frame!
    const makeCloudSprite = rgb => {
      const oc = document.createElement("canvas");
      oc.width = 96; oc.height = 96;
      const octx = oc.getContext("2d");
      const g = octx.createRadialGradient(48, 48, 4, 48, 48, 48);
      g.addColorStop(0, `rgba(${rgb}, 1)`);
      g.addColorStop(0.55, `rgba(${rgb}, 0.42)`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      octx.fillStyle = g;
      octx.fillRect(0, 0, 96, 96);
      return oc;
    };
    const cloudWarm = makeCloudSprite("255, 232, 200");
    const cloudCool = makeCloudSprite("255, 248, 240");

    let W = 0, H = 0;
    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      // 1x pixel backing eliminates 2.25x GPU blur/upload cost while keeping particles silky
      cv.width = W;
      cv.height = H;
    };
    resize();
    window.addEventListener("resize", resize);

    let isScrolling = false, scrollTmr = 0;
    window.addEventListener("scroll", () => {
      isScrolling = true;
      document.body.classList.add("is-scrolling");
      clearTimeout(scrollTmr);
      scrollTmr = setTimeout(() => { isScrolling = false; document.body.classList.remove("is-scrolling"); }, 180);
    }, { passive: true });

    const clouds = Array.from({ length: 6 }, (_, i) => ({
      x: (i / 6) * 1.35 - 0.18, y: 0.04 + Math.random() * 0.18,
      w: 0.22 + Math.random() * 0.22, h: 0.055 + Math.random() * 0.05,
      sp: 0.008 + Math.random() * 0.009, a: 0.12 + Math.random() * 0.10,
      ph: Math.random() * Math.PI * 2, warm: Math.random() > 0.4
    }));
    const gusts = Array.from({ length: 7 }, () => ({
      x: Math.random() * 1.3 - 0.15, y: 0.18 + Math.random() * 0.62,
      len: 0.15 + Math.random() * 0.20, sp: 0.055 + Math.random() * 0.075,
      amp: 8 + Math.random() * 14, ph: Math.random() * Math.PI * 2,
      a: 0.09 + Math.random() * 0.10, lw: 1.2 + Math.random()
    }));
    const petalCols = ["#fb7185", "#fbbf24", "#f472b6", "#fb923c", "#fde68a", "#fff7ed", "#fda4af"];
    const petals = Array.from({ length: 28 }, () => {
      const depth = 0.5 + Math.random() * 0.75;
      return {
        x: Math.random(), y: 0.12 + Math.random() * 0.88,
        sz: (3.2 + Math.random() * 4.0) * depth,
        vx: (0.018 + Math.random() * 0.028) * depth, vy: (-0.006 + Math.random() * 0.016) * depth,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 2.5,
        swayPh: Math.random() * Math.PI * 2, swayFrq: 1.2 + Math.random() * 1.8,
        tiltPh: Math.random() * Math.PI * 2, a: 0.48 + Math.random() * 0.40,
        c: petalCols[Math.floor(Math.random() * petalCols.length)]
      };
    });
    const motes = Array.from({ length: 22 }, () => ({
      x: Math.random(), y: 0.44 + Math.random() * 0.52,
      r: 1.0 + Math.random() * 1.9, vx: 0.009 + Math.random() * 0.015,
      vy: -0.004 - Math.random() * 0.009, ph: Math.random() * Math.PI * 2, sp: 1.1 + Math.random() * 1.6
    }));

    let last = performance.now();
    let tGlobal = 0;
    const draw = now => {
      requestAnimationFrame(draw);
      const isWhy = document.body.classList.contains("why-active");
      const isRaw = document.body.dataset.glass === "raw";
      // Pause canvas fills while hidden, modal open, actively scrolling, OR on Frosted/Glass UI tabs (eliminates 120fps DWM re-blur lag!)
      if (document.hidden || document.body.classList.contains("why-spotlight-open") || isScrolling || (!isWhy && !isRaw)) {
        last = now; return;
      }
      // Clean ~30fps canvas cap keeps petals velvety without choking browser compositor
      const rawDtMs = now - last;
      if (rawDtMs < 31) return;
      const dt = Math.min(0.06, rawDtMs / 1000);
      last = now;

      const wp = document.getElementById("live-wallpaper-video");
      const speedMul = Math.max(0.55, Math.min(5.6, (wp && wp.playbackRate) ? wp.playbackRate : 1.5)) / 1.5;
      tGlobal += dt * speedMul;
      const gustWave = 0.72 + 0.55 * (0.5 + 0.5 * Math.sin(tGlobal * 0.65));
      const effDt = dt * speedMul * gustWave;

      ctx.clearRect(0, 0, W, H);

      for (const cl of clouds) {
        cl.x += cl.sp * effDt;
        if (cl.x - cl.w > 1.15) cl.x = -cl.w - 0.08;
        const cx = cl.x * W;
        const cy = (cl.y + Math.sin(tGlobal * 0.35 + cl.ph) * 0.008) * H;
        const rx = cl.w * W, ry = cl.h * H;
        ctx.globalAlpha = cl.a;
        ctx.drawImage(cl.warm ? cloudWarm : cloudCool, cx - rx, cy - ry, rx * 2, ry * 2);
      }

      ctx.lineCap = "round";
      for (const gs of gusts) {
        gs.x += gs.sp * effDt;
        if (gs.x - gs.len > 1.2) { gs.x = -gs.len - 0.1; gs.y = 0.18 + Math.random() * 0.62; }
        const x0 = gs.x * W, x1 = (gs.x + gs.len) * W, yBase = gs.y * H;
        const wave = Math.sin(tGlobal * 1.4 + gs.ph) * gs.amp;
        ctx.globalAlpha = gs.a * Math.min(1.3, gustWave);
        ctx.strokeStyle = "#fff5e6";
        ctx.lineWidth = gs.lw;
        ctx.beginPath();
        ctx.moveTo(x0, yBase);
        ctx.bezierCurveTo(x0 + (x1 - x0) * 0.35, yBase - wave, x0 + (x1 - x0) * 0.68, yBase + wave * 0.9, x1, yBase - wave * 0.25);
        ctx.stroke();
      }

      for (const p of petals) {
        p.x += (p.vx + Math.sin(tGlobal * p.swayFrq + p.swayPh) * 0.011) * effDt;
        p.y += (p.vy + Math.cos(tGlobal * (p.swayFrq * 0.85) + p.swayPh) * 0.012) * effDt;
        p.rot += p.vr * effDt;
        if (p.x > 1.08) { p.x = -0.05; p.y = 0.18 + Math.random() * 0.80; }
        if (p.y > 1.06) p.y = 0.15;
        if (p.y < -0.05) p.y = 0.95;
        const squash = 0.38 + 0.62 * Math.abs(Math.sin(tGlobal * 2.1 + p.tiltPh));
        ctx.save();
        ctx.translate(p.x * W, p.y * H);
        ctx.rotate(p.rot);
        ctx.scale(1, squash);
        ctx.globalAlpha = p.a;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.sz, p.sz * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = "#fde68a";
      for (const m of motes) {
        m.x += m.vx * effDt;
        m.y += (m.vy + Math.sin(tGlobal * m.sp + m.ph) * 0.008) * effDt;
        if (m.x > 1.04) m.x = -0.03;
        if (m.y < 0.36) { m.y = 0.98; m.x = Math.random(); }
        ctx.globalAlpha = 0.30 + 0.62 * (0.5 + 0.5 * Math.sin(tGlobal * m.sp * 1.3 + m.ph));
        ctx.beginPath();
        ctx.arc(m.x * W, m.y * H, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    requestAnimationFrame(draw);
  }
  function initLiveWallpaper() {
    initWallpaperAtmosphereFX();
    const wp = document.getElementById("live-wallpaper-video");
    if (!wp) return;
    // Steady 1.5x outside Why — strictly reserve the fast->slow ramp for Why entry synced with No Cap!
    ensureLiveWallpaperPlaying({ ramp: false });
    wp.addEventListener("loadeddata", () => ensureLiveWallpaperPlaying({ ramp: false }));
    wp.addEventListener("canplay", () => ensureLiveWallpaperPlaying({ ramp: false }));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) ensureLiveWallpaperPlaying({ ramp: false }); });
    window.addEventListener("pageshow", () => ensureLiveWallpaperPlaying({ ramp: false }));
    const wakeWp = () => {
      ensureLiveWallpaperPlaying({ ramp: false });
      if (!wp.paused) {
        document.removeEventListener("pointerdown", wakeWp, true);
        document.removeEventListener("touchstart", wakeWp, true);
      }
    };
    document.addEventListener("pointerdown", wakeWp, { capture: true, passive: true });
    document.addEventListener("touchstart", wakeWp, { capture: true, passive: true });
  }
  function preloadWhyMusic(onNoCapReady) {
    bindWhyAudioElements();
    if (document.documentElement.classList.contains("needs-cinema-load")) {
      if (typeof onNoCapReady === "function") onNoCapReady();
      return Promise.resolve(null);
    }
    if (!whyMusicPreloadPromise) {
      whyMusicPreloadPromise = new Promise(resolve => {
        prewarmWhyMedia("assets/why/no-cap.mp3", url => {
          bindWhyAudioElements();
          if (whyNoCap && url && whyNoCap.paused && !whyNoCap.src.startsWith("blob:")) {
            whyNoCap.src = url;
            whyNoCap.load();
          } else if (whyNoCap && !whyNoCap.getAttribute("src")) {
            whyNoCap.src = "assets/why/no-cap.mp3";
          }
          resolve(url);
          // Immediately assign direct path so Wavy streams in ms even before its full blob completes!
          if (whyWavy && !whyWavy.getAttribute("src")) {
            whyWavy.src = "assets/why/wavy.mp3";
            whyWavy.load();
          }
          prewarmWhyMedia("assets/why/wavy.mp3", wUrl => {
            bindWhyAudioElements();
            if (whyWavy && wUrl && whyWavy.paused && !whyWavy.src.startsWith("blob:")) {
              whyWavy.src = wUrl;
              whyWavy.load();
            }
          });
        }, true);
      });
    }
    if (typeof onNoCapReady === "function") whyMusicPreloadPromise.then(() => onNoCapReady());
    return whyMusicPreloadPromise;
  }
  /* -------------------- HLS fMP4 STREAMING ENGINE (Instagram Reels / YT Shorts Architecture) -------------------- */
  const hlsInstances = new WeakMap();
  const activeTileHlsQueue = [];
  let hlsLibPromise = null;

  function ensureHlsLib() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (hlsLibPromise) return hlsLibPromise;
    hlsLibPromise = new Promise(resolve => {
      const s = document.createElement("script");
      s.src = "assets/hls.min.js?v=why26";
      s.async = true;
      s.onload = () => resolve(window.Hls || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return hlsLibPromise;
  }
  function destroyVideoHls(vid, clearSrc = false) {
    if (!vid) return;
    const h = hlsInstances.get(vid);
    if (h) {
      try { h.destroy(); } catch {}
      hlsInstances.delete(vid);
    }
    const idx = activeTileHlsQueue.indexOf(vid);
    if (idx >= 0) activeTileHlsQueue.splice(idx, 1);
    // CRITICAL: Never leave poster hidden after HLS teardown -> eliminates black tile error forever!
    vid.closest(".why-vid-tile")?.classList.remove("is-frame-ready", "is-hover-playing");
    if (clearSrc) {
      try { vid.removeAttribute("src"); vid.load(); } catch {}
    }
  }
  function attachHlsStream(vid, hlsUrl, { startPosition = 0, forSpotlight = false, autoStart = true, prewarm = false } = {}) {
    if (!vid || !hlsUrl) return null;
    if (!forSpotlight && hlsInstances.has(vid)) {
      const ex = hlsInstances.get(vid);
      if (autoStart) ex.startLoad(startPosition);
      return ex;
    }
    if (!window.Hls) {
      if (vid.canPlayType("application/vnd.apple.mpegurl")) {
        if (vid.src !== hlsUrl && !vid.src.endsWith(hlsUrl)) vid.src = hlsUrl;
        return null;
      }
      vid.dataset.pendingHls = hlsUrl;
      ensureHlsLib().then(H => {
        if (!H || vid.dataset.pendingHls !== hlsUrl) return;
        delete vid.dataset.pendingHls;
        if (forSpotlight && !prewarm && !document.getElementById("why-spotlight")?.classList.contains("open")) return;
        attachHlsStream(vid, hlsUrl, { startPosition, forSpotlight, autoStart, prewarm });
      });
      return null;
    }
    delete vid.dataset.pendingHls;
    destroyVideoHls(vid);
    const maxTileDecoders = window.matchMedia("(hover: hover) and (pointer: fine)").matches ? 7 : 4;
    if (!forSpotlight) {
      while (activeTileHlsQueue.length >= maxTileDecoders) {
        const oldest = activeTileHlsQueue.find(ov => ov !== vid && ov.paused);
        if (!oldest) break;
        destroyVideoHls(oldest);
      }
      activeTileHlsQueue.push(vid);
    }
    if (window.Hls.isSupported()) {
      const hls = new window.Hls({
        autoStartLoad: autoStart,
        startPosition,
        startLevel: -1,
        abrEwmaDefaultEstimate: 50000000, // 50 Mbps -> ALWAYS lock maximum native quality immediately!
        capLevelToPlayerSize: false,      // Never downscale 2K / 1080p / 60fps inside preview or spotlight!
        preferManagedMediaSource: true,   // Modern iOS 17.1+ / 18 Safari hardware pipeline
        maxBufferLength: forSpotlight ? 30 : 6,
        maxMaxBufferLength: forSpotlight ? 60 : 12,
        backBufferLength: 30,
        lowLatencyMode: false,
        enableWorker: true
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (hls.levels && hls.levels.length > 0) hls.currentLevel = hls.levels.length - 1;
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (!data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
      });
      hlsInstances.set(vid, hls);
      hls.loadSource(hlsUrl);
      hls.attachMedia(vid);
      return hls;
    }
    if (vid.canPlayType("application/vnd.apple.mpegurl")) {
      if (vid.src !== hlsUrl && !vid.src.endsWith(hlsUrl)) vid.src = hlsUrl;
    }
    return null;
  }

  const whyWarmedUrls = new Set();
  const whyPlaylistSegs = new Map();
  let whyIntroStageDone = false;
  let whyFullDownloadRunning = false;

  function warmUrlToHttpCache(url, highPriority = false, parsePlaylistKey = null) {
    if (!url || !location.protocol.startsWith("http") || navigator.connection?.saveData) return Promise.resolve();
    if (whyWarmedUrls.has(url) && (!parsePlaylistKey || whyPlaylistSegs.has(parsePlaylistKey))) return Promise.resolve();
    const opts = highPriority ? { priority: "high" } : undefined;
    return fetch(url, opts)
      .then(r => {
        if (!r.ok) return null;
        whyWarmedUrls.add(url);
        if (parsePlaylistKey) {
          return r.text().then(txt => {
            const segs = txt.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#") && l.endsWith(".m4s"));
            whyPlaylistSegs.set(parsePlaylistKey, segs);
            return segs;
          });
        }
        return r.arrayBuffer();
      })
      .catch(() => null);
  }
  function attachCachedWhyAssets() {
    // Upgrade inline images, crisp WebP video posters & Wavy audio to instant in-RAM blobs!
    document.querySelectorAll("#view-why img").forEach(img => {
      const raw = img.getAttribute("src");
      const blob = raw && whyBlobCache.get(raw);
      if (img.loading === "lazy") img.loading = "eager";
      if (blob && img.src !== blob) { img.src = blob; img.decode?.().catch(() => {}); }
    });
    document.querySelectorAll("#view-why .why-vid-tile").forEach(tile => {
      const vid = tile.querySelector("video");
      if (!vid) return;
      const rawPoster = vid.getAttribute("poster");
      const posterBlob = rawPoster && whyBlobCache.get(rawPoster);
      if (posterBlob && vid.poster !== posterBlob) vid.poster = posterBlob;
    });
    if (whyWavy && whyWavy.paused && whyBlobCache.get("assets/why/wavy.mp3") && !whyWavy.src.startsWith("blob:")) {
      whyWavy.src = whyBlobCache.get("assets/why/wavy.mp3");
    }
  }
  function startFullWhyVideoDownload() {
    if (whyFullDownloadRunning || !whyUnlocked || !location.protocol.startsWith("http") || navigator.connection?.saveData) return;
    if (cinemaCacheState.status === "ready" || cinemaBgRunning) return; // Never duplicate work with SW cache filler!
    if (!whyIntroStageDone) return;
    whyFullDownloadRunning = true;
    const gen = whyPrefetchGen;
    const orderedVids = [WHY_REFLECTION_VIDEO, ...WHY_MOTIV_VIDEOS, ...WHY_SELF_PORTRAIT_VIDEOS];
    const jobs = [];
    for (const v of orderedVids) {
      const baseDir = v.hls.replace(/\/master\.m3u8$/, "");
      const key = `${v.id}:hq`;
      const segs = whyPlaylistSegs.get(key) || [];
      for (const seg of segs) {
        const url = `${baseDir}/hq/${seg}`;
        if (!whyWarmedUrls.has(url)) jobs.push({ src: url, key: null });
      }
      if (!segs.length) jobs.push({ src: `${baseDir}/hq/prog.m3u8`, key, baseDir, tier: "hq" });
    }
    let qi = 0;
    const next = () => {
      if (gen !== whyPrefetchGen || !document.body.classList.contains("why-active") || qi >= jobs.length) {
        if (gen === whyPrefetchGen) whyFullDownloadRunning = false;
        return;
      }
      if (document.body.classList.contains("why-spotlight-open")) {
        setTimeout(next, 400);
        return;
      }
      const job = jobs[qi++];
      warmUrlToHttpCache(job.src, false, job.key).then(parsed => {
        if (gen !== whyPrefetchGen) return;
        if (job.key && Array.isArray(parsed)) {
          for (const seg of parsed) {
            const url = `${job.baseDir}/${job.tier}/${seg}`;
            if (!whyWarmedUrls.has(url)) jobs.push({ src: url, key: null });
          }
        }
      }).finally(next);
    };
    for (let w = 0; w < 6; w++) next();
  }
  function prefetchAllWhyDuringIntro() {
    if (whyIntroPrefetchRunning || !location.protocol.startsWith("http") || navigator.connection?.saveData) return;
    if (cinemaCacheState.status === "ready" || cinemaBgRunning) {
      whyIntroStageDone = true;
      return; // Avoid double-fetching alongside the SW Cinema cache filler!
    }
    whyIntroPrefetchRunning = true;
    const gen = whyPrefetchGen;
    ensureHlsLib();
    const thumbUrls = WHY_ALL_VIDEOS.map(v => v.thumb).filter(Boolean);
    const orderedVids = [WHY_REFLECTION_VIDEO, ...WHY_MOTIV_VIDEOS, ...WHY_SELF_PORTRAIT_VIDEOS];
    const openSegs = ["seg000.m4s", "seg001.m4s", "seg002.m4s", "seg003.m4s"];
    const hlsJobs = [];
    for (const v of orderedVids) {
      const baseDir = v.hls.replace(/\/master\.m3u8$/, "");
      hlsJobs.push(
        { kind: "cache", src: `${baseDir}/master.m3u8`, hi: true },
        { kind: "cache", src: `${baseDir}/hq/prog.m3u8`, hi: true, key: `${v.id}:hq` },
        { kind: "cache", src: `${baseDir}/hq/init.mp4`, hi: true }
      );
      for (const seg of openSegs) hlsJobs.push({ kind: "cache", src: `${baseDir}/hq/${seg}`, hi: true });
    }
    const jobs = [
      { kind: "blob", src: "assets/why/wavy.mp3", hi: true },
      ...WHY_ALL_PHOTOS.map(p => ({ kind: "blob", src: p.src, hi: true })),
      ...thumbUrls.map(src => ({ kind: "blob", src, hi: true })),
      ...hlsJobs
    ];
    let qi = 0;
    let activeWorkers = 0;
    const workerCount = 6;
    const finishOne = () => {
      activeWorkers--;
      if (gen !== whyPrefetchGen) return;
      if (qi >= jobs.length) {
        if (activeWorkers === 0) {
          whyIntroStageDone = true;
          if (whyUnlocked) startFullWhyVideoDownload();
        }
        return;
      }
      next();
    };
    const next = () => {
      if (gen !== whyPrefetchGen || qi >= jobs.length) return;
      if (document.body.classList.contains("why-spotlight-open")) {
        setTimeout(next, 400);
        return;
      }
      activeWorkers++;
      const job = jobs[qi++];
      if (job.kind === "blob") {
        prewarmWhyMedia(job.src, url => {
          if (url && /\.(webp|jpe?g|png)$/i.test(job.src)) {
            const im = new Image(); im.src = url; im.decode?.().catch(() => {});
          }
          if (whyUnlocked) attachCachedWhyAssets();
          finishOne();
        }, job.hi);
      } else {
        warmUrlToHttpCache(job.src, job.hi, job.key || null).finally(finishOne);
      }
    };
    for (let w = 0; w < workerCount; w++) next();
  }
  function initWhyVideoPreloadObserver() {
    whyPreloadObs?.disconnect();
    attachCachedWhyAssets();
    // When full offline cache is ready on desktop, silently pre-decode frame 0 as tiles approach viewport -> ZERO thumbnail gap on hover/click!
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!canHover || cinemaCacheState.status !== "ready" || typeof IntersectionObserver === "undefined") return;
    whyPreloadObs = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const tile = e.target;
        if (tile.classList.contains("is-spoiler-locked")) continue;
        const vid = tile.querySelector("video");
        if (vid && tile.dataset.hls && !hlsInstances.has(vid)) {
          attachHlsStream(vid, tile.dataset.hls, { startPosition: 0, autoStart: true });
        }
        whyPreloadObs?.unobserve(tile);
      }
    }, { rootMargin: "360px 0px" });
    document.querySelectorAll("#view-why .why-vid-tile").forEach(t => whyPreloadObs.observe(t));
  }

  const WHY_WAVY_VOL = 0.55;      // Calm background music volume
  const WHY_BUFFER_MS = 1800;     // Crisp 1.8s buffer between videos (no 6s dead silence!)

  // Exact gallery order matching the board (all upgraded to max-res WebP, important images placed RIGHT!)
  const WHY_ALL_PHOTOS = [
    { src: "assets/why/villa.webp", alt: "Villa" },
    { src: "assets/why/mountain.webp", alt: "Mountain View" },
    { src: "assets/why/trophy.webp", alt: "Trophies" },
    { src: "assets/why/foundation-day.webp", alt: "Foundation Day" },
    { src: "assets/iim-indore-portrait.webp", alt: "IIM Indore Quote Wallpaper" },
    { src: "assets/why/podium.webp", alt: "Podium" },
    { src: "assets/why/butterfly-effect.webp", alt: "The Butterfly Effect" },
    { src: "assets/why/flower-bicycle.webp", alt: "Flower Bicycle" },
    { src: "assets/why/iim-badminton-2.webp", alt: "Inside Badminton Court" },
    { src: "assets/why/iim-badminton-1.webp", alt: "IIM Indore Badminton Court" }
  ];

  const WHY_MOTIV_VIDEOS = [
    { id: "1vs1", hls: "assets/why/hls/1vs1/master.m3u8", thumb: "assets/why/thumbs/1-vs-1lac.webp", ratio: "portrait" },
    { id: "real", hls: "assets/why/hls/real/master.m3u8", thumb: "assets/why/thumbs/real-strength.webp", ratio: "portrait" },
    { id: "win",  hls: "assets/why/hls/win/master.m3u8",  thumb: "assets/why/thumbs/win.webp", ratio: "portrait" }
  ];
  // Reflection: exact 0:10 -> 1:10 (60s) trimmed cleanly into 2-tier 1080p/720p fMP4 HLS starting at 0:00!
  const WHY_REFLECTION_VIDEO = {
    id: "reflection", hls: "assets/why/hls/reflection/master.m3u8", thumb: "assets/why/thumbs/reflection.webp",
    ratio: "landscape", fullMorph: true
  };
  // Clean balanced 3-reel arc below Reflection: Swapna -> AP 50 Million -> Dance (DON'T CLICK 2x full-morph spoiler!)
  const WHY_SELF_PORTRAIT_VIDEOS = [
    { id: "swapna", hls: "assets/why/hls/swapna/master.m3u8", thumb: "assets/why/thumbs/swapna.webp", ratio: "portrait" },
    { id: "ap50m",  hls: "assets/why/hls/ap50m/master.m3u8",  thumb: "assets/why/thumbs/ap-50million.webp", ratio: "portrait" },
    { id: "dance",  hls: "assets/why/hls/dance/master.m3u8",  ratio: "portrait", spoiler: true, fullMorph: true, noGhost: true, caption: 'My certificate of being a so-called "nationalist" as per Govt. of India /s' }
  ];
  const WHY_ALL_VIDEOS = [...WHY_MOTIV_VIDEOS, WHY_REFLECTION_VIDEO, ...WHY_SELF_PORTRAIT_VIDEOS];
  const WHY_SPOTLIGHT_VIDEOS = WHY_ALL_VIDEOS;

  function isUserInVideoZone() {
    const topSec = document.getElementById("why-motiv-section");
    if (!topSec) return false;
    return topSec.getBoundingClientRect().top <= window.innerHeight * 0.78;
  }
  function whyAnyVideoPlaying() {
    const spotPlay = Boolean(whySpotVid && !whySpotVid.paused && !whySpotVid.ended);
    return Boolean(whyHoverPreviewActive || spotPlay);
  }
  function cancelWhyWavyTimers() {
    clearTimeout(whyWavyBufferTimer);
    clearInterval(whyWavyFadeTimer);
  }
  function pauseWhyWavyNow() {
    cancelWhyWavyTimers();
    if (whyWavy && !whyWavy.paused) whyWavy.pause();
  }
  function fadeInWhyWavy() {
    bindWhyAudioElements();
    if (!whyWavy || !whyUnlocked || whyMuted || !document.body.classList.contains("why-active") || whyAnyVideoPlaying()) return;
    if (document.getElementById("why-spotlight")?.classList.contains("open")) return;
    if (!whyWavy.getAttribute("src")) {
      whyWavy.src = whyBlobCache.get("assets/why/wavy.mp3") || "assets/why/wavy.mp3";
    }
    clearInterval(whyWavyFadeTimer);
    whyWavy.loop = true;
    whyWavy.volume = 0.26;
    whyWavy.play().then(() => {
      whyWavyFadeTimer = setInterval(() => {
        if (!whyWavy || whyWavy.paused || whyMuted || whyAnyVideoPlaying()) { clearInterval(whyWavyFadeTimer); return; }
        whyWavy.volume = Math.min(WHY_WAVY_VOL, whyWavy.volume + 0.06);
        if (whyWavy.volume >= WHY_WAVY_VOL - 0.005) { whyWavy.volume = WHY_WAVY_VOL; clearInterval(whyWavyFadeTimer); }
      }, 40);
    }).catch(() => {});
  }
  function scheduleWhyWavyAfterBuffer(immediate = false) {
    cancelWhyWavyTimers();
    if (!whyUnlocked || whyMuted || !document.body.classList.contains("why-active")) return;
    if (immediate) { fadeInWhyWavy(); return; }
    // Wait 1.8s buffer zone so quick switches between videos stay cleanly silent!
    whyWavyBufferTimer = setTimeout(() => {
      if (!whyAnyVideoPlaying() && !document.getElementById("why-spotlight")?.classList.contains("open")) {
        fadeInWhyWavy();
      }
    }, WHY_BUFFER_MS);
  }
  function disarmWhyWakeAudio() {
    if (!whyWakeAudioFn) return;
    document.removeEventListener("pointerdown", whyWakeAudioFn, true);
    document.removeEventListener("keydown", whyWakeAudioFn, true);
    whyWakeAudioFn = null;
  }
  function armWhyWakeAudio() {
    disarmWhyWakeAudio();
    whyWakeAudioFn = () => {
      disarmWhyWakeAudio();
      if (document.body.classList.contains("why-active") && whyUnlocked && !whyMuted && !whyAnyVideoPlaying() && whyWavy?.paused) {
        fadeInWhyWavy();
      }
    };
    document.addEventListener("pointerdown", whyWakeAudioFn, { capture: true, passive: true });
    document.addEventListener("keydown", whyWakeAudioFn, { capture: true, passive: true });
  }
  function unlockWhyMain(autoScroll = true, deferAudioIfBlocked = false) {
    if (!document.body.classList.contains("why-active")) return;
    clearTimeout(whyDelayTimer); clearTimeout(whyFallbackTimer); clearTimeout(whyFlagTimer);
    whyFlagClicks = 0;
    if (whyNoCap && !whyNoCap.paused) { whyNoCap.pause(); whyNoCap.currentTime = 0; }
    whyIntroLocked = false;
    whyUnlocked = true;
    document.getElementById("why-tap-gate")?.classList.remove("show");
    document.body.classList.remove("why-intro-locked");
    document.body.classList.add("why-unlocked");
    // Attach everything already cached during the 16s No Cap song + kick off full download of ALL videos!
    prefetchAllWhyDuringIntro();
    startFullWhyVideoDownload();
    initWhyVideoPreloadObserver();
    startSpoilerParticles();
    if (deferAudioIfBlocked) {
      armWhyWakeAudio();
      scheduleWhyWavyAfterBuffer(true);
    } else {
      scheduleWhyWavyAfterBuffer(true);
    }
    if (autoScroll) {
      setTimeout(() => {
        document.getElementById("why-main")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }
  function beginNoCapSequence(fromRefresh = false) {
    const gate = document.getElementById("why-tap-gate");
    gate?.classList.remove("show");
    clearTimeout(whyDelayTimer); clearTimeout(whyFallbackTimer);
    whyDelayTimer = 0;
    bindWhyAudioElements();
    if (!whyNoCap) return;
    const cachedNoCap = whyBlobCache.get("assets/why/no-cap.mp3");
    if (cachedNoCap && whyNoCap.src !== cachedNoCap) {
      whyNoCap.src = cachedNoCap;
      whyNoCap.load();
    } else if (!whyNoCap.getAttribute("src")) {
      whyNoCap.src = "assets/why/no-cap.mp3";
    }
    whyNoCap.currentTime = 0;
    whyNoCap.loop = false;
    const runPlay = () => {
      whyDelayTimer = 0;
      if (!document.body.classList.contains("why-active")) return;
      whyNoCap.currentTime = 0;
      whyNoCap.volume = 0.90;
      const p = whyNoCap.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          runWallpaperCinemaRamp({ syncAudio: true, audioEl: whyNoCap });
          if (whyBlobCache.has("assets/why/no-cap.mp3") || cinemaCacheState.status === "ready") prefetchAllWhyDuringIntro();
          clearTimeout(whyFallbackTimer);
          whyFallbackTimer = setTimeout(() => {
            if (whyIntroLocked) unlockWhyMain(true);
          }, 19500);
        }).catch(() => {
          // On F5 reload, Chromium blocks unmuted audio — NEVER strand user on blank wallpaper! Show vision board right away.
          if (fromRefresh) unlockWhyMain(false, true);
          else gate?.classList.add("show");
        });
      }
    };
    if (fromRefresh) {
      runPlay();
    } else {
      // Bless <audio> synchronously inside user gesture so the 320ms settle works on mobile/Safari too!
      whyNoCap.volume = 0;
      runWallpaperCinemaRamp({ syncAudio: true, audioEl: whyNoCap });
      whyDelayTimer = setTimeout(runPlay, 320);
      const bless = whyNoCap.play();
      if (bless && typeof bless.then === "function") {
        bless.then(() => {
          if (whyDelayTimer && whyIntroLocked && document.body.classList.contains("why-active")) {
            whyNoCap.pause();
            whyNoCap.currentTime = 0;
          }
        }).catch(() => {});
      }
    }
  }
  function stopSpoilerParticles() {
    cancelAnimationFrame(whySpoilerRaf);
    whySpoilerRaf = 0;
  }
  function startSpoilerParticles() {
    stopSpoilerParticles();
    const covers = Array.from(document.querySelectorAll("#view-why .why-vid-tile.is-spoiler-locked .why-spoiler-canvas"));
    if (!covers.length) return;
    const states = covers.map(cv => {
      const ctx = cv.getContext("2d");
      const dots = Array.from({ length: 170 }, () => ({
        x: Math.random(), y: Math.random(),
        vx: (Math.random() - 0.5) * 0.0014, vy: (Math.random() - 0.5) * 0.0018,
        r: 0.75 + Math.random() * 1.45, ph: Math.random() * Math.PI * 2,
        sp: 0.05 + Math.random() * 0.08,
        c: ["#ffffff", "#fed7aa", "#fb923c", "#f9a8d4", "#fde68a"][Math.floor(Math.random() * 5)]
      }));
      return { cv, ctx, dots, cw: 0, ch: 0, dpr: 1 };
    });
    const tick = () => {
      let alive = false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const s of states) {
        const tile = s.cv.closest(".why-vid-tile");
        if (!tile || !tile.classList.contains("is-spoiler-locked")) continue;
        alive = true;
        const dw = s.cv.clientWidth || 280;
        const dh = s.cv.clientHeight || 480;
        if (s.cw !== dw || s.ch !== dh || s.dpr !== dpr) {
          s.cw = dw; s.ch = dh; s.dpr = dpr;
          s.cv.width = Math.round(dw * dpr);
          s.cv.height = Math.round(dh * dpr);
          s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        s.ctx.clearRect(0, 0, s.cw, s.ch);
        for (const d of s.dots) {
          d.x = (d.x + d.vx + 1) % 1;
          d.y = (d.y + d.vy + 1) % 1;
          d.ph += d.sp;
          const a = 0.22 + 0.76 * (0.5 + 0.5 * Math.sin(d.ph));
          s.ctx.globalAlpha = a;
          s.ctx.fillStyle = d.c;
          s.ctx.beginPath();
          s.ctx.arc(d.x * s.cw, d.y * s.ch, d.r, 0, Math.PI * 2);
          s.ctx.fill();
        }
      }
      if (alive && document.body.classList.contains("why-active")) whySpoilerRaf = requestAnimationFrame(tick);
      else stopSpoilerParticles();
    };
    whySpoilerRaf = requestAnimationFrame(tick);
  }
  function paintGhostCanvas(vid, canvas, posterSrc = null, posterImgEl = null) {
    try {
      if (!canvas) return false;
      if (vid && vid.videoWidth && vid.videoHeight && vid.readyState >= 2) {
        canvas.width = vid.videoWidth;
        canvas.height = vid.videoHeight;
        canvas.getContext("2d").drawImage(vid, 0, 0, canvas.width, canvas.height);
        return true;
      }
      if (posterImgEl && posterImgEl.complete && posterImgEl.naturalWidth > 0) {
        canvas.width = posterImgEl.naturalWidth;
        canvas.height = posterImgEl.naturalHeight;
        canvas.getContext("2d").drawImage(posterImgEl, 0, 0, canvas.width, canvas.height);
        return true;
      }
      if (posterSrc) {
        const pImg = new Image();
        pImg.onload = () => {
          try {
            if (!canvas.classList.contains("show")) return;
            canvas.width = pImg.naturalWidth || 720;
            canvas.height = pImg.naturalHeight || 1280;
            canvas.getContext("2d").drawImage(pImg, 0, 0, canvas.width, canvas.height);
          } catch {}
        };
        pImg.src = whyBlobCache.get(posterSrc) || posterSrc;
        return true;
      }
      return false;
    } catch { return false; }
  }
  function renderWhyLightbox(idx) {
    whyCurPhotoIdx = (idx + WHY_ALL_PHOTOS.length) % WHY_ALL_PHOTOS.length;
    const p = WHY_ALL_PHOTOS[whyCurPhotoIdx];
    const m = document.getElementById("why-img-modal");
    if (!m) return;
    const img = m.querySelector("img");
    img.src = whyBlobCache.get(p.src) || p.src; img.alt = p.alt;
    img.decode?.().catch(() => {});
    m.classList.add("open");
  }
  function closeWhyLightbox() {
    document.getElementById("why-img-modal")?.classList.remove("open");
  }
  const fmtMMSS = sec => {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  function stopWhyInlineHover() {
    whyHoverPreviewActive = false;
    document.querySelectorAll("#view-why .why-vid-tile video").forEach(v => {
      v.pause(); v.muted = true;
      hlsInstances.get(v)?.stopLoad?.();
      v.closest(".why-vid-tile")?.classList.remove("is-hover-playing");
    });
  }
  function clearSpotOriginClasses() {
    document.querySelectorAll("#view-why .has-spot-active").forEach(x => x.classList.remove("has-spot-active"));
    document.querySelectorAll("#view-why .has-spot-row").forEach(x => x.classList.remove("has-spot-row"));
    document.querySelectorAll("#view-why .is-spot-origin").forEach(x => x.classList.remove("is-spot-origin"));
  }
  function fitWhySpotlightStage(v, aspect) {
    const sp = document.getElementById("why-spotlight");
    const stage = sp?.querySelector(".why-spotlight-stage");
    if (!sp || !stage || !v) return { dstW: 0, dstH: 0 };
    const isFull = Boolean(v.fullMorph);
    const maxW = isFull ? (window.innerWidth * 0.94) : Math.min(window.innerWidth * 0.88, 980);
    const maxH = window.innerHeight * (isFull ? 0.91 : 0.85);
    let dstW = maxH * aspect, dstH = maxH;
    if (dstW > maxW) { dstW = maxW; dstH = maxW / aspect; }
    stage.style.width = `${Math.round(dstW)}px`;
    stage.style.height = `${Math.round(dstH)}px`;
    return { dstW, dstH };
  }
  function syncFullscreenScrollbarClass() {
    document.documentElement.classList.toggle("is-fullscreen", Boolean(document.fullscreenElement || document.webkitFullscreenElement));
  }
  function prewarmDanceSpotlight(v) {
    if (!whySpotVid || !v || !v.hls) return;
    if (document.getElementById("why-spotlight")?.classList.contains("open")) return;
    if (whySpotVid.dataset.prewarmedId === v.id && (hlsInstances.has(whySpotVid) || whySpotVid.dataset.pendingHls === v.hls)) return;
    ensureHlsLib();
    whySpotVid.muted = true;
    whySpotVid.dataset.prewarmedId = v.id;
    whySpotVid.onloadedmetadata = () => {
      try { whySpotVid.pause(); } catch {}
    };
    attachHlsStream(whySpotVid, v.hls, { startPosition: v.start ?? 0, forSpotlight: true, autoStart: true, prewarm: true });
  }
  function openWhySpotlight(spotIdx, resumeTime = null, sourceTile = null) {
    whyCurSpotIdx = (spotIdx + WHY_SPOTLIGHT_VIDEOS.length) % WHY_SPOTLIGHT_VIDEOS.length;
    const v = WHY_SPOTLIGHT_VIDEOS[whyCurSpotIdx];
    const originTile = sourceTile || document.querySelector(`#view-why .why-vid-tile[data-vid-id="${v.id}"]`);
    const originVid = originTile?.querySelector("video");
    const srcRect = originTile ? originTile.getBoundingClientRect() : null;
    const defaultAspect = v.ratio === "landscape" ? (16 / 9) : (9 / 16);
    const aspect = (originVid && originVid.videoWidth && originVid.videoHeight) ? (originVid.videoWidth / originVid.videoHeight) : defaultAspect;
    const isFull = Boolean(v.fullMorph);
    const enteringFs = Boolean(isFull && !document.fullscreenElement && !document.webkitFullscreenElement);

    // Pause background video decode + spoiler particles IMMEDIATELY so GPU focuses 100% on silky 60fps Spotlight!
    stopSpoilerParticles();
    const wp = document.getElementById("live-wallpaper-video");
    if (wp && !wp.paused) wp.pause();

    // Same fullscreen mechanism for Reflection AND Dance ("DON'T CLICK"): enter true fullscreen synchronously if not already in it!
    if (enteringFs) {
      document.documentElement.classList.add("is-fullscreen");
      const rf = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (rf) { try { Promise.resolve(rf.call(document.documentElement)).catch(() => syncFullscreenScrollbarClass()); } catch {} }
    }

    stopWhyInlineHover();
    clearSpotOriginClasses();
    if (originTile) {
      originTile.classList.add("is-spot-origin");
      originTile.closest(".why-vid-grid-3")?.classList.add("has-spot-row");
      originTile.closest(".why-vid-section")?.classList.add("has-spot-active");
    }
    const sp = document.getElementById("why-spotlight");
    const stage = sp?.querySelector(".why-spotlight-stage");
    const ghost = document.getElementById("why-spot-ghost");
    if (!sp || !stage || !whySpotVid) return;
    const alreadyOpen = sp.classList.contains("open");

    pauseWhyWavyNow();
    sp.classList.toggle("is-full-morph", isFull);
    sp.classList.toggle("is-cinema-dim", v.id === "dance" || Boolean(v.cinemaDim));

    // Paint live card frame (or synchronous loaded poster <img>!) onto canvas ON TOP (z-index 3) — ZERO black frame or async flash!
    let hasGhost = false;
    if (ghost) {
      const originPosterEl = originTile?.querySelector(".why-tile-poster");
      if (!v.noGhost && !alreadyOpen) hasGhost = paintGhostCanvas(originVid, ghost, v.thumb, originPosterEl);
      ghost.classList.toggle("show", hasGhost);
    }

    const minT = v.start ?? 0;
    const maxEnd = v.end ?? null;
    const clipDur = maxEnd != null ? (maxEnd - minT) : null;
    const startT = Math.max(minT, Number(resumeTime != null ? resumeTime : minT));
    const initRel = Math.max(0, startT - minT);

    // Compute exact destination stage dimensions BEFORE metadata loads so aspect ratio never snaps!
    const { dstW, dstH } = fitWhySpotlightStage(v, aspect);

    whySpotVid.dataset.clipStart = v.start != null ? String(v.start) : "";
    whySpotVid.dataset.clipEnd = v.end != null ? String(v.end) : "";
    whySpotVid.muted = false;
    whySpotVid.volume = 0.94;
    const pp = document.getElementById("why-spot-pp");
    const mt = document.getElementById("why-spot-mute");
    const sk = document.getElementById("why-spot-seek");
    const tm = document.getElementById("why-spot-time");
    if (pp) pp.textContent = "❚❚";
    if (mt) mt.textContent = "🔊";
    if (sk) { sk.max = String(clipDur ?? 100); sk.value = String(initRel); }
    if (tm) tm.textContent = `${fmtMMSS(initRel)} / ${clipDur != null ? fmtMMSS(clipDur) : "0:00"}`;

    const openedId = v.id;
    const hideGhostAfterPaintedFrame = () => {
      if (!ghost || !hasGhost) return;
      if (typeof whySpotVid.requestVideoFrameCallback === "function") {
        whySpotVid.requestVideoFrameCallback(() => ghost.classList.remove("show"));
      } else {
        setTimeout(() => ghost.classList.remove("show"), 50);
      }
    };
    const playSpotSafely = () => {
      if (!sp.classList.contains("open") || WHY_SPOTLIGHT_VIDEOS[whyCurSpotIdx]?.id !== openedId) return;
      whySpotVid.play().then(hideGhostAfterPaintedFrame).catch(() => {
        // Fallback if browser blocks unmuted async playback -> start muted rather than freezing on 0:00!
        if (!sp.classList.contains("open") || WHY_SPOTLIGHT_VIDEOS[whyCurSpotIdx]?.id !== openedId) return;
        whySpotVid.muted = true;
        if (mt) mt.textContent = "🔇";
        whySpotVid.play().then(hideGhostAfterPaintedFrame).catch(hideGhostAfterPaintedFrame);
      });
    };
    const startAfterSeek = () => {
      playSpotSafely();
    };
    const syncAndPlayLoaded = () => {
      if (WHY_SPOTLIGHT_VIDEOS[whyCurSpotIdx]?.id !== openedId) return;
      const fullDur = whySpotVid.duration || 0;
      const effDur = clipDur ?? fullDur;
      if (sk) sk.max = String(effDur || 100);
      const targetT = (startT > minT && (!maxEnd || startT < maxEnd)) ? startT : minT;
      if (tm) tm.textContent = `${fmtMMSS(targetT - minT)} / ${fmtMMSS(effDur)}`;
      if (Math.abs((whySpotVid.currentTime || 0) - targetT) > 0.35 && targetT > 0.08) {
        whySpotVid.onseeked = () => { whySpotVid.onseeked = null; startAfterSeek(); };
        whySpotVid.currentTime = targetT;
      } else {
        whySpotVid.onseeked = null;
        startAfterSeek();
      }
    };

    // Mark Spotlight open BEFORE playing pre-warmed video synchronously so playSpotSafely() fires at ms 0!
    document.body.classList.add("why-spotlight-open");
    stage.classList.remove("is-morphing");
    if (!alreadyOpen && !enteringFs && srcRect && srcRect.width > 20 && dstW > 20) {
      const dx = (srcRect.left + srcRect.width / 2) - (window.innerWidth / 2);
      const dy = (srcRect.top + srcRect.height / 2) - (window.innerHeight / 2);
      const sx = srcRect.width / dstW;
      const sy = srcRect.height / dstH;
      stage.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      stage.style.borderRadius = "24px";
    } else {
      stage.style.transform = alreadyOpen ? "scale(0.95)" : (enteringFs ? "scale(0.90)" : "scale(0.84)");
    }

    sp.classList.add("open", "is-shown");
    void stage.offsetWidth;
    stage.classList.add("is-morphing");
    requestAnimationFrame(() => {
      if (!sp.classList.contains("open")) return;
      stage.style.transform = "translate3d(0, 0, 0) scale(1)";
      stage.style.borderRadius = isFull ? "18px" : "22px";
    });

    const isPrewarmed = (whySpotVid.dataset.prewarmedId === v.id && (hlsInstances.has(whySpotVid) || whySpotVid.dataset.pendingHls === v.hls));
    whySpotVid.dataset.prewarmedId = "";
    if (isPrewarmed && whySpotVid.readyState >= 1) {
      // Pre-warmed from Click 1 of DON'T CLICK -> play at 0 ms with ZERO decoder cold-start!
      whySpotVid.onloadedmetadata = null;
      syncAndPlayLoaded();
    } else {
      whySpotVid.onloadedmetadata = syncAndPlayLoaded;
      if (!isPrewarmed) attachHlsStream(whySpotVid, v.hls, { startPosition: startT, forSpotlight: true, autoStart: true });
    }
  }
  function closeWhySpotlight() {
    const sp = document.getElementById("why-spotlight");
    const stage = sp?.querySelector(".why-spotlight-stage");
    const ghost = document.getElementById("why-spot-ghost");
    clearSpotOriginClasses();
    if (!sp || !sp.classList.contains("open")) return;
    sp.classList.remove("is-shown", "is-full-morph", "is-cinema-dim");
    stage?.classList.remove("is-morphing");
    if (stage) { stage.style.transform = ""; stage.style.width = ""; stage.style.height = ""; }
    if (ghost) ghost.classList.remove("show");
    document.body.classList.remove("why-spotlight-open");
    if (whySpotVid) {
      whySpotVid.onloadedmetadata = null;
      whySpotVid.onseeked = null;
      whySpotVid.dataset.prewarmedId = "";
      whySpotVid.pause();
      destroyVideoHls(whySpotVid, true);
      whySpotVid.dataset.clipStart = "";
      whySpotVid.dataset.clipEnd = "";
    }
    sp.classList.remove("open");
    // Resume live wallpaper + return Dance strictly to its DON'T CLICK spoiler state in the lower screen!
    if (document.body.classList.contains("why-active")) ensureLiveWallpaperPlaying({ ramp: false });
    resetWhySpoilers();
    startSpoilerParticles();
    scheduleWhyWavyAfterBuffer(!isUserInVideoZone());
  }
  function openWhyVideo(allIdx, tile = null) {
    const v = WHY_ALL_VIDEOS[allIdx];
    if (!v) return;
    const si = WHY_SPOTLIGHT_VIDEOS.findIndex(x => x.id === v.id);
    const minT = v.start ?? 0;
    const inlineVid = tile?.querySelector("video");
    const resumeT = (!v.noGhost && tile?.dataset.hasPlayed === "1" && inlineVid && !inlineVid.ended) ? inlineVid.currentTime : minT;
    if (si >= 0) openWhySpotlight(si, resumeT, tile);
  }
  function whyVidTileHTML(v) {
    const allIdx = WHY_ALL_VIDEOS.findIndex(x => x.id === v.id);
    const thumbSrc = v.thumb ? (whyBlobCache.get(v.thumb) || v.thumb) : "";
    const posterOverlay = thumbSrc ? `<img class="why-tile-poster" src="${thumbSrc}" data-raw-src="${v.thumb}" alt="" loading="eager" decoding="async" onerror="if(this.dataset.rawSrc && this.src!==this.dataset.rawSrc && !this.dataset.retried){this.dataset.retried='1';this.src=this.dataset.rawSrc;}" />` : "";
    const safeCap = v.caption ? v.caption.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;") : "";
    const capHtml = safeCap ? `<p class="why-spoiler-caption">${safeCap}</p>` : "";
    const spoilerHtml = v.spoiler ? `
      <div class="why-spoiler-cover">
        <canvas class="why-spoiler-canvas" aria-hidden="true"></canvas>
        <div class="why-spoiler-taunt"><span>DON'T</span><span>CLICK</span></div>
        ${capHtml}
      </div>` : "";
    return `<div class="why-vid-tile ${v.ratio === "landscape" ? "is-landscape" : "is-portrait"} ${v.spoiler ? "is-spoiler-locked" : ""}" data-vid-id="${v.id}" data-hls="${v.hls}" data-open-vid-idx="${allIdx}" data-has-spoiler="${v.spoiler ? "1" : ""}" role="button" tabindex="0">
      <video preload="none" muted loop playsinline data-start="${v.start ?? ""}" data-end="${v.end ?? ""}"></video>
      ${posterOverlay}
      <div class="why-play-glyph"><span class="why-play-circle">▶</span></div>
      ${spoilerHtml}
      <div class="why-tile-scrub" aria-label="Video quick controls">
        <button type="button" data-wt-restart title="Restart">↺</button>
        <button type="button" data-wt-pp title="Play/Pause">▶</button>
        <input type="range" data-wt-seek min="0" max="60" step="0.2" value="0" />
        <span class="wt-t">0:00</span>
      </div>
    </div>`;
  }
  function buildWhyDOM() {
    if (whyBuilt) return;
    whyBuilt = true;
    const el = document.getElementById("view-why");

    el.innerHTML = `
      <!-- Minimal corner pills shown ONLY after intro unlocks (press F for fullscreen, Esc to exit) -->
      <div class="why-float-bar">
        <button class="why-float-pill" id="why-back-today" type="button">← Today</button>
        <button class="why-float-pill" id="why-mute-btn" type="button">♪ Wavy</button>
      </div>

      <!-- Scene 1: Pure 2.8x live IIM Indore campus wallpaper + 16s No Cap (90%) + hidden 3-click flag + hidden MANAGEMENT replay -->
      <div class="why-intro" id="why-intro">
        <button class="why-flag-unlock" id="why-flag-unlock" type="button" aria-hidden="true" tabindex="-1"></button>
        <button class="why-tap-gate" id="why-tap-gate" type="button">▶ Tap to begin</button>
      </div>
      <button class="why-mgmt-replay" id="why-mgmt-replay" type="button" aria-hidden="true" tabindex="-1"></button>

      <!-- Scene 2: Calm, Margin-Rich, Borderless Vision Board with Handwritten Brand-Color Scribbles! -->
      <div class="why-main" id="why-main">
        <!-- Full-viewport centered Villa Stage (NOT clipped inside 880px!) -->
        <div class="why-villa-hero">
          <div class="why-villa-stage">
            <!-- Left colorful slow handwritten scribble (pure wavy line — no arrowhead!) -->
            <aside class="why-scribble left" aria-hidden="true">
              <svg class="scribble-doodle top" viewBox="0 0 180 34" fill="none">
                <defs><linearGradient id="scr-g1" x1="0" y1="0" x2="180" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#fb923c"/><stop offset=".5" stop-color="#f472b6"/><stop offset="1" stop-color="#fbbf24"/></linearGradient></defs>
                <path class="scr-draw" d="M8 22 C36 4, 66 32, 96 14 C122 -2, 146 28, 172 14" stroke="url(#scr-g1)" stroke-width="3.6" stroke-linecap="round"/>
              </svg>
              <p class="scribble-hand">
                <span class="hw-line" style="--ht:0.35s;--hd:1.05s;">You are more</span>
                <span class="hw-line" style="--ht:1.20s;--hd:0.95s;"><b class="ink-amber">powerful</b></span>
                <span class="hw-line" style="--ht:1.95s;--hd:1.10s;">than you think.</span>
              </p>
              <svg class="scribble-doodle bot" viewBox="0 0 170 22" fill="none">
                <path class="scr-draw d3" d="M6 12 Q45 2 84 13 T164 10" stroke="#fbbf24" stroke-width="3.4" stroke-linecap="round"/>
              </svg>
            </aside>

            <!-- Exact Resume Villa Portrait (1x view · 2x Resume GitHub) + Centered Overlapping Quote -->
            <div class="why-villa-col">
              <button class="why-villa-link" type="button" data-open-photo-idx="0" data-ext-url="https://shubx-13.github.io/Resume/" aria-label="View portrait or double-click to visit Resume">
                <div class="why-villa-frame">
                  <img src="assets/why/villa.webp" alt="Shubham beside pink bougainvillea" decoding="async"/>
                </div>
              </button>
              <div class="why-villa-quote">
                <p><em>“Sometimes you <strong>BECOME</strong> what you don't want to be..</em></p>
                <p><em>But maybe it's the <strong>JOURNEY</strong> you need to cross to <strong>BECOME</strong> what you want to be.”</em></p>
              </div>
            </div>

            <!-- Right colorful slow handwritten scribble (pure wavy line — no arrowhead!): verbatim Swami Vivekananda quote -->
            <aside class="why-scribble right" aria-hidden="true">
              <svg class="scribble-doodle top" viewBox="0 0 170 30" fill="none">
                <defs><linearGradient id="scr-g2" x1="0" y1="0" x2="170" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#38bdf8"/><stop offset=".5" stop-color="#f472b6"/><stop offset="1" stop-color="#fb923c"/></linearGradient></defs>
                <path class="scr-draw" d="M10 18 Q48 4 86 16 T160 14" stroke="url(#scr-g2)" stroke-width="3.4" stroke-linecap="round"/>
              </svg>
              <p class="scribble-hand is-vivek">
                <span class="hw-line" style="--ht:0.50s;--hd:1.05s;">“Never mind failures;</span>
                <span class="hw-line" style="--ht:1.25s;--hd:1.15s;">they are quite natural, they are</span>
                <span class="hw-line" style="--ht:2.05s;--hd:1.20s;">the <b class="ink-rose">beauty of life</b>, these failures.</span>
                <span class="hw-line" style="--ht:2.85s;--hd:1.15s;">What would life be without them?</span>
                <span class="hw-line" style="--ht:3.60s;--hd:1.15s;">It would not be worth having</span>
                <span class="hw-line" style="--ht:4.35s;--hd:1.15s;">if it were not for struggles.</span>
                <span class="hw-line" style="--ht:5.10s;--hd:1.25s;">Where would be the <b class="ink-gold">poetry of life?</b>”</span>
              </p>
              <span class="scribble-author hw-line" style="--ht:5.90s;--hd:0.95s;">— Swami Vivekananda</span>
              <svg class="scribble-doodle bot" viewBox="0 0 160 20" fill="none">
                <path class="scr-draw d4" d="M8 10 Q48 18 92 8 T152 12" stroke="#f472b6" stroke-width="3.2" stroke-linecap="round"/>
              </svg>
            </aside>
          </div>
        </div>

        <div class="why-container">
          <!-- Row 1: Mountain View + Trophies (1x view · 2x LinkedIn) -->
          <div class="why-board-row-2">
            <figure class="why-shot tall" data-open-photo-idx="1"><img src="assets/why/mountain.webp" alt="" class="pos-center" loading="lazy" decoding="async"/></figure>
            <figure class="why-shot tall" data-open-photo-idx="2" data-ext-url="https://www.linkedin.com/in/shubx13/" aria-label="View trophies or double-click to visit LinkedIn"><img src="assets/why/trophy.webp" alt="Trophies and awards" class="pos-center" loading="lazy" decoding="async"/></figure>
          </div>

          <!-- Row 2: Foundation Day FULL showcase (1x view · 2x Main Instagram) -->
          <div class="why-board-full">
            <figure class="why-shot natural" data-open-photo-idx="3" data-ext-url="https://www.instagram.com/shubx.13/" aria-label="View Foundation Day or double-click to visit Instagram"><img src="assets/why/foundation-day.webp" alt="Foundation Day stage" loading="lazy" decoding="async"/></figure>
          </div>

          <!-- Row 3: Full IIM Indore Quote Wallpaper (ZERO black bars!) + Podium (RIGHT!) -->
          <div class="why-board-row-2">
            <figure class="why-shot poster" data-open-photo-idx="4"><img src="assets/iim-indore-portrait.webp" alt="" class="pos-indore-full" loading="lazy" decoding="async"/></figure>
            <figure class="why-shot poster" data-open-photo-idx="5"><img src="assets/why/podium.webp" alt="" class="pos-podium" loading="lazy" decoding="async"/></figure>
          </div>

          <!-- Row 4: Butterfly Effect centered (1x view · 2x Secondary Instagram @somecrazyimages) -->
          <div class="why-board-center">
            <figure class="why-shot butterfly" data-open-photo-idx="6" data-ext-url="https://www.instagram.com/somecrazyimages/" aria-label="View Butterfly Effect or double-click to visit @somecrazyimages"><img src="assets/why/butterfly-effect.webp" alt="The Butterfly Effect" loading="lazy" decoding="async"/></figure>
          </div>

          <!-- Row 5: Flower Bicycle + Inside Court + IIM Indore Badminton Court (RIGHT, ZERO black bars!) -->
          <div class="why-board-row-3">
            <figure class="why-shot wide" data-open-photo-idx="7"><img src="assets/why/flower-bicycle.webp" alt="" class="zoom-bicycle" loading="lazy" decoding="async"/></figure>
            <figure class="why-shot wide" data-open-photo-idx="8"><img src="assets/why/iim-badminton-2.webp" alt="" class="pos-center" loading="lazy" decoding="async"/></figure>
            <figure class="why-shot wide" data-open-photo-idx="9"><img src="assets/why/iim-badminton-1.webp" alt="" class="pos-court-sign" loading="lazy" decoding="async"/></figure>
          </div>

          <!-- Videos: Motivation (3 x 9:16 hover-to-play reels) -->
          <section class="why-vid-section" id="why-motiv-section">
            <div class="why-section-kicker">Motivation</div>
            <div class="why-vid-grid-3">${WHY_MOTIV_VIDEOS.map(whyVidTileHTML).join("")}</div>
          </section>

          <!-- Videos: Self-Knowledge (1440p Reflection 0:10-1:10 true fullscreen + blurred Spotlight row below!) -->
          <section class="why-vid-section" id="why-self-knowledge">
            <div class="why-section-kicker">Self-Knowledge</div>
            <div class="why-vid-hero-wrap">${whyVidTileHTML(WHY_REFLECTION_VIDEO)}</div>
            <div class="why-vid-grid-3 is-sub">${WHY_SELF_PORTRAIT_VIDEOS.map(whyVidTileHTML).join("")}</div>
          </section>

          <div class="why-closing">
            <blockquote>“सूरा सोई सराहिये, लड़े मुक्ति के हेत। पुर्जा पुर्जा कट पड़े, तो भी ना छाड़े खेत।।”</blockquote>
            <cite>— कबीर साहब</cite>
            <button class="btn btn-primary" id="why-closing-back" type="button">← Back to Today</button>
          </div>
        </div>
      </div>

      <!-- Isolated Pure-Black Image Viewer -->
      <div class="why-modal" id="why-img-modal" role="dialog" aria-label="Image viewer">
        <button class="why-modal-close" type="button" id="why-img-close" aria-label="Close">×</button>
        <button class="why-modal-nav prev" type="button" id="why-img-prev" aria-label="Previous">‹</button>
        <img src="" alt=""/>
        <button class="why-modal-nav next" type="button" id="why-img-next" aria-label="Next">›</button>
      </div>

      <!-- Unified Spotlight Morph Player (ALL 7 videos — Reflection & Dance open full-zoomed 94vw/91vh with thin background visible!) -->
      <div class="why-spotlight" id="why-spotlight" role="dialog" aria-label="Spotlight video player">
        <div class="why-spot-close-zone"><button class="why-modal-close" type="button" id="why-spot-close" aria-label="Close">×</button></div>
        <button class="why-modal-nav prev" type="button" id="why-spot-prev" aria-label="Previous video">‹</button>
        <div class="why-spotlight-stage">
          <canvas id="why-spot-ghost" class="why-spot-ghost" aria-hidden="true"></canvas>
          <video id="why-spotlight-video" playsinline></video>
          <div class="why-spot-hud">
            <button type="button" id="why-spot-restart" title="Restart">↺</button>
            <button type="button" id="why-spot-pp" title="Play/Pause">❚❚</button>
            <input type="range" id="why-spot-seek" min="0" max="100" step="0.2" value="0" />
            <span class="ws-time" id="why-spot-time">0:00 / 0:00</span>
            <button type="button" id="why-spot-mute" title="Mute">🔊</button>
          </div>
        </div>
        <button class="why-modal-nav next" type="button" id="why-spot-next" aria-label="Next video">›</button>
      </div>`;

    bindWhyAudioElements();
    whySpotVid = el.querySelector("#why-spotlight-video");

    whyNoCap.addEventListener("playing", () => {
      if (whyNoCap.volume <= 0.05) return;
      // Wait for first audible frame so 7 videos & photos NEVER steal bandwidth from No Cap startup!
      prefetchAllWhyDuringIntro();
      clearTimeout(whyFallbackTimer);
      if (whyIntroLocked) {
        whyFallbackTimer = setTimeout(() => {
          if (whyIntroLocked) unlockWhyMain(true);
        }, 18500);
      }
    });
    whyNoCap.addEventListener("ended", () => unlockWhyMain(true));
    whyNoCap.addEventListener("error", () => {
      if (whyIntroLocked) whyFallbackTimer = setTimeout(() => unlockWhyMain(true), 2000);
    });

    // Secret hidden 3-click Indian flag unlock during 16s No Cap!
    el.querySelector("#why-flag-unlock").addEventListener("click", () => {
      if (!whyIntroLocked) return;
      whyFlagClicks++;
      clearTimeout(whyFlagTimer);
      if (whyFlagClicks >= 3) { unlockWhyMain(true); return; }
      whyFlagTimer = setTimeout(() => { whyFlagClicks = 0; }, 1600);
    });

    el.querySelector("#why-intro").addEventListener("click", e => {
      if (!whyIntroLocked) return;
      if (e.target.id === "why-flag-unlock") return;
      const gate = document.getElementById("why-tap-gate");
      if (!gate?.classList.contains("show")) return;
      const rf = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (rf && !document.fullscreenElement) { try { Promise.resolve(rf.call(document.documentElement)).catch(() => {}); } catch {} }
      beginNoCapSequence();
    });
    const mgmtBtn = el.querySelector("#why-mgmt-replay");
    ["pointerdown", "mousedown", "touchstart"].forEach(evt => mgmtBtn.addEventListener(evt, e => e.stopPropagation()));
    mgmtBtn.addEventListener("click", e => { e.stopPropagation(); replayWhyNoCapIntro(); });
    el.querySelector("#why-back-today").addEventListener("click", () => switchTab("today"));
    el.querySelector("#why-closing-back").addEventListener("click", () => switchTab("today"));
    const muteBtn = el.querySelector("#why-mute-btn");
    muteBtn.addEventListener("click", () => {
      whyMuted = !whyMuted;
      muteBtn.classList.toggle("is-muted", whyMuted);
      muteBtn.textContent = whyMuted ? "♪ Muted" : "♪ Wavy";
      if (whyMuted) pauseWhyWavyNow();
      else scheduleWhyWavyAfterBuffer(true);
    });

    // Single-click opens Lightbox; Double-click on cards with data-ext-url opens embedded external link!
    el.querySelectorAll("[data-open-photo-idx]").forEach(c => {
      const idx = Number(c.dataset.openPhotoIdx);
      const extUrl = c.dataset.extUrl;
      if (!extUrl) {
        c.addEventListener("click", () => renderWhyLightbox(idx));
        return;
      }
      let tapTimer = 0, lastTapAt = 0;
      c.addEventListener("click", e => {
        const now = performance.now();
        if (e.detail >= 2 || (now - lastTapAt) < 300) {
          clearTimeout(tapTimer);
          tapTimer = 0;
          lastTapAt = 0;
          window.open(extUrl, "_blank", "noopener,noreferrer");
          return;
        }
        lastTapAt = now;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(() => {
          tapTimer = 0;
          renderWhyLightbox(idx);
        }, 260);
      });
    });
    el.querySelector("#why-img-close").addEventListener("click", closeWhyLightbox);
    el.querySelector("#why-img-prev").addEventListener("click", () => renderWhyLightbox(whyCurPhotoIdx - 1));
    el.querySelector("#why-img-next").addEventListener("click", () => renderWhyLightbox(whyCurPhotoIdx + 1));
    el.querySelector("#why-img-modal").addEventListener("click", e => { if (e.target.id === "why-img-modal") closeWhyLightbox(); });

    // INSTANT hover-to-play FROM 0:00 + AUDIO + invisible-until-hover bottom inline scrubber!
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    el.querySelectorAll("[data-open-vid-idx]").forEach(tile => {
      const vid = tile.querySelector("video");
      const clipS = vid.dataset.start !== "" ? Number(vid.dataset.start) : null;
      const clipE = vid.dataset.end !== "" ? Number(vid.dataset.end) : null;
      const minT = clipS ?? 0;
      const scrub = tile.querySelector(".why-tile-scrub");
      const bRestart = tile.querySelector("[data-wt-restart]");
      const bPp = tile.querySelector("[data-wt-pp]");
      const sk = tile.querySelector("[data-wt-seek]");
      const wtTime = tile.querySelector(".wt-t");

      const updateInlineScrub = () => {
        const dur = clipE != null ? (clipE - minT) : (vid.duration || 60);
        const rel = Math.max(0, Math.min(dur, vid.currentTime - minT));
        if (sk) { sk.max = String(dur); sk.value = String(rel); }
        if (wtTime) wtTime.textContent = `${fmtMMSS(rel)} / ${fmtMMSS(dur)}`;
        if (bPp) bPp.textContent = vid.paused ? "▶" : "❚❚";
      };
      const revealFrameIfReal = () => {
        if (!vid.paused && vid.readyState >= 2 && vid.videoWidth > 0) tile.classList.add("is-frame-ready");
      };
      vid.addEventListener("loadedmetadata", updateInlineScrub);
      vid.addEventListener("playing", () => {
        if (bPp) bPp.textContent = "❚❚";
        if (typeof vid.requestVideoFrameCallback === "function") {
          vid.requestVideoFrameCallback(revealFrameIfReal);
        } else {
          revealFrameIfReal();
        }
      });
      vid.addEventListener("timeupdate", () => {
        if (!vid.paused && vid.readyState >= 2 && vid.videoWidth > 0 && !tile.classList.contains("is-frame-ready")) {
          tile.classList.add("is-frame-ready");
        }
      });
      ["emptied", "error", "abort"].forEach(evt => {
        vid.addEventListener(evt, () => tile.classList.remove("is-frame-ready"));
      });
      vid.addEventListener("pause", () => {
        if (bPp) bPp.textContent = "▶";
        if (vid.readyState < 2 || vid.videoWidth === 0) tile.classList.remove("is-frame-ready");
      });
      vid.addEventListener("timeupdate", () => {
        if (clipE != null && vid.currentTime >= clipE) vid.currentTime = minT;
        updateInlineScrub();
      });

      // Invisible inline controls: blur after interaction so :focus-within NEVER locks the bar onscreen!
      scrub.addEventListener("click", e => e.stopPropagation());
      bRestart.addEventListener("click", e => {
        e.stopPropagation();
        e.currentTarget.blur();
        if (tile.classList.contains("is-spoiler-locked")) return;
        attachHlsStream(vid, tile.dataset.hls, { startPosition: minT, autoStart: true });
        cancelWhyWavyTimers();
        vid.currentTime = minT;
        tile.dataset.hasPlayed = "1";
        vid.muted = false; vid.volume = 0.92;
        whyHoverPreviewActive = true;
        pauseWhyWavyNow();
        tile.classList.add("is-hover-playing");
        vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
      });
      bPp.addEventListener("click", e => {
        e.stopPropagation();
        e.currentTarget.blur();
        if (tile.classList.contains("is-spoiler-locked")) return;
        if (vid.paused) {
          const resumeAt = (tile.dataset.hasPlayed !== "1" || vid.ended) ? minT : (vid.currentTime || minT);
          attachHlsStream(vid, tile.dataset.hls, { startPosition: resumeAt, autoStart: true });
          cancelWhyWavyTimers();
          if (tile.dataset.hasPlayed !== "1" || vid.ended) vid.currentTime = minT;
          tile.dataset.hasPlayed = "1";
          vid.muted = false; vid.volume = 0.92;
          whyHoverPreviewActive = true;
          pauseWhyWavyNow();
          tile.classList.add("is-hover-playing");
          vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
        } else {
          vid.pause();
        }
      });
      sk.addEventListener("input", e => {
        e.stopPropagation();
        attachHlsStream(vid, tile.dataset.hls, { startPosition: minT + Number(sk.value), autoStart: true });
        tile.dataset.hasPlayed = "1";
        vid.currentTime = minT + Number(sk.value);
        updateInlineScrub();
      });
      sk.addEventListener("change", e => e.currentTarget.blur());
      sk.addEventListener("pointerup", e => e.currentTarget.blur());

      if (canHover) {
        tile.addEventListener("pointerenter", () => {
          if (tile.classList.contains("is-spoiler-locked")) return;
          if (document.getElementById("why-spotlight")?.classList.contains("open")) return;
          cancelWhyWavyTimers();
          el.querySelectorAll(".why-vid-tile video").forEach(ov => {
            if (ov !== vid && !ov.paused) { ov.pause(); ov.closest(".why-vid-tile")?.classList.remove("is-hover-playing"); }
          });
          // First play starts cleanly at 0:00; later hovers CONTINUE right where user left off!
          const startPos = (tile.dataset.hasPlayed !== "1" || vid.ended) ? minT : (vid.currentTime || minT);
          attachHlsStream(vid, tile.dataset.hls, { startPosition: startPos, autoStart: true });
          if (tile.dataset.hasPlayed !== "1" || vid.ended) {
            if (vid.readyState >= 1) vid.currentTime = minT;
            tile.dataset.hasPlayed = "1";
          }
          vid.muted = false;
          vid.volume = 0.92;
          whyHoverPreviewActive = true;
          pauseWhyWavyNow();
          tile.classList.add("is-hover-playing");
          vid.play().catch(() => {
            vid.muted = true;
            vid.play().catch(() => {});
          });
        });
        tile.addEventListener("pointerleave", () => {
          scrub.querySelector(":focus")?.blur?.();
          tile.classList.remove("is-hover-playing");
          vid.pause(); // Stays visually on the exact frame where you paused (does NOT jump back to 0:00)!
          hlsInstances.get(vid)?.stopLoad?.();
          vid.muted = true;
          if (whyHoverPreviewActive) {
            whyHoverPreviewActive = false;
            scheduleWhyWavyAfterBuffer(!isUserInVideoZone());
          }
        });
      }
      let spoilerTapTimer = 0;
      const openOrUnlock = () => {
        // DON'T CLICK spoiler: stays behind Telegram spoiler in lower screen ALWAYS; 2 fresh clicks launch Full-Zoomed Morph directly playing!
        if (tile.dataset.hasSpoiler === "1") {
          const cover = tile.querySelector(".why-spoiler-cover");
          const taps = Number(tile.dataset.spoilerTaps || 0);
          if (taps === 0) {
            tile.dataset.spoilerTaps = "1";
            clearTimeout(spoilerTapTimer);
            cover?.classList.remove("is-nudged");
            if (cover) void cover.offsetWidth;
            cover?.classList.add("is-nudged");
            // Pre-decode Frame 0 into Spotlight video silently on Click 1 so Click 2 launches at 0 ms with zero lag!
            prewarmDanceSpotlight(WHY_ALL_VIDEOS[Number(tile.dataset.openVidIdx)]);
            spoilerTapTimer = setTimeout(() => { tile.dataset.spoilerTaps = "0"; cover?.classList.remove("is-nudged"); }, 5000);
            return;
          }
          clearTimeout(spoilerTapTimer);
          tile.dataset.spoilerTaps = "0";
          cover?.classList.remove("is-nudged");
          openWhyVideo(Number(tile.dataset.openVidIdx), tile);
          return;
        }
        openWhyVideo(Number(tile.dataset.openVidIdx), tile);
      };
      tile.addEventListener("click", openOrUnlock);
      tile.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openOrUnlock(); } });
    });

    // Unified Spotlight overlay bindings (ALL 7 videos — pure hover-only bottom controls matching inline scrubber!)
    const spotEl = el.querySelector("#why-spotlight");
    const spotPp = el.querySelector("#why-spot-pp");
    const spotSk = el.querySelector("#why-spot-seek");
    const spotTm = el.querySelector("#why-spot-time");
    const spotMt = el.querySelector("#why-spot-mute");
    const spotRestart = el.querySelector("#why-spot-restart");
    [spotRestart, spotPp, spotMt].forEach(b => b.addEventListener("click", () => b.blur()));
    spotSk.addEventListener("pointerup", () => spotSk.blur());
    spotSk.addEventListener("change", () => spotSk.blur());
    spotRestart.addEventListener("click", () => {
      const s = Number(whySpotVid.dataset.clipStart || 0);
      whySpotVid.currentTime = s;
      whySpotVid.play().catch(() => {});
    });
    spotPp.addEventListener("click", () => { if (whySpotVid.paused) whySpotVid.play().catch(() => {}); else whySpotVid.pause(); });
    spotMt.addEventListener("click", () => { whySpotVid.muted = !whySpotVid.muted; spotMt.textContent = whySpotVid.muted ? "🔇" : "🔊"; });
    spotSk.addEventListener("input", () => {
      const s = Number(whySpotVid.dataset.clipStart || 0);
      whySpotVid.currentTime = s + Number(spotSk.value);
    });
    whySpotVid.addEventListener("click", () => { if (whySpotVid.paused) whySpotVid.play().catch(() => {}); else whySpotVid.pause(); });
    whySpotVid.addEventListener("play", () => { pauseWhyWavyNow(); spotPp.textContent = "❚❚"; });
    whySpotVid.addEventListener("pause", () => { spotPp.textContent = "▶"; });
    whySpotVid.addEventListener("timeupdate", () => {
      const s = Number(whySpotVid.dataset.clipStart || 0);
      const eRaw = whySpotVid.dataset.clipEnd;
      const e = eRaw ? Number(eRaw) : null;
      const effDur = e != null ? (e - s) : (whySpotVid.duration || 0);
      const rel = Math.max(0, Math.min(effDur || 9999, whySpotVid.currentTime - s));
      spotSk.value = String(rel);
      spotTm.textContent = `${fmtMMSS(rel)} / ${fmtMMSS(effDur)}`;
      if (e != null && whySpotVid.currentTime >= e) closeWhySpotlight();
    });

    const stepSpot = dir => {
      let next = whyCurSpotIdx;
      for (let i = 0; i < WHY_SPOTLIGHT_VIDEOS.length; i++) {
        next = (next + dir + WHY_SPOTLIGHT_VIDEOS.length) % WHY_SPOTLIGHT_VIDEOS.length;
        const t = document.querySelector(`#view-why .why-vid-tile[data-vid-id="${WHY_SPOTLIGHT_VIDEOS[next].id}"]`);
        if (!t || !t.classList.contains("is-spoiler-locked")) break;
      }
      openWhySpotlight(next, WHY_SPOTLIGHT_VIDEOS[next].start ?? 0);
    };
    el.querySelector("#why-spot-close").addEventListener("click", closeWhySpotlight);
    el.querySelector("#why-spot-prev").addEventListener("click", () => stepSpot(-1));
    el.querySelector("#why-spot-next").addEventListener("click", () => stepSpot(1));
    spotEl.addEventListener("click", e => { if (e.target.id === "why-spotlight") closeWhySpotlight(); });
    whySpotVid.addEventListener("ended", closeWhySpotlight);
    const refitOpenSpotlight = () => {
      if (!spotEl.classList.contains("open")) return;
      const v = WHY_SPOTLIGHT_VIDEOS[whyCurSpotIdx];
      if (!v) return;
      const asp = (whySpotVid.videoWidth && whySpotVid.videoHeight)
        ? (whySpotVid.videoWidth / whySpotVid.videoHeight)
        : (v.ratio === "landscape" ? (16 / 9) : (9 / 16));
      fitWhySpotlightStage(v, asp);
    };
    window.addEventListener("resize", refitOpenSpotlight);
    document.addEventListener("fullscreenchange", () => { syncFullscreenScrollbarClass(); refitOpenSpotlight(); });
    document.addEventListener("webkitfullscreenchange", () => { syncFullscreenScrollbarClass(); refitOpenSpotlight(); });

    // Context-aware Wavy: scrolling UP out of all videos starts Wavy IMMEDIATELY with zero 6s wait!
    function replayWhyNoCapIntro() {
      if (whyIntroLocked || !document.body.classList.contains("why-active")) return;
      stopWhyInlineHover();
      closeWhyLightbox();
      closeWhySpotlight();
      pauseWhyWavyNow();
      whyReplayGraceUntil = performance.now() + 1400;
      whyIntroLocked = true;
      whyUnlocked = false;
      whyFlagClicks = 0;
      document.body.classList.add("why-intro-locked");
      document.body.classList.remove("why-unlocked");
      window.scrollTo({ top: 0, behavior: "smooth" });
      const rf = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (rf && !document.fullscreenElement) { try { Promise.resolve(rf.call(document.documentElement)).catch(() => {}); } catch {} }
      beginNoCapSequence();
      runWallpaperCinemaRamp({ syncAudio: true, audioEl: whyNoCap });
    }

    // Context-aware Wavy: scrolling UP out of all videos starts Wavy IMMEDIATELY with zero 6s wait!
    window.addEventListener("scroll", () => {
      if (!whyUnlocked || whyIntroLocked || whyMuted || !document.body.classList.contains("why-active")) return;
      if (!isUserInVideoZone() && !whyAnyVideoPlaying() && !document.getElementById("why-spotlight")?.classList.contains("open")) {
        if (whyWavy && whyWavy.paused) {
          cancelWhyWavyTimers();
          fadeInWhyWavy();
        }
      }
    }, { passive: true });

    // Strict No Cap lock: disable interaction everywhere EXCEPT Indian flag & MANAGEMENT replay trigger (ZERO toast spam on replay!)
    const isIntroAllowedTarget = t => {
      if (!t || !(t instanceof Element)) return false;
      if (t.closest("#why-flag-unlock") || t.closest("#why-mgmt-replay")) return true;
      const gate = document.getElementById("why-tap-gate");
      if (gate?.classList.contains("show") && t.closest("#why-tap-gate")) return true;
      return false;
    };
    const showIntroLockToastOnce = (msg) => {
      const now = performance.now();
      if (now < whyReplayGraceUntil || (now - whyLastLockToastAt) < 3500) return;
      whyLastLockToastAt = now;
      showToast(msg);
    };
    const introInputGuard = e => {
      if (!whyIntroLocked || !document.body.classList.contains("why-active")) return;
      if (isIntroAllowedTarget(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      // Only remind user when trying to navigate/right-click after replay grace expires — never on MANAGEMENT press!
      if (e.type === "contextmenu") {
        showIntroLockToastOnce("Just wait till the No Cap intro gets over — then only you can interact ♥");
      }
    };
    ["contextmenu", "pointerdown", "mousedown", "mouseup", "click", "auxclick", "dblclick", "touchstart", "wheel", "touchmove"].forEach(evt => {
      window.addEventListener(evt, introInputGuard, { capture: true, passive: false });
    });
    window.addEventListener("keydown", e => {
      if (!document.body.classList.contains("why-active")) return;
      const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
      const imgOpen = document.getElementById("why-img-modal")?.classList.contains("open");
      const spotOpen = document.getElementById("why-spotlight")?.classList.contains("open");
      if (!inField && e.key.toLowerCase() === "f") {
        e.preventDefault();
        const rf = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
        if (!document.fullscreenElement && rf) { try { Promise.resolve(rf.call(document.documentElement)).catch(() => {}); } catch {} }
        return;
      }
      if (imgOpen) {
        if (e.key === "Escape") closeWhyLightbox();
        else if (e.key === "ArrowLeft") renderWhyLightbox(whyCurPhotoIdx - 1);
        else if (e.key === "ArrowRight") renderWhyLightbox(whyCurPhotoIdx + 1);
        return;
      }
      if (spotOpen) {
        const minT = Number(whySpotVid.dataset.clipStart || 0);
        const maxT = whySpotVid.dataset.clipEnd ? Number(whySpotVid.dataset.clipEnd) : (whySpotVid.duration || 999);
        if (e.key === "Escape") closeWhySpotlight();
        else if (e.key === " ") { e.preventDefault(); if (whySpotVid.paused) whySpotVid.play().catch(() => {}); else whySpotVid.pause(); }
        else if (e.key === "ArrowLeft") whySpotVid.currentTime = Math.max(minT, whySpotVid.currentTime - 5);
        else if (e.key === "ArrowRight") whySpotVid.currentTime = Math.min(maxT, whySpotVid.currentTime + 5);
        return;
      }
      if (whyIntroLocked && ["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "End", "Home", "Escape"].includes(e.key)) {
        e.preventDefault();
        showIntroLockToastOnce("Just wait till the No Cap intro gets over — then only you can interact ♥");
      }
    });
  }
  function resetWhySpoilers() {
    document.querySelectorAll('#view-why .why-vid-tile[data-has-spoiler="1"]').forEach(tile => {
      tile.classList.add("is-spoiler-locked");
      tile.dataset.spoilerUnlocked = "";
      tile.dataset.spoilerTaps = "0";
      tile.dataset.hasPlayed = "";
      const cover = tile.querySelector(".why-spoiler-cover");
      if (cover) cover.classList.remove("is-clearing", "is-cleared", "is-nudged");
    });
  }
  function enterWhy(opts = {}) {
    buildWhyDOM();
    ensureHlsLib();
    resetWhySpoilers();
    disarmWhyWakeAudio();
    whyIntroLocked = true;
    whyUnlocked = false;
    whyMuted = false;
    whyHoverPreviewActive = false;
    whyFlagClicks = 0;
    const muteBtn = document.getElementById("why-mute-btn");
    if (muteBtn) { muteBtn.classList.remove("is-muted"); muteBtn.textContent = "♪ Wavy"; }
    document.body.classList.add("why-active", "why-intro-locked");
    document.body.classList.remove("why-unlocked");
    syncFullscreenScrollbarClass();
    window.scrollTo(0, 0);
    // Preload hero Villa portrait quietly during No Cap so it paints zero-flicker when scrolled!
    const villaPre = new Image(); villaPre.src = "assets/why/villa.webp";
    const fromInit = Boolean(opts.fromInit);
    if (!fromInit) {
      const rf = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
      if (rf && !document.fullscreenElement) { try { Promise.resolve(rf.call(document.documentElement)).catch(() => {}); } catch {} }
    }
    beginNoCapSequence(fromInit);
    ensureLiveWallpaperPlaying({ ramp: true, syncAudio: true, audioEl: whyNoCap });
  }
  function leaveWhy() {
    clearTimeout(whyDelayTimer); clearTimeout(whyFallbackTimer); clearTimeout(whyFlagTimer);
    cancelWhyWavyTimers();
    stopSpoilerParticles();
    disarmWhyWakeAudio();
    whyPreloadObs?.disconnect();
    whyPrefetchGen++;
    whyIntroPrefetchRunning = false;
    whyFullDownloadRunning = false;
    whyIntroLocked = false;
    whyUnlocked = false;
    whyHoverPreviewActive = false;
    whyFlagClicks = 0;
    cancelAnimationFrame(wpRampRaf); wpRampRaf = 0;
    const wp = document.getElementById("live-wallpaper-video");
    if (wp) { wp.style.transform = ""; ensureLiveWallpaperPlaying({ ramp: false }); }
    if (whyNoCap) { whyNoCap.pause(); whyNoCap.currentTime = 0; }
    if (whyWavy) { whyWavy.pause(); whyWavy.currentTime = 0; }
    document.querySelectorAll("#view-why .why-vid-tile video").forEach(v => {
      v.pause();
      destroyVideoHls(v, true);
      v.closest(".why-vid-tile")?.classList.remove("is-hover-playing", "is-frame-ready");
    });
    closeWhyLightbox();
    closeWhySpotlight();
    document.body.classList.remove("why-active", "why-intro-locked", "why-unlocked");
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    syncFullscreenScrollbarClass();
  }

  /* -------------------- DYNAMIC STAGED PAGE LOADING + NAV + MOBILE DOCK -------------------- */
  let syncDock = () => {};
  let hydrateTimer = 0;
  const TAB_RENDERERS = {
    today: renderToday,
    dashboard: renderDashboard,
    journey: renderJourney,
    chapters: renderChapters,
    weekly: renderWeekly
  };
  const renderedTabs = new Set();

  function ensureTabRendered(tab) {
    if (!TAB_RENDERERS[tab] || renderedTabs.has(tab)) return;
    TAB_RENDERERS[tab]();
    renderedTabs.add(tab);
  }
  function scheduleStagedTabHydration() {
    clearTimeout(hydrateTimer);
    const pending = Object.keys(TAB_RENDERERS).filter(t => !renderedTabs.has(t));
    if (!pending.length) return;
    const step = () => {
      const next = pending.shift();
      if (!next) return;
      ensureTabRendered(next);
      if (pending.length) queueNext();
    };
    const queueNext = () => {
      if (typeof requestIdleCallback === "function") {
        hydrateTimer = requestIdleCallback(() => step(), { timeout: 220 });
      } else {
        hydrateTimer = setTimeout(step, 45);
      }
    };
    queueNext();
  }
  function switchTab(tab, opts = {}) {
    if (!VALID_TABS.includes(tab)) tab = "today";
    if (whyIntroLocked && tab !== "why" && !opts.fromHistory) {
      showToast("Wait for No Cap to finish first ♥");
      return;
    }
    if (!detailChapterId && state.activeTab && state.activeTab !== tab && !opts.fromHistory) saveCurrentTabScroll(state.activeTab);
    if (state.activeTab === "why" && tab !== "why") leaveWhy();
    detailChapterId = null; state.activeTab = tab; saveState();
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${tab}`));
    syncDock(tab);
    if (!opts.fromHistory) pushRoute(tab, null, Boolean(opts.replace));
    if (tab === "why") { enterWhy({ fromInit: Boolean(opts.fromInit) }); return; }
    ensureTabRendered(tab);
    if (opts.scrollTop !== false) window.scrollTo(0, 0);
  }
  function renderAllViews() {
    renderedTabs.clear();
    if (detailChapterId) renderChapterDetail();
    if (TAB_RENDERERS[state.activeTab]) ensureTabRendered(state.activeTab);
    scheduleStagedTabHydration();
  }
  function renderAll() {
    const active = TAB_RENDERERS[state.activeTab] ? state.activeTab : "today";
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === state.activeTab));
    document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${state.activeTab}`));
    // Staged boot priority: 1) Dashboard -> 2) Today -> 3) Music (No Cap first, then Wavy) -> 4) Journey, Chapters, Weekly
    renderedTabs.clear();
    ensureTabRendered("dashboard");
    ensureTabRendered("today");
    if (active !== "dashboard" && active !== "today" && active !== "why") ensureTabRendered(active);
    syncDock(state.activeTab);
    requestAnimationFrame(() => {
      let hydrated = false;
      const runRest = () => {
        if (hydrated) return;
        hydrated = true;
        scheduleStagedTabHydration();
      };
      preloadWhyMusic(runRest);
      setTimeout(runRest, 350);
    });
  }

  window.addEventListener("popstate", e => {
    if (whyIntroLocked && document.body.classList.contains("why-active")) {
      history.pushState({ tab: "why", chId: null, appAnchored: true }, "", routeUrl("why"));
      showToast("Just wait till the No Cap intro gets over — then only you can go back ♥");
      return;
    }
    const r = parseRouteFromState(e.state, false);
    if (r.chId) openChapter(r.chId, r.tab, null, { fromHistory: true });
    else {
      const targetTab = r.tab || "today";
      switchTab(targetTab, { fromHistory: true, scrollTop: false });
      const sy = getSavedTabScroll(targetTab);
      if (sy > 0) requestAnimationFrame(() => window.scrollTo(0, sy));
    }
  });
  document.getElementById("brand-home")?.addEventListener("click", () => switchTab("today"));
  document.getElementById("brand-home")?.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") switchTab("today"); });
  document.getElementById("love-easter-egg")?.addEventListener("click", () => { launchHearts(34); showToast("made w/ love, by shub — see you at IIM Indore ♥"); });
  document.getElementById("back-to-top")?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  document.querySelectorAll(".nav-btn").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  document.getElementById("json-file-input").addEventListener("change", e => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { const p = JSON.parse(String(r.result)); if (!p.progress) throw 1; localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); state = loadState(); renderAll(); applyGlassVars(); showToast("Backup imported!"); }
      catch { showToast("Invalid backup JSON."); }
      e.target.value = "";
    };
    r.readAsText(f);
  });

  (function initMobileDock() {
    const dock = document.getElementById("mobile-bottom-dock"), track = document.getElementById("mob-dock-track"), lens = document.getElementById("mob-dock-lens");
    if (!dock || !track || !lens) return;
    const tabs = Array.from(track.querySelectorAll(".mob-dock-item")); let drag = null;
    const place = (el, inst) => { if (!el || !el.offsetWidth) return; if (inst) lens.style.transition = "none"; lens.style.width = `${el.offsetWidth}px`; lens.style.setProperty("--lens-x", `${el.offsetLeft}px`); lens.classList.add("is-ready"); if (inst) requestAnimationFrame(() => lens.style.transition = ""); };
    const nearest = x => { const r = track.getBoundingClientRect(), lx = x - r.left; return tabs.reduce((b, t) => Math.abs(lx - (t.offsetLeft + t.offsetWidth / 2)) < Math.abs(lx - (b.offsetLeft + b.offsetWidth / 2)) ? t : b, tabs[0]); };
    syncDock = id => { tabs.forEach(t => t.classList.toggle("is-active", t.dataset.dockTab === id)); requestAnimationFrame(() => place(tabs.find(t => t.dataset.dockTab === id) || tabs[0], false)); };
    tabs.forEach(t => t.addEventListener("click", () => { if (drag && drag.moved) return; switchTab(t.dataset.dockTab); }));
    track.addEventListener("pointerdown", e => { drag = { sx: e.clientX, moved: false, over: nearest(e.clientX) }; });
    window.addEventListener("pointermove", e => {
      if (!drag || Math.abs(e.clientX - drag.sx) <= 8) return;
      drag.moved = true; dock.classList.add("is-scrubbing");
      const r = track.getBoundingClientRect(), o = nearest(e.clientX); drag.over = o;
      tabs.forEach(t => t.classList.toggle("is-lens-over", t === o));
      lens.style.width = `${o.offsetWidth}px`;
      lens.style.setProperty("--lens-x", `${Math.max(0, Math.min(r.width - o.offsetWidth, e.clientX - r.left - o.offsetWidth / 2))}px`);
    });
    window.addEventListener("pointerup", () => {
      if (!drag) return;
      dock.classList.remove("is-scrubbing"); tabs.forEach(t => t.classList.remove("is-lens-over"));
      const m = drag.moved, o = drag.over; drag = null;
      if (m && o) switchTab(o.dataset.dockTab); else syncDock(state.activeTab);
    });
    window.addEventListener("resize", () => syncDock(state.activeTab));
  })();

  /* -------------------- GLASS TRANSPARENCY + CAMPUS-FIRST DYNAMIC ENGINE -------------------- */
  function getDynamicPresetForTime(now = new Date()) {
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= 300 && mins < 720)   return { label: "Dynamic · Morning (bright & crystal)", alpha: 0.11, blur: 4, scrim: 0.08 };
    if (mins >= 720 && mins < 1020)  return { label: "Dynamic · Afternoon (bright & airy)", alpha: 0.13, blur: 4, scrim: 0.10 };
    if (mins >= 1020 && mins < 1230) return { label: "Dynamic · Evening (warm sunset glass)", alpha: 0.18, blur: 6, scrim: 0.14 };
    return { label: "Dynamic · Night (cinema campus glow)", alpha: 0.24, blur: 6, scrim: 0.20 };
  }
  const getDynamicPeriodLabel = () => getDynamicPresetForTime().label;

  function getGlassModeNote() {
    const m = state.settings.glassMode || "frosted";
    const fa = Math.round((state.settings.favAlpha ?? 0.35) * 100), fb = state.settings.favBlur ?? 0;
    if (m === "dynamic") return getDynamicPeriodLabel();
    if (m === "fav")     return `★ My Fav · ${fa}% opacity · ${fb}px blur (sliders auto-save)`;
    if (m === "custom")  return `Custom tweak — click Save as My Fav to keep (My Fav: ${fa}% · ${fb}px)`;
    if (m === "frosted") return `Frosted glass mode · My Fav saved: ${fa}% · ${fb}px`;
    return `Manual lock · My Fav saved: ${fa}% · ${fb}px`;
  }

  function applyGlassVars() {
    const mode = state.settings.glassMode || "frosted";
    let a = state.settings.glassAlpha ?? 0.15;
    let b = state.settings.glassBlur ?? 5;
    let sc = mode === "raw" ? 0.04 : (mode === "fav" ? Math.min(0.14, a * 0.35) : Math.max(0.08, Math.min(0.24, a * 0.8)));
    if (mode === "dynamic") {
      const dyn = getDynamicPresetForTime();
      a = dyn.alpha; b = dyn.blur; sc = dyn.scrim;
      state.settings.glassAlpha = a; state.settings.glassBlur = b;
    }
    document.body.dataset.glass = mode;
    document.documentElement.style.setProperty("--glass-alpha", String(a));
    document.documentElement.style.setProperty("--blur-px", `${b}px`);
    document.documentElement.style.setProperty("--scrim-alpha", String(sc));
    const btn = document.getElementById("btn-glass-mode"), lbl = document.getElementById("glass-mode-lbl");
    if (btn && lbl) {
      btn.classList.toggle("is-raw", mode === "raw");
      const labels = { dynamic: "Dynamic", raw: "Clear", clear: "Glass", frosted: "Frosted", fav: "★ My Fav", custom: "Custom" };
      lbl.textContent = labels[mode] || "Dynamic";
    }
    const note = document.getElementById("gc-dyn-note");
    if (note) note.textContent = getGlassModeNote();
    const ga = document.getElementById("gc-alpha"), gb = document.getElementById("gc-blur"), gl = document.getElementById("gc-a-lbl"), bl = document.getElementById("gc-b-lbl");
    if (ga && gl) { ga.value = Math.round(a * 100); gl.textContent = `${ga.value}%`; }
    if (gb && bl) { gb.value = b; bl.textContent = `${b}px`; }
  }
  function applyGlassPreset(mode) {
    state.settings.glassMode = mode;
    if (mode === "dynamic") { const d = getDynamicPresetForTime(); state.settings.glassAlpha = d.alpha; state.settings.glassBlur = d.blur; }
    if (mode === "raw")     { state.settings.glassAlpha = 0.03; state.settings.glassBlur = 0; }
    if (mode === "clear")   { state.settings.glassAlpha = 0.15; state.settings.glassBlur = 5; }
    if (mode === "frosted") { state.settings.glassAlpha = 0.34; state.settings.glassBlur = 12; }
    if (mode === "fav")     { state.settings.glassAlpha = state.settings.favAlpha ?? 0.35; state.settings.glassBlur = state.settings.favBlur ?? 0; }
    applyGlassVars();
  }
  document.getElementById("btn-glass-mode")?.addEventListener("click", () => {
    const order = ["dynamic", "clear", "raw", "frosted", "fav"];
    const next = order[(order.indexOf(state.settings.glassMode || "frosted") + 1) % order.length];
    applyGlassPreset(next); saveState();
    document.querySelectorAll("[data-gm]").forEach(x => { x.classList.toggle("btn-primary", x.dataset.gm === state.settings.glassMode); x.classList.toggle("btn-glass", x.dataset.gm !== state.settings.glassMode); });
    const fa = Math.round((state.settings.favAlpha ?? 0.35) * 100), fb = state.settings.favBlur ?? 0;
    const msgs = {
      dynamic: getDynamicPeriodLabel(),
      raw: "Transparent — full campus visible!",
      frosted: "Frosted Glass mode",
      clear: "Clear Glass mode",
      fav: `★ My Fav (${fa}% · ${fb}px)`
    };
    showToast(msgs[next]);
  });
  setInterval(() => { if (state.settings.glassMode === "dynamic") applyGlassVars(); }, 60000);

  let wpBgRevealed = false;
  function revealWallpaperWhenDecoded() {
    if (wpBgRevealed) return;
    const layer = document.querySelector(".wallpaper-layer");
    if (!layer) return;
    const isMob = window.matchMedia("(max-width: 760px)").matches;
    const img = layer.querySelector(isMob ? ".wallpaper-portrait-bg" : ".wallpaper-poster");
    const needsLoader = document.documentElement.classList.contains("needs-cinema-load");
    const animDelay = needsLoader ? 580 : 0; // Let loader fade-in animation finish its round BEFORE revealing background!
    const t0 = performance.now();
    const show = () => {
      if (wpBgRevealed) return;
      wpBgRevealed = true;
      const wait = Math.max(0, animDelay - (performance.now() - t0));
      setTimeout(() => { layer.classList.add("is-bg-ready"); }, wait);
    };
    if (!img) { show(); return; }
    const waitDecode = () => {
      if (typeof img.decode === "function") img.decode().then(show).catch(show);
      else show();
    };
    if (img.complete && img.naturalWidth > 0) waitDecode();
    else {
      img.addEventListener("load", waitDecode, { once: true });
      img.addEventListener("error", show, { once: true });
    }
  }
  const initRoute = parseRouteFromState(null, true);
  state.activeTab = initRoute.tab;
  applyGlassVars(); renderAll();
  // Reveal campus wallpaper + clouds/wind/petals smoothly ONLY after image decodes & loader fade round finishes (zero jitter!)
  revealWallpaperWhenDecoded();
  initWallpaperAtmosphereFX();
  const bootAfterCache = () => {
    if (initRoute.chId) {
      pushRoute(initRoute.tab, initRoute.chId, true);
      openChapter(initRoute.chId, initRoute.tab, null, { fromHistory: true });
    } else if (initRoute.tab === "why") {
      // Keep clean standalone /Study/why/ URL in the address bar (ZERO #hashtags, separate from /Study/ home!)
      pushRoute("why", null, true);
      enterWhy({ fromInit: true });
    } else {
      pushRoute(initRoute.tab, null, true);
    }
    document.documentElement.classList.remove("pre-why");
  };
  initCinemaCacheGate(bootAfterCache);
  updateClock();
  setInterval(updateClock, 1000);
})();
