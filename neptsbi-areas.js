/* neptsBI – every area of the app in broad strokes (25 Dec 2026)
   Phone  = workflows (what do I need to do?)   →  #/area/<key>
   Desktop = detail (how are we doing, and why?) →  #/desk/<key>   (#/desk = leaders' overview)
   Figures for the new areas are DEMO FIGURES made in the page from a fixed seed, so they are the same every time.
   They move into Supabase when each area is built properly. Nothing here is real company data. */
(function () {
  "use strict";
  var esc = NB.esc, fmtNum = NB.fmtNum;

  /* ---------------- the map of the app ---------------- */
  var GROUPS = [
    ["fleet", "Fleet & bases"], ["patients", "Patients & journeys"], ["people", "People"],
    ["improve", "Improvement & governance"], ["other", "Other"]
  ];
  var AREAS = [
    { key: "fleet", group: "fleet", title: "Fleet", status: "live", live: "#/",
      phone: "My list, VOR, at risk, book MOT or service, log the result.",
      desk: "Fleet by region and base, % compliant, VOR, what's overdue.",
      needs: ["Desktop fleet grid", "Services log in the side panel", "Mark VOR for breakdowns, accidents and defects"] },
    { key: "equipment", group: "fleet", title: "Base equipment", status: "live", live: "#/?check=firstaid",
      phone: "Daily checks of defibs, extinguishers and first aid kits; swap or restock kits.",
      desk: "Registers, expiry dates and running at risk by base.",
      needs: ["Single-use stock expiry on vehicles", "Desktop registers"] },
    { key: "basechecks", group: "fleet", title: "Base safety checks", status: "new",
      phone: "Today's base checks: oxygen store, fire exits, clinical waste, toilets, CCTV, key cupboard, stretcher batteries.",
      desk: "Due and overdue by base, with history.",
      needs: ["Check list and how often for each base (rules table)", "Fire drills and alarm faults with a risk note"] },
    { key: "ipc", group: "fleet", title: "Cleaning & IPC", status: "part",
      phone: "Deep cleans due, this week's 2 van spot checks, monthly housekeeping and COSHH, uniform and hand hygiene checks.",
      desk: "IPC dashboard by base; audit schedule kept or missed.",
      needs: ["Audit schedule as rules (2 vans a week, monthly audits, weekly uniform checks)", "Audit forms on the phone", "Deep clean swab results from the cleaning contractor"] },
    { key: "problems", group: "fleet", title: "Vehicle problems", status: "live", live: "#/problems",
      phone: "Report a problem; see what's been reported on the van and who dealt with it.",
      desk: "All problems, owners and outcomes.",
      needs: ["Fold into the CI hub"] },
    { key: "journeys", group: "patients", title: "Journeys & KPIs", status: "part",
      phone: "Today's late and at-risk collections at my base.",
      desk: "Contract KPIs against 85%, why journeys were late or cancelled, own crews vs third parties and taxis.",
      needs: ["Full list of the 12 contract KPIs (only 4 known)", "Journeys table in Supabase", "Feed from the journey booking system"] },
    { key: "complaints", group: "patients", title: "Complaints & feedback", status: "part",
      phone: "Log a compliment, complaint or feedback; see what needs answering this week.",
      desk: "Patient and hospital-staff complaints, themes, answered in time.",
      needs: ["Complaints table in Supabase", "Link to the incident system"] },
    { key: "safeguarding", group: "patients", title: "Safeguarding", status: "part",
      phone: "Raise a concern – guided steps.",
      desk: "Referrals and themes by month; safeguarding training.",
      needs: ["Referral form", "Safeguarding lead's view"] },
    { key: "incidents", group: "patients", title: "Incidents", status: "part",
      phone: "Report an incident by voice; AI fills in the incident system's fields for you to check.",
      desk: "Incidents by harm, theme and base; patient safety notifications; duty of candour; learning.",
      needs: ["AI function (words in → incident fields out)", "Hand-off to the incident system"] },
    { key: "workforce", group: "people", title: "Workforce", status: "part",
      phone: "Today's staffing gaps at my base.",
      desk: "Staff needed vs available, sickness, other absence, starters and leavers, bank, overtime and agency.",
      needs: ["Staff and shifts in Supabase", "Rota feed"] },
    { key: "training", group: "people", title: "Training & people checks", status: "part",
      phone: "My training due; my team's overdue.",
      desk: "Compliance by course and base; DBS, appraisals, supervision.",
      needs: ["Courses and refresh cycles per person", "Fairness rule for newly assigned training", "DBS, appraisal and supervision dates"] },
    { key: "ci", group: "improve", title: "CI hub", status: "part", live: "#/problems",
      phone: "Report an issue; owners get a short list – \"did you do it?\".",
      desk: "Board, decision log, My Voice, escalations.",
      needs: ["Agree the slice 1 plan", "sql 17 (reports, issues, links)", "AI function to tag and match reports"] },
    { key: "governance", group: "improve", title: "Governance & action plan", status: "part",
      phone: "My actions from the inspection action plan.",
      desk: "Each finding → owner → due date → evidence; governance meeting decisions by date.",
      needs: ["Actions table in Supabase", "Evidence uploads", "Meeting log"] },
    { key: "pack", group: "improve", title: "Contract reporting pack", status: "part",
      phone: "Best on a desktop – headline numbers only here.",
      desk: "The monthly pack: every dashboard, rolling 15 months, processes and outcomes side by side.",
      needs: ["One report table (REPORTING.md)", "Export to PDF"] },
    { key: "mileage", group: "other", title: "Mileage, tyres & costs", status: "part", live: "#/",
      phone: "Tyre check (coming); mileage is on the home page.",
      desk: "Mileage trends, tyre life, costs.",
      needs: ["Tyres", "Costs"] },
    { key: "admin", group: "other", title: "Admin", status: "live",
      phone: "Switch user, pick a demo, reset the demo (⋮ menu).",
      desk: "Rules table and demo controls.",
      needs: ["Move the remaining hard-coded limits into the rules table"] }
  ];
  var BY_KEY = {}; AREAS.forEach(function (a) { BY_KEY[a.key] = a; });
  var STATUS = { live: ["Live", "ok"], part: ["Demo figures", "info"], new: ["Coming", "neutral"] };

  /* ---------------- demo figures ---------------- */
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function months(n) {               // the last n full months, oldest first
    var out = [], d = new Date(); d.setDate(1);
    for (var i = n; i >= 1; i--) {
      var x = new Date(d.getFullYear(), d.getMonth() - i, 1);
      out.push({ y: x.getFullYear(), m: x.getMonth(), label: MON[x.getMonth()] + " " + String(x.getFullYear()).slice(2) });
    }
    return out;
  }
  var KPIS = [
    { key: "dia", name: "Dialysis arrival", rule: "Arrive up to 30 min before the appointment", base: 71 },
    { key: "opa", name: "Outpatient arrival", rule: "Arrive up to 60 min before the appointment", base: 72 },
    { key: "dis", name: "Discharge collection", rule: "Collected within 120 min of being ready", base: 62 },
    { key: "opr", name: "Outpatient return", rule: "Collected within 45 min of the appointment ending", base: 58 }
  ];
  var TARGET = 85;
  var REASONS = [["staff", "Not enough crews"], ["hosp", "Hospital / patient not ready"], ["veh", "Vehicle off road"],
    ["plan", "Planning / booking"], ["traffic", "Traffic"], ["sub", "Third party late"]];
  var COURSES = [["First aid", 3], ["Basic life support", 1], ["Safeguarding L2", 3], ["Autism & learning disabilities", 3],
    ["Manual handling", 2], ["Fire safety", 2], ["Health & safety", 3], ["Infection prevention & control", 1],
    ["Dementia awareness", 3], ["Equality, diversity & inclusion", 3], ["Mental capacity & DoLS", 2],
    ["DNACPR / end of life", 3], ["Information governance", 1], ["Prevent", 3], ["Conflict resolution", 3]];
  var INC_THEMES = [["inj", "Injury / accident to patient"], ["veh", "Vehicles"], ["det", "Patient became unwell"],
    ["abuse", "Abuse towards staff"], ["control", "Control room issues"], ["disch", "Failed discharge"],
    ["staffinj", "Injury to staff"], ["public", "Stopped to help the public"], ["booking", "Wrong booking / information"], ["other", "Other"]];
  var COMP_THEMES = [["nonarr", "Non-arrival / cancelled"], ["lateout", "Late collection – going home"],
    ["latein", "Late collection – to hospital"], ["staff", "Staff behaviour"], ["aborted", "Aborted journey"], ["other", "Other"]];

  var cache = null;
  function build(c) {
    if (cache && cache.c === c) return cache;
    var M = months(15), byBase = {};
    var vans = {}; c.vehicles.forEach(function (v) { vans[v.base_id] = (vans[v.base_id] || 0) + 1; });
    c.bases.forEach(function (b) {
      var r = rng(1000 + b.id * 7919), n = vans[b.id] || 20;
      var skill = 0.94 + r() * 0.1, rows = [];
      var agencyStart = 0.1 + r() * 0.3;
      M.forEach(function (mo, i) {
        var season = [0.04, 0.0, 0.02, -0.01, 0.0, 0.01, 0.03, -0.03, 0.02, 0.03, 0.03, -0.04][mo.m];
        var journeys = Math.round(n * 126 * (1 + season) * (0.95 + r() * 0.1));
        var gap = 0.07 + r() * 0.05 + (i > 8 ? (i - 8) * 0.006 : 0) + ([6, 7].indexOf(mo.m) >= 0 ? 0.02 : 0);  // staff short
        var kpi = {};
        KPIS.forEach(function (k) { kpi[k.key] = Math.max(30, Math.min(96, k.base * skill - (gap - 0.1) * 150 + (r() - 0.5) * 6)); });
        var ontime = (kpi.dia * 0.32 + kpi.opa * 0.51 + kpi.dis * 0.17) / 100;
        var late = Math.round(journeys * (1 - ontime));
        var staffShare = 0.25 + gap * 1.6, rest = 1 - staffShare;
        var split = [staffShare, rest * 0.36, rest * 0.14, rest * 0.18, rest * 0.18, rest * 0.14];
        var reasons = {}; REASONS.forEach(function (x, j) { reasons[x[0]] = Math.round(late * split[j]); });
        var tpShare = 0.015 + r() * 0.01, taxiShare = 0.05 + r() * 0.02;
        var req = n * 2.08;
        var stSick = 1.3 + r() * 1.1, ltSick = 0.7 + r() * 0.8 + (i > 10 ? 0.6 : 0), abs = 9.8 + r() * 1.5 + ([6, 7].indexOf(mo.m) >= 0 ? 1.5 : 0);
        var staff = Math.round(req);
        var ipcReq = 9, ipcDone = Math.max(4, Math.min(11, Math.round(ipcReq - (n > 60 ? 2 : 0) + (r() - 0.5) * 4)));
        var unifReq = staff >= 40 ? 22 : 9;
        var inc = Math.round(journeys * 0.0021 * (0.7 + r() * 0.6));
        var incThemes = {}, wts = [0.24, 0.12 + (r() < 0.12 ? 0.3 : 0), 0.13, 0.08, 0.08, 0.07, 0.07, 0.07, 0.05, 0.09], tot = wts.reduce(function (a, b) { return a + b; }, 0);
        INC_THEMES.forEach(function (t, j) { incThemes[t[0]] = Math.round(inc * wts[j] / tot); });
        var pat = Math.round(journeys * 0.0017 * (0.6 + r() * 0.8)), prof = Math.round(journeys * 0.0027 * (0.7 + r() * 0.6));
        var cw = [0.55, 0.17, 0.09, 0.08, 0.04, 0.07], comp = {};
        COMP_THEMES.forEach(function (t, j) { comp[t[0]] = Math.round((pat + prof) * cw[j]); });
        var train = {}; COURSES.forEach(function (cr) { train[cr[0]] = Math.min(100, 93.5 + r() * 7); });
        rows.push({
          journeys: journeys, mix: { op: Math.round(journeys * 0.51), dia: Math.round(journeys * 0.32), dis: Math.round(journeys * 0.17) },
          kpi: kpi, late: late, reasons: reasons,
          prov: { htg: { j: Math.round(journeys * (1 - tpShare - taxiShare)), on: ontime * 100 },
                  tp: { j: Math.round(journeys * tpShare), on: ontime * 100 - 5 - r() * 6 },
                  taxi: { j: Math.round(journeys * taxiShare), on: Math.min(97, ontime * 100 + 9 + r() * 5) } },
          canc: { hosp: Math.round(journeys * (0.09 + r() * 0.03)), prov: Math.round(journeys * (0.02 + gap * 0.12)), pat: Math.round(journeys * 0.035) },
          wf: { req: req, act: req * (1 - gap), st: stSick, lt: ltSick, abs: abs, bank: 4 + r() * 2.5, ot: 6.8 + r() * 2.8,
                agency: agencyStart + i * 0.15 * (0.6 + r() * 0.8), starters: Math.round(r() * 3), leavers: Math.round(r() * 3.4) },
          ipc: { req: ipcReq, done: ipcDone, score: 95 + r() * 5, deep: Math.min(100, 91 + r() * 10), house: r() > 0.08, coshh: r() > 0.05,
                 unifReq: unifReq, unifDone: Math.round(unifReq * (0.8 + r() * 0.25)) },
          inc: { total: inc, harm: { nm: Math.round(inc * 0.07), nh: Math.round(inc * 0.55), lpsy: Math.round(inc * 0.15), lphy: inc - Math.round(inc * 0.07) - Math.round(inc * 0.55) - Math.round(inc * 0.15), mod: 0 },
                 psi: Math.round(inc * 0.15 * r() * 2), doc: Math.round(inc * 0.11), themes: incThemes, ftsu: r() < 0.06 ? 1 : 0 },
          sg: { adult: Math.round(journeys * 0.00045 * (0.4 + r() * 1.4)), child: r() < 0.05 ? 1 : 0 },
          comp: { pat: pat, prof: prof, enq: Math.round(pat * 0.6), compl: Math.round(r() * 3), themes: comp, inTime: r() < 0.08 ? 96 : 100 },
          train: train, staff: staff
        });
      });
      byBase[b.id] = rows;
    });
    cache = { c: c, M: M, byBase: byBase };
    return cache;
  }
  function basesIn(c, view) {
    var k = view.split(":")[0], id = +view.split(":")[1];
    return c.bases.filter(function (b) { return k === "b" ? b.id === id : k === "r" ? b.region_id === id : true; });
  }
  // Combine the bases in the view for month i: counts add up; percentages are weighted
  function agg(D, c, view, i) {
    var bs = basesIn(c, view), o = { journeys: 0, late: 0, kpi: {}, reasons: {}, prov: { htg: { j: 0, on: 0 }, tp: { j: 0, on: 0 }, taxi: { j: 0, on: 0 } },
      canc: { hosp: 0, prov: 0, pat: 0 }, wf: { req: 0, act: 0, st: 0, lt: 0, abs: 0, bank: 0, ot: 0, agency: 0, starters: 0, leavers: 0 },
      ipc: { req: 0, done: 0, score: 0, deep: 0, houseMiss: 0, coshhMiss: 0, unifReq: 0, unifDone: 0 },
      inc: { total: 0, harm: { nm: 0, nh: 0, lpsy: 0, lphy: 0, mod: 0 }, psi: 0, doc: 0, themes: {}, ftsu: 0 },
      sg: { adult: 0, child: 0 }, comp: { pat: 0, prof: 0, enq: 0, compl: 0, themes: {}, inTime: 0 }, train: {}, bases: bs.length };
    KPIS.forEach(function (k) { o.kpi[k.key] = 0; });
    bs.forEach(function (b) {
      var d = D.byBase[b.id][i]; if (!d) return;
      o.journeys += d.journeys; o.late += d.late;
      KPIS.forEach(function (k) { o.kpi[k.key] += d.kpi[k.key] * d.journeys; });
      REASONS.forEach(function (x) { o.reasons[x[0]] = (o.reasons[x[0]] || 0) + d.reasons[x[0]]; });
      ["htg", "tp", "taxi"].forEach(function (p) { o.prov[p].j += d.prov[p].j; o.prov[p].on += d.prov[p].on * d.prov[p].j; });
      ["hosp", "prov", "pat"].forEach(function (x) { o.canc[x] += d.canc[x]; });
      o.wf.req += d.wf.req; o.wf.act += d.wf.act; o.wf.starters += d.wf.starters; o.wf.leavers += d.wf.leavers;
      ["st", "lt", "abs", "bank", "ot", "agency"].forEach(function (x) { o.wf[x] += d.wf[x] * d.wf.req; });
      o.ipc.req += d.ipc.req; o.ipc.done += d.ipc.done; o.ipc.score += d.ipc.score; o.ipc.deep += d.ipc.deep;
      o.ipc.houseMiss += d.ipc.house ? 0 : 1; o.ipc.coshhMiss += d.ipc.coshh ? 0 : 1; o.ipc.unifReq += d.ipc.unifReq; o.ipc.unifDone += d.ipc.unifDone;
      o.inc.total += d.inc.total; o.inc.psi += d.inc.psi; o.inc.doc += d.inc.doc; o.inc.ftsu += d.inc.ftsu;
      Object.keys(d.inc.harm).forEach(function (h) { o.inc.harm[h] += d.inc.harm[h]; });
      INC_THEMES.forEach(function (t) { o.inc.themes[t[0]] = (o.inc.themes[t[0]] || 0) + d.inc.themes[t[0]]; });
      o.sg.adult += d.sg.adult; o.sg.child += d.sg.child;
      o.comp.pat += d.comp.pat; o.comp.prof += d.comp.prof; o.comp.enq += d.comp.enq; o.comp.compl += d.comp.compl; o.comp.inTime += d.comp.inTime;
      COMP_THEMES.forEach(function (t) { o.comp.themes[t[0]] = (o.comp.themes[t[0]] || 0) + d.comp.themes[t[0]]; });
      COURSES.forEach(function (cr) { o.train[cr[0]] = (o.train[cr[0]] || 0) + d.train[cr[0]] * d.staff; });
      o.staff = (o.staff || 0) + d.staff;
    });
    var J = o.journeys || 1, R = o.wf.req || 1, B = bs.length || 1;
    KPIS.forEach(function (k) { o.kpi[k.key] /= J; });
    ["htg", "tp", "taxi"].forEach(function (p) { o.prov[p].on = o.prov[p].j ? o.prov[p].on / o.prov[p].j : 0; });
    ["st", "lt", "abs", "bank", "ot", "agency"].forEach(function (x) { o.wf[x] /= R; });
    o.ipc.score /= B; o.ipc.deep /= B; o.comp.inTime /= B;
    COURSES.forEach(function (cr) { o.train[cr[0]] /= (o.staff || 1); });
    o.onTime = (o.kpi.dia * 0.32 + o.kpi.opa * 0.51 + o.kpi.dis * 0.17);
    o.gapPct = (1 - o.wf.act / R) * 100;
    o.trainAll = COURSES.reduce(function (a, cr) { return a + o.train[cr[0]]; }, 0) / COURSES.length;
    return o;
  }
  function series(D, c, view, fn) { return D.M.map(function (_, i) { return fn(agg(D, c, view, i)); }); }

  /* ---------------- small helpers ---------------- */
  function pct(v, dp) { return (Math.round(v * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0)).toFixed(dp || 0) + "%"; }
  function rag(v, bands) { bands = bands || [85, 95]; return v >= bands[1] ? "ok" : v >= bands[0] ? "warn" : "danger"; }
  function tile(value, label, tone, href, sub) {
    var tag = href ? "a" : "div";
    return "<" + tag + ' class="tile tile--' + (tone || "info") + '"' + (href ? ' href="' + href + '"' : "") + '><div class="tile__value">' + value +
      '</div><div class="tile__label">' + esc(label) + "</div>" + (sub ? '<div class="tile__sub">' + esc(sub) + "</div>" : "") + "</" + tag + ">";
  }
  function statusChip(a) { var s = STATUS[a.status]; return '<span class="badge badge--' + s[1] + '">' + s[0] + "</span>"; }
  function table(headers, rows, cls) {
    return '<div class="table-wrap"><table class="table ' + (cls || "") + '"><thead><tr>' +
      headers.map(function (h, i) { return "<th" + (i ? ' class="num"' : "") + ">" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (x, i) { return "<td" + (i ? ' class="num"' : "") + ">" + x + "</td>"; }).join("") + "</tr>"; }).join("") +
      "</tbody></table></div>";
  }
  function cell(v, tone) { return tone ? '<span class="nba-t nba-t--' + tone + '">' + v + "</span>" : v; }
  function needsList(a) { return '<ul class="item-list">' + a.needs.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>"; }
  function demoNote() { return '<p class="muted nba-note">Demo figures, made up in the page – nothing here is real.</p>'; }
  function viewSelect(ctx, view, path) {
    var opts = ctx.viewOptions(view);
    if (opts.length < 2) return "";
    return '<label class="nba-view"><span class="nba-view__label">Show </span><select data-nbaview="' + esc(path) + '">' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === view ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>";
  }
  function wireView(main, ctx) {
    var s = main.querySelector("[data-nbaview]");
    if (s) s.addEventListener("change", function () { location.hash = ctx.link(s.getAttribute("data-nbaview"), { view: s.value }); });
  }
  function isWide() { return window.matchMedia("(min-width: 900px)").matches; }

  /* ---------------- charts: simple SVG on the phone, Apache ECharts on the desktop ---------------- */
  var echartsLoading = null;
  function loadECharts() {
    if (window.echarts) return Promise.resolve(window.echarts);
    if (!echartsLoading) echartsLoading = new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js";
      s.onload = function () { ok(window.echarts); }; s.onerror = function () { echartsLoading = null; bad(new Error("charts")); };
      document.head.appendChild(s);
    });
    return echartsLoading;
  }
  function cssVar(n, f) { var v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; }
  var live = [];
  function disposeCharts() { live.forEach(function (ch) { try { ch.dispose(); } catch (e) { /* gone */ } }); live = []; }
  window.addEventListener("resize", function () { live.forEach(function (ch) { ch.resize(); }); });

  // spec: { type: "line" | "bar" | "stack", labels, series: [{ name, values }], target, fmt, max }
  function chartBox(id, spec, title, desc, tableRows, tableHead) {
    pending.push({ id: id, spec: spec });
    return '<section class="card chart-card nba-chart"><h3>' + esc(title) + "</h3>" + (desc ? '<p class="card__desc muted">' + esc(desc) + "</p>" : "") +
      '<div class="nba-chartbox" id="' + id + '"></div>' + (tableRows ? NB.chartTable(tableRows, tableHead) : "") + "</section>";
  }
  var pending = [];
  function drawCharts(main) {
    var list = pending; pending = [];
    if (!list.length) return;
    if (isWide()) {
      loadECharts().then(function (ec) { list.forEach(function (p) { var el = document.getElementById(p.id); if (el) drawEC(ec, el, p.spec); }); })
        .catch(function () { list.forEach(function (p) { var el = document.getElementById(p.id); if (el) drawSVG(el, p.spec); }); });
    } else list.forEach(function (p) { var el = document.getElementById(p.id); if (el) drawSVG(el, p.spec); });
  }
  function drawSVG(el, s) {
    var f = s.fmt || function (v) { return fmtNum(Math.round(v)); };
    if (s.type === "line") {
      var ser = s.series.map(function (x, i) { return { values: x.values, cmp: i > 0 }; });
      if (s.target != null) ser.push({ values: s.labels.map(function () { return s.target; }), cmp: true });
      var all = [].concat.apply([], ser.map(function (x) { return x.values; }));
      el.innerHTML = NB.lineChart(ser, { labels: s.labels, labelEvery: 3, fmt: f, min: s.min != null ? s.min : Math.floor(Math.min.apply(null, all) / 10) * 10,
        max: s.max != null ? s.max : Math.ceil(Math.max.apply(null, all) / 10) * 10,
        tips: s.labels.map(function (l, i) { return l + ": " + s.series.map(function (x) { return x.name + " " + f(x.values[i]); }).join(" · ") + (s.target != null ? " (target " + f(s.target) + ")" : ""); }),
        ariaLabel: s.title || "" }) + (s.series.length > 1 || s.target != null ? '<p class="muted nba-legend">' +
        s.series.map(function (x, i) { return (i ? "dashed: " : "solid: ") + esc(x.name); }).join(" · ") + (s.target != null ? " · dashed straight: target " + f(s.target) : "") + "</p>" : "");
    } else {
      var tot = s.labels.map(function (l, i) { return s.type === "bar" ? s.series[0].values[i] : s.series.reduce(function (a, x) { return a + x.values[i]; }, 0); });
      el.innerHTML = NB.barChart(s.labels.map(function (l, i) {
        return { label: l.split(" ")[0], value: tot[i], tip: l + ": " + s.series.map(function (x) { return x.name + " " + f(x.values[i]); }).join(" · ") };
      }), { labelEvery: 3 }) + (s.series.length > 1 ? '<p class="muted nba-legend">' + (s.type === "bar" ? esc(s.series[0].name) + " shown; tap a bar for the rest." : "Total shown; tap a bar for the split.") + "</p>" : "");
    }
  }
  function drawEC(ec, el, s) {
    var text = cssVar("--text", "#222"), muted = cssVar("--text-muted", "#667"), grid = cssVar("--border", "#ccc"),
        pal = [cssVar("--brand-text", "#0b4f6c"), "#e3893b", "#7b61c4", "#3fa38a", "#c9548a", "#8a9aa6"],
        danger = cssVar("--danger-text", "#b42318");
    var f = s.fmt || function (v) { return fmtNum(Math.round(v)); };
    var ch = ec.init(el, null, { renderer: "svg" }); live.push(ch);
    var opt = {
      color: pal, textStyle: { color: text, fontFamily: cssVar("--font", "system-ui") },
      tooltip: { trigger: "axis", valueFormatter: function (v) { return f(v); } },
      legend: { top: 0, type: "scroll", textStyle: { color: muted } },
      grid: { left: 48, right: 16, top: 40, bottom: 28 },
      xAxis: { type: "category", data: s.labels, axisLine: { lineStyle: { color: grid } }, axisLabel: { color: muted } },
      yAxis: { type: "value", min: s.min, max: s.max, splitLine: { lineStyle: { color: grid } }, axisLabel: { color: muted, formatter: function (v) { return f(v); } } },
      series: s.series.map(function (x, i) {
        var o = { name: x.name, type: s.type === "line" ? "line" : "bar", data: x.values.map(function (v) { return Math.round(v * 10) / 10; }),
          smooth: s.type === "line", symbolSize: 6, emphasis: { focus: "series" } };
        if (s.type === "stack") o.stack = "all";
        if (i === 0 && s.target != null) o.markLine = { symbol: "none", silent: true, lineStyle: { color: danger, type: "dashed" },
          label: { formatter: "Target " + f(s.target), color: danger, position: "insideEndTop" }, data: [{ yAxis: s.target }] };
        return o;
      })
    };
    ch.setOption(opt);
  }

  /* ---------------- phone pages (#/area/<key>) ---------------- */
  function dayRng(ctx, extra) { var d = new Date(); return rng(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate() + (extra || 0)); }
  function myBase(ctx, view) {
    var bs = basesIn(ctx.c, view);
    return bs.length === 1 ? bs[0] : null;
  }
  function phoneWorkflow(a, ctx, view, D) {
    var c = ctx.c, b = myBase(ctx, view), bs = basesIn(c, view), r = dayRng(ctx, b ? b.id : 0), last = agg(D, c, view, D.M.length - 1);
    var where = b ? b.name : ctx.viewName(view);
    function row(cols, tone) { return "<tr>" + cols.map(function (x, i) { return "<td" + (i === cols.length - 1 && tone ? ' class="nba-t--' + tone + '"' : "") + ">" + x + "</td>"; }).join("") + "</tr>"; }
    function list(head, rows) { return '<div class="ph-list"><table><thead><tr>' + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>"; }
    switch (a.key) {
      case "journeys": {
        var types = ["Discharge", "Outpatient return", "Dialysis", "Outpatient", "Discharge", "Dialysis return"], rows = [], made = [];
        for (var i = 0; i < 7; i++) {
          var h = 9 + Math.floor(r() * 9), mm = ["00", "15", "30", "45"][Math.floor(r() * 4)], x = r();
          var st = x < 0.35 ? ["Late " + (20 + Math.floor(r() * 70)) + " min – " + REASONS[Math.floor(r() * 3)][1].toLowerCase(), "danger"]
            : x < 0.55 ? ["At risk – no crew yet", "warn"] : ["On time", "ok"];
          made.push([h * 60 + +mm, row([h + ":" + mm, types[Math.floor(r() * types.length)], st[0]], st[1])]);
        }
        rows = made.sort(function (p, q) { return p[0] - q[0]; }).map(function (x) { return x[1]; });
        return '<h2 class="n2-sec">Today at ' + esc(where) + "</h2>" + list(["Due", "Journey", "Status"], rows) +
          '<p class="muted nba-note">Last month: ' + pct(last.onTime) + " on time against " + TARGET + "%.</p>";
      }
      case "workforce": {
        var shifts = [["Early", 0], ["Day", 1], ["Late", 2], ["Night", 0]], rows2 = shifts.map(function (s) {
          var need = Math.max(1, Math.round((b ? 1 : bs.length) * (2 + s[1] * 2 + r() * 2))), have = need - Math.floor(r() * (s[1] + 1.6));
          return row([s[0], need + " crews", have >= need ? "Covered" : (need - have) + " short"], have >= need ? "ok" : "danger");
        });
        return '<h2 class="n2-sec">Today at ' + esc(where) + "</h2>" + list(["Shift", "Needed", "Gap"], rows2) +
          '<p class="muted nba-note">Last month: ' + pct(last.gapPct, 1) + " of staff hours short; sickness " + pct(last.wf.st + last.wf.lt, 1) + ".</p>";
      }
      case "ipc": {
        var vansHere = c.vehicles.filter(function (v) { return bs.some(function (x) { return x.id === v.base_id; }); });
        var pick = []; for (var k = 0; k < 2 && vansHere.length; k++) pick.push(vansHere[Math.floor(r() * vansHere.length)]);
        var rows3 = pick.map(function (v, j) { return row(["Spot check", '<a href="#/van/' + esc(v.registration) + '">' + esc(v.registration) + "</a>", j ? "Due Friday" : "Due today"], j ? "" : "warn"); });
        rows3.push(row(["Housekeeping audit", "Base", "Due " + (25 + Math.floor(r() * 4)) + " of the month"], ""));
        rows3.push(row(["COSHH audit", "Base", "Done this month"], "ok"));
        rows3.push(row(["Uniform & hand hygiene", (last.staff || 0) >= 40 ? "5 staff a week" : "2 staff a week", Math.floor(r() * 3) + " done this week"], "warn"));
        return '<h2 class="n2-sec">This week at ' + esc(where) + "</h2>" + list(["Check", "What", "When"], rows3) +
          '<p class="muted nba-note">Deep cleans are on the home page (Deep clean check).</p>';
      }
      case "basechecks": {
        var items = ["Oxygen store locked and signed", "Fire exits clear", "Clinical waste bin collected", "Toilets and wash stations", "CCTV working", "Key cupboard", "Stretcher batteries charged"];
        return '<h2 class="n2-sec">Today at ' + esc(where) + "</h2>" + list(["Check", "Status"], items.map(function (t) {
          var x = r(); return row([t, x < 0.15 ? "Overdue" : x < 0.4 ? "Due today" : "Done"], x < 0.15 ? "danger" : x < 0.4 ? "warn" : "ok"); }));
      }
      case "training": {
        var names = []; for (var t = 0; t < 6; t++) names.push(["Driver " + String(1 + Math.floor(r() * 90)).padStart(3, "0"), COURSES[Math.floor(r() * COURSES.length)][0], Math.floor(r() * 40) - 10]);
        return '<h2 class="n2-sec">My team – due or overdue</h2>' + list(["Who", "Course", "Due"], names.map(function (n) {
          return row([n[0], esc(n[1]), n[2] < 0 ? -n[2] + " days overdue" : "in " + n[2] + " days"], n[2] < 0 ? "danger" : "warn"); })) +
          '<p class="muted nba-note">Last month: ' + pct(last.trainAll) + " of training up to date.</p>";
      }
      case "incidents":
        return '<h2 class="n2-sec">Report</h2><p><button class="btn btn--primary" type="button" disabled>Report an incident (coming)</button></p>' +
          '<p class="muted">Say what happened; the AI fills in the incident form for you to check, then it goes to the incident system.</p>' +
          '<p class="muted nba-note">Last month: ' + last.inc.total + " incidents, " + last.inc.harm.mod + " moderate harm or worse.</p>";
      case "safeguarding":
        return '<h2 class="n2-sec">Raise a concern</h2><p><button class="btn btn--primary" type="button" disabled>Raise a concern (coming)</button></p>' +
          '<p class="muted">Guided steps: is anyone in danger now → what you saw → who you told → reference number.</p>';
      case "complaints":
        return '<h2 class="n2-sec">Log feedback</h2><p><button class="btn btn--primary" type="button" disabled>Compliment, complaint or feedback (coming)</button></p>' +
          '<p class="muted nba-note">Last month: ' + (last.comp.pat + last.comp.prof) + " complaints (" + last.comp.prof + " from hospital staff); top theme non-arrival or cancelled.</p>";
      case "ci":
        return '<h2 class="n2-sec">Report an issue</h2><p><a class="btn btn--primary" href="#/problems">Vehicle problems (live)</a></p>' +
          '<p class="muted">Next: any issue – kit, base, process, ideas – with one owner and a published decision.</p>';
      case "governance": {
        var acts = actions(ctx).slice(0, 5);
        return '<h2 class="n2-sec">Open actions</h2>' + list(["Action", "Owner", "Due"], acts.map(function (x) {
          return row([esc(x.action), esc(x.owner), x.days < 0 ? -x.days + " days late" : "in " + x.days + " days"], x.days < 0 ? "danger" : x.days < 14 ? "warn" : ""); }));
      }
      case "pack":
        return '<div class="tiles">' + tile(pct(last.onTime), "On time (last month)", rag(last.onTime)) + tile(pct(last.gapPct, 1), "Staff hours short", last.gapPct > 10 ? "danger" : "warn") + "</div>" +
          '<p class="muted">The full pack is on the desktop view.</p>';
      default:
        return a.live ? '<p><a class="btn btn--primary" href="' + a.live + '">Open ' + esc(a.title) + "</a></p>" : "";
    }
  }
  function renderArea(main, key, q, ctx) {
    var a = BY_KEY[key];
    if (!a) { main.innerHTML = '<div class="n2-wrap"><a class="back-link" href="#/">Home</a><div class="empty">Not found.</div></div>'; return; }
    var view = ctx.allowedView(q.get("view")), D = build(ctx.c);
    main.innerHTML = '<div class="n2-wrap nba">' +
      '<div class="nba-head"><h1 class="page-title">' + esc(a.title) + "</h1>" + statusChip(a) + "</div>" +
      (a.key === "admin" || a.key === "fleet" || a.key === "equipment" || a.key === "problems" || a.key === "mileage" ? "" : viewSelect(ctx, view, "area/" + a.key)) +
      '<p class="nba-lead">' + esc(a.phone) + "</p>" +
      phoneWorkflow(a, ctx, view, D) +
      '<h2 class="n2-sec">Details</h2><p class="muted">' + esc(a.desk) + '</p><p><a class="btn" href="' + ctx.link("desk/" + a.key, { view: view }) + '">Open the desktop view</a></p>' +
      '<details class="nba-needs"><summary>What this area still needs</summary>' + needsList(a) + "</details>" +
      (a.status === "live" ? "" : demoNote()) + "</div>";
    wireView(main, ctx);
  }

  /* ---------------- desktop pages (#/desk/<key>) ---------------- */
  function actions(ctx) {
    var base = [["MOT and service records for every base in one place", "Fleet manager", -12, "Done", 3],
      ["Daily vehicle and equipment check evidence for every base", "Base managers", 9, "In progress", 1],
      ["Single-use stock expiry checks on vehicles", "Base managers", 21, "In progress", 0],
      ["Oxygen stored to guidance at every base", "Base managers", -4, "In progress", 1],
      ["Fire alarm faults risk-assessed; drills logged", "Health & safety lead", 30, "Not started", 0],
      ["Incident themes reviewed monthly with local actions", "Quality lead", 14, "In progress", 2],
      ["Governance meeting minutes kept for every meeting", "Head of operations", 7, "In progress", 4],
      ["KPI improvement plan agreed with the commissioner", "Contract manager", -20, "Not started", 0],
      ["Management training for newly promoted managers", "HR lead", 60, "Not started", 0],
      ["Speaking-up routes promoted; focus groups re-run", "Freedom to speak up guardian", 45, "Not started", 0],
      ["Clinical supervision for frontline staff", "Clinical lead", 90, "Not started", 0],
      ["Quality monitoring evidence pack each month", "Quality lead", 3, "In progress", 1]];
    return base.map(function (x) { return { action: x[0], owner: x[1], days: x[2], status: x[3], evidence: x[4] }; })
      .filter(function (x) { return x.status !== "Done"; }).sort(function (p, q) { return p.days - q.days; })
      .concat(base.filter(function (x) { return x[3] === "Done"; }).map(function (x) { return { action: x[0], owner: x[1], days: x[2], status: x[3], evidence: x[4] }; }));
  }
  function deskShell(ctx, a, view, inner, key) {
    return '<div class="nba nba-desk">' +
      '<div class="nba-deskhead"><div>' + (a ? '<a class="back-link" href="' + ctx.link("desk", { view: view }) + '">Leaders\' overview</a>' : "") +
      '<h1 class="page-title">' + esc(a ? a.title : "Leaders' overview") + "</h1></div>" + viewSelect(ctx, view, key) + "</div>" + inner +
      (a && a.status !== "live" ? demoNote() : "") + "</div>";
  }
  function renderDesk(main, key, q, ctx) {
    disposeCharts(); pending = [];
    var c = ctx.c, view = ctx.allowedView(q.get("view")), D = build(c), M = D.M, L = M.map(function (x) { return x.label; });
    var n = M.length, last = agg(D, c, view, n - 1), prev = agg(D, c, view, n - 2);
    var a = BY_KEY[key], html = "";
    var last6 = M.slice(-6).map(function (x) { return x.label; });
    function six(fn) { return M.slice(-6).map(function (_, j) { return fn(agg(D, c, view, n - 6 + j)); }); }
    var arrow = function (now, before, goodUp) { var d = now - before; if (Math.abs(d) < 0.05) return "no change"; return (d > 0 ? "▲ " : "▼ ") + Math.abs(d).toFixed(1) + (goodUp === null ? "" : (d > 0) === goodUp ? " better" : " worse"); };

    if (!key) {           // overview: one card per area with its headline
      var f = ctx.fleet(view);
      var head = {
        fleet: [f.vor + " VOR", f.overdue ? "danger" : "ok", f.overdue + " checks overdue across " + f.vans + " vans"],
        equipment: [f.atRisk + " at risk", f.atRisk ? "warn" : "ok", "Defibs, extinguishers, first aid kits"],
        journeys: [pct(last.onTime), rag(last.onTime), "On time last month (target " + TARGET + "%)"],
        workforce: [pct(last.gapPct, 1), last.gapPct > 10 ? "danger" : "warn", "Staff hours short last month"],
        ipc: [last.ipc.done + " / " + last.ipc.req, last.ipc.done >= last.ipc.req ? "ok" : "warn", "Van spot checks done / required"],
        incidents: [String(last.inc.total), "info", "Incidents last month"],
        complaints: [String(last.comp.pat + last.comp.prof), "info", "Complaints last month"],
        safeguarding: [String(last.sg.adult + last.sg.child), "info", "Safeguarding referrals last month"],
        training: [pct(last.trainAll), rag(last.trainAll, [91, 92]), "Training up to date"],
        governance: [String(actions(ctx).filter(function (x) { return x.status !== "Done" && x.days < 0; }).length), "danger", "Actions overdue"],
        problems: [String(f.problems), f.problems ? "warn" : "ok", "Open vehicle problems"]
      };
      html = '<p class="nba-lead">Every area at a glance. Click a card for the detail.</p>';
      GROUPS.forEach(function (g) {
        var as = AREAS.filter(function (x) { return x.group === g[0] && x.key !== "admin"; });
        if (!as.length) return;
        html += '<h2 class="n2-sec">' + esc(g[1]) + '</h2><div class="nba-cards">' + as.map(function (x) {
          var h = head[x.key];
          return '<a class="nba-card" href="' + ctx.link("desk/" + x.key, { view: view }) + '"><div class="nba-card__top"><strong>' + esc(x.title) + "</strong>" + statusChip(x) + "</div>" +
            (h ? '<div class="nba-card__big nba-t--' + h[1] + '">' + esc(h[0]) + '</div><div class="muted">' + esc(h[2]) + "</div>" : '<div class="muted">' + esc(x.desk) + "</div>") + "</a>";
        }).join("") + "</div>";
      });
      main.innerHTML = deskShell(ctx, null, view, html, "desk");
      wireView(main, ctx); drawCharts(main); return;
    }
    if (!a) { main.innerHTML = '<div class="empty">Not found.</div>'; return; }

    switch (key) {
      case "journeys": {
        html += '<div class="tiles">' + KPIS.map(function (k) {
          return tile(pct(last.kpi[k.key]), k.name, rag(last.kpi[k.key]), null, arrow(last.kpi[k.key], prev.kpi[k.key], true) + " on last month");
        }).join("") + tile(fmtNum(last.journeys), "Journeys last month", "info") + "</div>";
        html += '<div class="nba-grid">' +
          chartBox("c1", { type: "line", labels: L, series: [{ name: "On time (all)", values: series(D, c, view, function (o) { return o.onTime; }) }], target: TARGET, fmt: function (v) { return Math.round(v) + "%"; }, min: 30, max: 100 },
            "On time against the " + TARGET + "% target", "Rolling 15 months. The dashed line is the target.") +
          chartBox("c2", { type: "stack", labels: L, series: REASONS.map(function (x) { return { name: x[1], values: series(D, c, view, function (o) { return o.reasons[x[0]]; }) }; }) },
            "Why journeys were late", "Late journeys by reason. Staffing grows when crews are short.") +
          "</div>";
        html += '<h2 class="n2-sec">The KPIs</h2>' + table(["KPI"].concat(last6), KPIS.map(function (k) {
          return ["<strong>" + esc(k.name) + '</strong><div class="muted nba-rule">' + esc(k.rule) + "</div>"].concat(six(function (o) { return cell(pct(o.kpi[k.key]), rag(o.kpi[k.key])); }));
        }).concat([5, 6, 7, 8, 9, 10, 11, 12].map(function (i) { return ['<span class="muted">KPI ' + i + ' – waiting for the contract list</span>'].concat(last6.map(function () { return '<span class="muted">–</span>'; })); })), "nba-wide");
        html += '<h2 class="n2-sec">Who did the journeys (last month)</h2>' + table(["Provider", "Journeys", "Share", "On time"], [["Own crews", "htg"], ["Third parties", "tp"], ["Taxis", "taxi"]].map(function (p) {
          var x = last.prov[p[1]]; return [p[0], fmtNum(x.j), pct(x.j / last.journeys * 100, 1), cell(pct(x.on), rag(x.on))]; }));
        html += '<h2 class="n2-sec">Cancelled (last month)</h2>' + table(["Cancelled by", "Journeys"], [["Hospital (appointment cancelled)", fmtNum(last.canc.hosp)], ["Us (no crew / vehicle)", cell(fmtNum(last.canc.prov), "danger")], ["Patient", fmtNum(last.canc.pat)]]);
        html += '<h2 class="n2-sec">By base (last month)</h2>' + table(["Base", "Journeys"].concat(KPIS.map(function (k) { return k.name; })), basesIn(c, view).map(function (b) {
          var o = agg(D, c, "b:" + b.id, n - 1); return [esc(b.name), fmtNum(o.journeys)].concat(KPIS.map(function (k) { return cell(pct(o.kpi[k.key]), rag(o.kpi[k.key])); }));
        }), "nba-wide");
        break;
      }
      case "workforce": {
        html += '<div class="tiles">' + tile(fmtNum(Math.round(last.wf.req)), "Staff needed (WTE)", "info") + tile(fmtNum(Math.round(last.wf.act)), "Staff available (WTE)", "info") +
          tile(pct(last.gapPct, 1), "Short", last.gapPct > 10 ? "danger" : "warn", null, arrow(last.gapPct, prev.gapPct, false)) +
          tile(pct(last.wf.st + last.wf.lt, 1), "Sickness", last.wf.st + last.wf.lt > 4 ? "danger" : "ok", null, "Target under 4%") +
          tile(pct(last.wf.agency, 1), "Agency hours", last.wf.agency > 1.5 ? "warn" : "ok") + "</div>";
        html += '<div class="nba-grid">' +
          chartBox("w1", { type: "line", labels: L, series: [{ name: "Staff hours short %", values: series(D, c, view, function (o) { return o.gapPct; }) }, { name: "Sickness + other absence %", values: series(D, c, view, function (o) { return o.wf.st + o.wf.lt + o.wf.abs; }) }], fmt: function (v) { return v.toFixed(0) + "%"; } },
            "Short-staffed and absence", "When the gap grows, on-time falls – compare with Journeys & KPIs.") +
          chartBox("w2", { type: "stack", labels: L, series: [{ name: "Bank", values: series(D, c, view, function (o) { return o.wf.bank; }) }, { name: "Overtime", values: series(D, c, view, function (o) { return o.wf.ot; }) }, { name: "Agency", values: series(D, c, view, function (o) { return o.wf.agency; }) }], fmt: function (v) { return v.toFixed(1) + "%"; } },
            "How the gap is filled", "Bank, overtime and agency as % of hours.") + "</div>";
        html += table(["Measure"].concat(last6), [
          ["Needed (WTE)"].concat(six(function (o) { return fmtNum(Math.round(o.wf.req)); })),
          ["Available (WTE)"].concat(six(function (o) { return fmtNum(Math.round(o.wf.act)); })),
          ["Short %"].concat(six(function (o) { return cell(pct(o.gapPct, 1), o.gapPct > 10 ? "danger" : "warn"); })),
          ["Short-term sickness %"].concat(six(function (o) { return pct(o.wf.st, 1); })),
          ["Long-term sickness %"].concat(six(function (o) { return pct(o.wf.lt, 1); })),
          ["Other absence % (leave, training)"].concat(six(function (o) { return pct(o.wf.abs, 1); })),
          ["Starters"].concat(six(function (o) { return o.wf.starters; })),
          ["Leavers"].concat(six(function (o) { return cell(o.wf.leavers, o.wf.leavers > o.wf.starters ? "danger" : ""); }))], "nba-wide");
        break;
      }
      case "ipc": {
        html += '<div class="tiles">' + tile(last.ipc.done + " / " + last.ipc.req, "Van spot checks done / required", last.ipc.done >= last.ipc.req ? "ok" : "warn", null, "Policy: 2 vans a week per base") +
          tile(pct(last.ipc.score), "Average spot check score", rag(last.ipc.score), null, "Target 95%; under 85% needs a note") +
          tile(pct(last.ipc.deep), "Deep cleans in time", rag(last.ipc.deep), null, "Every 12 weeks") +
          tile(last.ipc.unifDone + " / " + last.ipc.unifReq, "Uniform & hand hygiene checks", last.ipc.unifDone >= last.ipc.unifReq ? "ok" : "warn") + "</div>";
        html += '<div class="nba-grid">' + chartBox("i1", { type: "bar", labels: L, series: [{ name: "Spot checks done", values: series(D, c, view, function (o) { return o.ipc.done; }) }, { name: "Required", values: series(D, c, view, function (o) { return o.ipc.req; }) }] },
          "Spot checks done vs required", "The schedule kept or missed – what the scores alone don't show.") +
          chartBox("i2", { type: "line", labels: L, series: [{ name: "Deep cleans in time %", values: series(D, c, view, function (o) { return o.ipc.deep; }) }], target: 95, fmt: function (v) { return Math.round(v) + "%"; }, min: 80, max: 100 }, "Deep cleans in time", "") + "</div>";
        html += '<h2 class="n2-sec">By base (last month)</h2>' + table(["Base", "Vans", "Spot checks", "Score", "Deep cleans", "Housekeeping", "COSHH"], basesIn(c, view).map(function (b) {
          var d = D.byBase[b.id][n - 1], vans = c.vehicles.filter(function (v) { return v.base_id === b.id; }).length;
          return [esc(b.name), vans, cell(d.ipc.done + " / " + d.ipc.req, d.ipc.done >= d.ipc.req ? "ok" : "warn"), cell(pct(d.ipc.score), rag(d.ipc.score)), cell(pct(d.ipc.deep), rag(d.ipc.deep)),
            cell(d.ipc.house ? "Done" : "Missed", d.ipc.house ? "ok" : "danger"), cell(d.ipc.coshh ? "Done" : "Missed", d.ipc.coshh ? "ok" : "danger")];
        }), "nba-wide");
        break;
      }
      case "incidents": {
        html += '<div class="tiles">' + tile(String(last.inc.total), "Incidents last month", "info") + tile(String(last.inc.harm.mod), "Moderate harm or worse", last.inc.harm.mod ? "danger" : "ok") +
          tile(String(last.inc.psi), "Patient safety notifications", "info") + tile(String(last.inc.doc), "Duty of candour", "info") + tile(String(last.inc.ftsu), "Speak-up reports", last.inc.ftsu ? "info" : "warn", null, "Zero isn't always good news") + "</div>";
        html += '<div class="nba-grid">' + chartBox("n1", { type: "stack", labels: L, series: [["nm", "Near miss"], ["nh", "No harm"], ["lpsy", "Low – psychological"], ["lphy", "Low – physical"], ["mod", "Moderate+"]].map(function (h) { return { name: h[1], values: series(D, c, view, function (o) { return o.inc.harm[h[0]]; }) }; }) },
          "Incidents by harm", "") +
          chartBox("n2", { type: "stack", labels: L, series: INC_THEMES.map(function (t) { return { name: t[1], values: series(D, c, view, function (o) { return o.inc.themes[t[0]]; }) }; }) }, "Incidents by theme", "Repeating themes should turn into CI hub actions.") + "</div>";
        break;
      }
      case "complaints": {
        html += '<div class="tiles">' + tile(String(last.comp.pat), "Patient complaints", "info") + tile(String(last.comp.prof), "From hospital staff", "info") +
          tile(pct(last.comp.inTime), "Answered in time", rag(last.comp.inTime)) + tile(pct((last.comp.pat + last.comp.prof) / last.journeys * 100, 2), "Complaints per journey", "info") + "</div>";
        html += '<div class="nba-grid">' + chartBox("p1", { type: "stack", labels: L, series: COMP_THEMES.map(function (t) { return { name: t[1], values: series(D, c, view, function (o) { return o.comp.themes[t[0]]; }) }; }) },
          "Complaints by theme", "Non-arrival and late collection – the same story as the KPIs.") +
          chartBox("p2", { type: "line", labels: L, series: [{ name: "Patients", values: series(D, c, view, function (o) { return o.comp.pat; }) }, { name: "Hospital staff", values: series(D, c, view, function (o) { return o.comp.prof; }) }] }, "Complaints by who raised them", "") + "</div>";
        break;
      }
      case "safeguarding": {
        html += '<div class="tiles">' + tile(String(last.sg.adult), "Adult referrals last month", "info") + tile(String(last.sg.child), "Children's referrals", "info") +
          tile(pct(last.train["Safeguarding L2"]), "Safeguarding training", rag(last.train["Safeguarding L2"], [91, 92])) + "</div>";
        html += '<div class="nba-grid">' + chartBox("s1", { type: "bar", labels: L, series: [{ name: "Adult", values: series(D, c, view, function (o) { return o.sg.adult; }) }, { name: "Children", values: series(D, c, view, function (o) { return o.sg.child; }) }] }, "Referrals by month", "") + "</div>";
        break;
      }
      case "training": {
        html += '<div class="tiles">' + tile(pct(last.trainAll), "Training up to date", rag(last.trainAll, [91, 92]), null, "Green over 92%") +
          tile(String(COURSES.filter(function (cr) { return last.train[cr[0]] < 92; }).length), "Courses under 92%", "warn") + "</div>";
        html += table(["Course", "Refresh every"].concat(last6), COURSES.map(function (cr) {
          return [esc(cr[0]), cr[1] + (cr[1] === 1 ? " year" : " years")].concat(six(function (o) { return cell(pct(o.train[cr[0]]), rag(o.train[cr[0]], [91, 92])); }));
        }), "nba-wide");
        html += '<p class="muted">Next: each person\'s courses and due dates, DBS, appraisals and supervision – so a % can be tapped down to the names.</p>';
        break;
      }
      case "governance": {
        var acts = actions(ctx);
        html += '<div class="tiles">' + tile(String(acts.filter(function (x) { return x.status !== "Done"; }).length), "Open actions", "info") +
          tile(String(acts.filter(function (x) { return x.status !== "Done" && x.days < 0; }).length), "Overdue", "danger") +
          tile(String(acts.filter(function (x) { return x.status !== "Done" && !x.evidence; }).length), "No evidence yet", "warn") + "</div>";
        html += '<h2 class="n2-sec">Inspection action plan</h2>' + table(["Action", "Owner", "Due", "Status", "Evidence"], acts.map(function (x) {
          return [esc(x.action), esc(x.owner), x.status === "Done" ? "–" : cell(x.days < 0 ? -x.days + " days late" : "in " + x.days + " days", x.days < 0 ? "danger" : x.days < 14 ? "warn" : ""),
            cell(x.status, x.status === "Done" ? "ok" : x.status === "Not started" ? "danger" : "warn"), x.evidence ? x.evidence + " files" : cell("None", "warn")];
        }), "nba-wide");
        html += '<p class="muted">Next: governance meetings by date with decisions and owners, so 12 months of minutes can be shown in one click.</p>';
        break;
      }
      case "pack": {
        var rowsP = [
          ["<strong>Outcomes</strong>"].concat(last6.map(function () { return ""; })),
          ["On time (all journeys)"].concat(six(function (o) { return cell(pct(o.onTime), rag(o.onTime)); })),
          ["Cancelled by us"].concat(six(function (o) { return fmtNum(o.canc.prov); })),
          ["Complaints"].concat(six(function (o) { return o.comp.pat + o.comp.prof; })),
          ["Incidents"].concat(six(function (o) { return o.inc.total; })),
          ["<strong>Processes</strong>"].concat(last6.map(function () { return ""; })),
          ["Training up to date"].concat(six(function (o) { return cell(pct(o.trainAll), rag(o.trainAll, [91, 92])); })),
          ["Van spot checks done / required"].concat(six(function (o) { return cell(o.ipc.done + "/" + o.ipc.req, o.ipc.done >= o.ipc.req ? "ok" : "warn"); })),
          ["Complaints answered in time"].concat(six(function (o) { return cell(pct(o.comp.inTime), rag(o.comp.inTime)); })),
          ["<strong>People</strong>"].concat(last6.map(function () { return ""; })),
          ["Staff hours short"].concat(six(function (o) { return cell(pct(o.gapPct, 1), o.gapPct > 10 ? "danger" : "warn"); })),
          ["Sickness"].concat(six(function (o) { return pct(o.wf.st + o.wf.lt, 1); })),
          ["Agency hours"].concat(six(function (o) { return pct(o.wf.agency, 1); }))];
        html += '<p class="nba-lead">One page for the monthly contract meeting: outcomes first, then processes, then people. Process measures can all be green while patients wait – this puts both side by side.</p>' +
          table(["Measure"].concat(last6), rowsP, "nba-wide") +
          '<p class="muted">Each line opens its own page from the overview. Next: rolling 15 months, export to PDF.</p>';
        break;
      }
      case "fleet": {
        var f2 = ctx.fleet(view);
        html += '<div class="tiles">' + tile(String(f2.vans), "Vans", "info") + tile(String(f2.vor), "VOR", f2.vor ? "danger" : "ok", "#/vor") +
          tile(String(f2.overdue), "Checks overdue", f2.overdue ? "danger" : "ok", "#/mylist") + tile(String(f2.atRisk), "Running at risk", f2.atRisk ? "warn" : "ok", "#/atrisk") + "</div>";
        html += table(["Base", "Vans", "VOR", "Pending", "Overdue"], f2.byBase.map(function (b) {
          return [esc(b.name), b.vans, cell(b.vor, b.vor ? "danger" : "ok"), b.soon, cell(b.overdue, b.overdue ? "danger" : "ok")];
        }), "nba-wide") + '<p class="muted">Tap through to the phone lists for now; the full desktop fleet grid comes next.</p>';
        break;
      }
      default:
        html += '<p class="nba-lead">' + esc(a.desk) + "</p>" + (a.live ? '<p><a class="btn btn--primary" href="' + a.live + '">Open the live screens</a></p>' : "") +
          '<h2 class="n2-sec">What this area still needs</h2>' + needsList(a);
    }
    main.innerHTML = deskShell(ctx, a, view, html, "desk/" + key);
    wireView(main, ctx); drawCharts(main);
  }


  /* ---------------- overdue items for the demo areas (training, cleaning audits, base checks, actions) ----------------
     Item-level demo records to go with the made-up figures. Same every week; they move to Supabase with each area.
     owner = whoever acts next. plan = a demo starting plan (some kept, some missed) – a saved plan replaces it. */
  var CRITICAL = { "Basic life support": 1, "Manual handling": 1, "Driving licence check": 1, "DBS check": 1 };
  var REASON_TYPES = ["Operational pressure", "Not enough staff", "Waiting on garage / supplier", "Waiting on another team",
    "Vehicle not available", "Person not available", "Other"];
  function isoAdd(days) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); }
  function overdueDemo(c, view) {
    var out = [], wk = Math.floor(Date.now() / (7 * 864e5));
    var vans = {}; c.vehicles.forEach(function (v) { vans[v.base_id] = (vans[v.base_id] || 0) + 1; });
    function plan(r, late) {
      var x = r();
      if (x < 0.38) return { reason_type: REASON_TYPES[Math.floor(r() * 3)], next_step: "Booked in", plan_date: isoAdd(1 + Math.floor(r() * 5)), misses: 0, demo: true };
      if (x < 0.52 && late > 3) return { reason_type: REASON_TYPES[Math.floor(r() * 2)], next_step: "Rearranged", plan_date: isoAdd(-1 - Math.floor(r() * 2)), misses: 1, demo: true };
      if (x < 0.58 && late > 8) return { reason_type: "Operational pressure", next_step: "Rearranged again", plan_date: isoAdd(-1), misses: 2, demo: true };
      return null;
    }
    basesIn(c, view).forEach(function (b) {
      var r = rng(b.id * 977 + wk), staff = Math.round((vans[b.id] || 20) * 2.08), n;
      // Training: whoever acts next – training team books, base manager releases, the person does online modules
      var courses = COURSES.map(function (x) { return x[0]; }).concat(["Driving licence check", "DBS check"]);
      n = Math.max(1, Math.round(staff * 0.035));
      for (var i = 0; i < n; i++) {
        var course = courses[Math.floor(r() * courses.length)], late = 1 + Math.floor(r() * 20), who = "Driver " + String(b.id * 100 + Math.floor(r() * 90) + 1).padStart(3, "0");
        var online = /governance|Prevent|Equality|Dementia|Autism|Health & safety|Information/.test(course), x = r();
        var owner = online ? "The person" : x < 0.5 ? "Training team" : "Base manager";
        var step = online ? "Online module" : owner === "Training team" ? "Book a course place" : "Release from the rota for the course";
        out.push({ key: "training:" + who + ":" + course, area: "training", base_id: b.id, what: course + " – " + who, sub: step,
          late: late, owner: owner, offRoad: !!CRITICAL[course], plan: plan(r, late), href: "#/area/training" });
      }
      // Cleaning & IPC: 2 van spot checks a week, weekly uniform & hand hygiene checks, monthly audits
      var missedSpot = Math.floor(r() * 2.2);
      if (missedSpot) out.push({ key: "ipc:spot:" + b.id + ":" + wk, area: "ipc", base_id: b.id, what: "Van spot checks – " + missedSpot + " of 2 missed last week",
        sub: "Policy: 2 vans a week", late: 1 + Math.floor(r() * 4), owner: "Base manager", plan: plan(r, 3), href: "#/area/ipc" });
      var unifReq = staff >= 40 ? 5 : 2, unifMiss = Math.floor(r() * (unifReq + 1));
      if (unifMiss) out.push({ key: "ipc:uniform:" + b.id + ":" + wk, area: "ipc", base_id: b.id, what: "Uniform & hand hygiene – " + unifMiss + " of " + unifReq + " staff checks missed",
        sub: "Last week", late: 1 + Math.floor(r() * 4), owner: "Base manager", plan: plan(r, 3), href: "#/area/ipc" });
      if (r() < 0.35) out.push({ key: "ipc:housekeeping:" + b.id + ":" + wk, area: "ipc", base_id: b.id, what: "Monthly housekeeping audit", sub: "Not done last month",
        late: 2 + Math.floor(r() * 10), owner: "Base manager", plan: plan(r, 6), href: "#/area/ipc" });
      // Base safety checks
      ["Fire drill", "Oxygen store check", "Clinical waste collection", "CCTV check"].forEach(function (t) {
        if (r() < 0.22) out.push({ key: "base:" + t + ":" + b.id + ":" + wk, area: "basechecks", base_id: b.id, what: t, sub: "Base check",
          late: 1 + Math.floor(r() * 12), owner: "Base manager", plan: plan(r, 6), href: "#/area/basechecks" });
      });
    });
    // Action plan items are company-wide: only on the whole-company view
    if (view === "all") actions().filter(function (x) { return x.status !== "Done" && x.days < 0; }).forEach(function (x, i) {
      var r = rng(5000 + i + wk);
      out.push({ key: "action:" + x.action, area: "governance", base_id: null, what: x.action, sub: "Action plan", late: -x.days, owner: x.owner, plan: plan(r, -x.days), href: "#/desk/governance" });
    });
    return out;
  }

  /* ---------------- menu ---------------- */
  function drawerHtml(cur, item) {
    var live = { fleet: 1, equipment: 1, problems: 1, admin: 1, mileage: 1 };
    return '<div class="drawer__label">Leaders</div>' + item("#/desk", "Leaders' overview (desktop)", "", cur === "desk") +
      GROUPS.filter(function (g) { return g[0] !== "fleet" && g[0] !== "other"; }).map(function (g) {
        return '<div class="drawer__label">' + esc(g[1]) + "</div>" + AREAS.filter(function (a) { return a.group === g[0] && !live[a.key]; }).map(function (a) {
          return item("#/area/" + a.key, esc(a.title), a.status === "new" ? '<span class="drawer__soon">soon</span>' : "", cur === "area/" + a.key);
        }).join("");
      }).join("") +
      '<div class="drawer__label">Bases</div>' + item("#/area/basechecks", "Base safety checks", '<span class="drawer__soon">soon</span>', cur === "area/basechecks") +
      item("#/area/ipc", "Cleaning & IPC", "", cur === "area/ipc");
  }

  window.NBA = { areas: AREAS, renderArea: renderArea, renderDesk: renderDesk, drawerHtml: drawerHtml, disposeCharts: disposeCharts,
    overdueDemo: overdueDemo, reasonTypes: REASON_TYPES, areaTitle: function (k) { return BY_KEY[k] ? BY_KEY[k].title : k; } };
})();
