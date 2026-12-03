/* Amelia's Schedule. The data is stored encrypted in data.enc.json and unlocked on the phone. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var NAME = { tom: 'Tom', audra: 'Audra' };
  var D = null, tab = 'today', calYM = null, selDay = null;
  var WIDE = window.matchMedia ? matchMedia('(min-width: 700px)') : { matches: false };

  /* ---------- small helpers ---------- */
  function key(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function pd(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function add(k, n) { var d = pd(k); d.setDate(d.getDate() + n); return key(d); }
  function diff(a, b) { return Math.round((pd(b) - pd(a)) / 864e5); }
  function fmt(k) { var d = pd(k); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()].slice(0, 3); }
  function fmtLong(k) { var d = pd(k); return fmt(k) + ' ' + d.getFullYear(); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function norm(s) { var i = s.indexOf('#k='); if (i >= 0) s = s.slice(i + 3); return s.toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function pretty(p) { return p.replace(/(.{4})(?=.)/g, '$1-'); }

  /* ---------- unlock ---------- */
  function deriveRaw(pass, enc) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits'])
      .then(function (base) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(enc.salt), iterations: enc.iter }, base, 256); })
      .then(function (bits) { return new Uint8Array(bits); });
  }
  function open(raw, enc) {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
      .then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, k, unb64(enc.ct)); })
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  function tryPass(pass, enc) {
    return deriveRaw(pass, enc).then(function (raw) {
      return open(raw, enc).then(function (data) {
        store('amelia.key', enc.salt + ':' + b64(raw)); store('amelia.pass', pass);
        return data;
      });
    });
  }
  function keepHash() {
    // Keeping the passcode in the address means "Add to Home Screen" carries it into the installed app.
    var p = store('amelia.pass');
    if (p && norm(location.hash) !== p) { try { history.replaceState(null, '', '#k=' + pretty(p)); } catch (e) { } }
  }
  function boot() {
    if (!window.crypto || !crypto.subtle) { showLock(null, 'This browser cannot open the schedule. Please use Safari.'); return; }
    fetch('data.enc.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (enc) {
      var cached = store('amelia.key');
      var chain = cached && cached.split(':')[0] === enc.salt ? open(unb64(cached.split(':')[1]), enc) : Promise.reject(0);
      var fromLink = norm(location.hash.indexOf('k=') >= 0 ? '#' + location.hash.slice(1) : '');
      chain.catch(function () { if (fromLink) return tryPass(fromLink, enc); throw 0; })
        .catch(function () { var p = store('amelia.pass'); if (p) return tryPass(p, enc); throw 0; })
        .then(start, function () { showLock(enc, fromLink ? 'That link did not work. Ask Tom for a new one.' : ''); });
    }).catch(function () { showLock(null, 'Could not load the schedule. Check your connection and try again.'); });
  }
  function showLock(enc, msg) {
    $('#app').hidden = true; $('#lock').hidden = false; $('#lockMsg').textContent = msg || '';
    $('#lockForm').onsubmit = function (e) {
      e.preventDefault();
      var p = norm($('#pass').value);
      if (!enc) { location.reload(); return; }
      if (!p) return;
      $('#lockMsg').textContent = 'Checking…';
      tryPass(p, enc).then(start, function () { $('#lockMsg').textContent = 'That passcode did not work. Check it and try again.'; });
    };
  }
  function start(data) {
    D = data; keepHash();
    $('#lock').hidden = true; $('#app').hidden = false;
    $('#title').textContent = D.title; $('#period').textContent = D.period; document.title = D.title;
    $('#updated').textContent = 'Updated ' + fmtLong(D.updated);
    document.querySelectorAll('nav button').forEach(function (b) { b.onclick = function () { tab = b.dataset.tab; render(); var m = $('#thisMonth'); if (m) m.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0); }; });
    render();
  }

  /* ---------- schedule logic ---------- */
  function inRange(k, a) { for (var i = 0; i < a.length; i++) if (k >= a[i].s && k <= a[i].e) return a[i]; return null; }
  function covered(k) { return k >= D.range.start && k <= D.range.end; }
  function who(k) { var t = inRange(k, D.tom); return t ? { w: 'tom', b: t } : { w: 'audra', b: inRange(k, D.audra) }; }
  function eventsOn(k) { return D.events.filter(function (x) { return k >= x.s && k <= x.e; }); }
  function schoolLine(k) {
    var d = pd(k).getDay();
    if (D.schoolFrom && k < D.schoolFrom) return '';
    if (D.closed[k]) return 'No school: ' + D.closed[k] + '.';
    if (D.summer && k >= D.summer.from && k <= D.summer.to) return D.summer.label + '.';
    if (d === 0 || d === 6) return 'Weekend.';
    return 'School day.';
  }
  function nextChange(from) {
    var cur = who(from).w;
    for (var k = add(from, 1); k <= D.range.end; k = add(k, 1)) { var n = who(k); if (n.w !== cur) return { k: k, to: n.w, b: n.b, prev: who(add(k, -1)).b }; }
    return null;
  }
  function span(x) {
    if (x.s === x.e) return fmt(x.s);
    var a = pd(x.s), b = pd(x.e);
    return fmt(x.s) + ' to ' + (a.getMonth() === b.getMonth() ? DOW[b.getDay()] + ' ' + b.getDate() : fmt(x.e));
  }
  function withWho(x) { var a = who(x.s).w, b = who(x.e).w; return a === b ? a : null; }
  var ST = { ok: 'Date confirmed', listed: 'Date listed', est: 'Date estimated' };
  function dayLines(k) {
    var wo = who(k), L = [];
    L.push('With ' + NAME[wo.w] + (wo.b && wo.b.loc ? ' (' + esc(wo.b.loc) + ')' : '') + '.' + (wo.b ? ' ' + esc(wo.b.note) : ''));
    eventsOn(k).forEach(function (x) { L.push('Horse trial: ' + esc(x.n) + ', ' + esc(x.w) + '. ' + ST[x.st] + '.' + (x.x ? ' ' + esc(x.x) : '')); });
    if (D.school[k]) L.push('School: ' + esc(D.school[k][1]));
    if (schoolLine(k)) L.push(esc(schoolLine(k)));
    if (wo.w === 'tom' && k < key(new Date())) L.push(wo.b.status === 'confirmed' ? 'Visit confirmed.' : 'Visit still to confirm.');
    if (D.star[k]) L.push('★ ' + esc(D.star[k]));
    return L;
  }

  /* ---------- views ---------- */
  function installCard() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (standalone || store('amelia.noinstall')) return '';
    if (!ios) return '<div class="card install"><h3>Keep this page handy</h3><ol>' +
      '<li>Bookmark it now: press <b>Ctrl+D</b> on Windows or <b>\u2318D</b> on a Mac.</li>' +
      '<li>Next time, open the bookmark. There is nothing to type.</li></ol>' +
      '<p class="small" style="padding:6px 0 0">The link is the key to the schedule, so only share it with family.</p>' +
      '<button type="button" id="noinstall">Hide this</button></div>';
    var share = '<svg viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
    return '<div class="card install"><h3>Put this on your Home Screen</h3><ol>' +
      '<li>Tap the <b>Share</b> button ' + share + ' in Safari\u2019s toolbar.</li>' +
      '<li>Scroll down and tap <b>Add to Home Screen</b>.</li>' +
      '<li>Tap <b>Add</b> at the top right.</li></ol>' +
      '<p class="small" style="padding:6px 0 0">Then close Safari and open the blue <b>Amelia</b> icon.</p>' +
      '<button type="button" id="noinstall">Hide these steps</button></div>';
  }
  function row(k, title, sub, chips) {
    var d = pd(k);
    return '<div class="row"><div class="d">' + DOW[d.getDay()] + '<b>' + d.getDate() + '</b>' + MON[d.getMonth()].slice(0, 3) + '</div><div class="t"><b>' + title + '</b>' +
      (sub ? '<span>' + sub + '</span>' : '') + (chips ? '<div>' + chips + '</div>' : '') + '</div></div>';
  }
  function viewToday() {
    var t = key(new Date()), h = installCard();
    if (!covered(t)) return h + '<div class="card"><p class="eyebrow">Today · ' + fmt(t) + '</p><p style="margin-top:6px">There is no schedule for this date yet.</p></div>';
    var wo = who(t), extra = dayLines(t).slice(1);
    h = '<div class="cols"><div class="col">' + h;
    h += '<div class="card hero ' + wo.w + '"><p class="eyebrow">Today · ' + fmt(t) + '</p><p class="big">With ' + NAME[wo.w] + (wo.b && wo.b.loc ? ' · ' + esc(wo.b.loc) : '') + '</p>' +
      (wo.b ? '<p>' + esc(wo.b.note) + '</p>' : '') + (extra.length ? '<ul><li>' + extra.join('</li><li>') + '</li></ul>' : '') + '</div>';
    var nc = nextChange(t);
    if (nc) {
      var n = diff(t, nc.k), note = nc.b ? nc.b.note : (nc.prev ? (nc.prev.back || nc.prev.note) : '');
      h += '<div class="card next"><div class="count ' + nc.to + '"><b>' + n + '</b><span>' + (n === 1 ? 'day' : 'days') + '</span></div><div><p class="eyebrow">Next change</p><h3>' +
        fmt(nc.k) + ': to ' + NAME[nc.to] + (nc.b && nc.b.loc ? ' (' + esc(nc.b.loc) + ')' : '') + '</h3><p>' + esc(note) + '</p></div></div>';
    }
    // coming up: handovers, horse trials, school dates and special days
    var items = [], k = t, c;
    while ((c = nextChange(k))) { if (!nc || c.k !== nc.k) items.push({ k: c.k, h: row(c.k, 'To ' + NAME[c.to] + (c.b && c.b.loc ? ' (' + esc(c.b.loc) + ')' : ''), esc(c.b ? c.b.note : (c.prev ? (c.prev.back || c.prev.note) : '')), '<span class="chip ' + c.to + '">Handover</span>') }); k = c.k; }
    D.events.forEach(function (x) { if (x.s > t) items.push({ k: x.s, h: row(x.s, esc(x.n), esc(span(x) + ' · ' + x.w), '<span class="chip horse">Horse trial</span>') }); });
    Object.keys(D.school).forEach(function (s) { if (s > t && D.school[s][0] !== 'Exams') items.push({ k: s, h: row(s, esc(D.school[s][0]), esc(D.school[s][1]), '<span class="chip school">School</span>') }); });
    Object.keys(D.star).forEach(function (s) { if (s > t) items.push({ k: s, h: row(s, '★ ' + esc(D.star[s]), '', '') }); });
    items.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : 0; });
    var yr = t.slice(0, 4), ty = tally(yr + '-01-01', add(t, -1));
    h += '<div class="card"><p class="eyebrow">' + yr + ' so far</p>' + bar(ty) + '<p class="small" style="padding:6px 0 0">' + (ty.pend ? ty.pend + ' of Tom\u2019s nights are still to confirm. ' : '') + 'See the Days tab for the full count.</p></div>';
    h += '<p class="small">' + esc(D.draftNote) + '</p></div><div class="col">';
    if (items.length) h += '<h2>Coming up</h2><div class="card list">' + items.slice(0, WIDE.matches ? 12 : 8).map(function (i) { return i.h; }).join('') + '</div>';
    h += '</div></div>';
    return h;
  }
  function monthGrid(ym, t) {
    var y = +ym.slice(0, 4), m = +ym.slice(5) - 1, first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), h = '<div class="grid">', i;
    for (i = 0; i < 7; i++) h += '<div class="dow">' + DOW[i] + '</div>';
    for (i = 0; i < first.getDay(); i++) h += '<div class="day blank"></div>';
    for (var d = 1; d <= days; d++) {
      var k = key(new Date(y, m, d));
      if (!covered(k)) { h += '<div class="day out"><span class="n">' + d + '</span></div>'; continue; }
      var wo = who(k), mk = '';
      if (eventsOn(k).length) mk += '<i class="mk h"></i>';
      if (D.school[k]) mk += '<i class="mk s"></i>';
      if (D.closed[k]) mk += '<i class="mk c"></i>';
      h += '<button type="button" class="day ' + wo.w + (k === t ? ' now' : '') + (k === selDay ? ' sel' : '') + '" data-k="' + k + '" aria-label="' + fmt(k) + ', with ' + NAME[wo.w] + '"><span class="n">' + d + (D.star[k] ? ' ★' : '') + '</span><span class="m">' + mk + '</span></button>';
    }
    return h + '</div>';
  }
  var LEGEND = '<div class="legend"><span><i class="sw tom"></i>Tom</span><span><i class="sw audra"></i>Audra</span><span><i class="mk h"></i>Horse trial</span><span><i class="mk s"></i>School date</span><span><i class="mk c"></i>No school</span><span>★ Special day</span></div>';
  function detailCard(show) {
    return '<div class="card detail">' + (show ? '<h3>' + fmtLong(show) + '</h3><ul><li>' + dayLines(show).join('</li><li>') + '</li></ul>' : '<p class="small" style="padding:0">Pick a day to see who has Amelia and what is on.</p>') + '</div>';
  }
  function viewCalendar() {
    var t = key(new Date()), h, ym;
    if (WIDE.matches) {
      // laptop and iPad landscape: every month at once, detail panel alongside
      var ci = colInfo();
      h = '<div class="calwide"><div class="months" style="grid-template-columns:repeat(' + ci.n + ',minmax(0,1fr))">';
      for (ym = D.range.start.slice(0, 7); ym <= D.range.end.slice(0, 7); ym = add(ym + '-28', 7).slice(0, 7))
        h += '<div class="card month"' + (ym === t.slice(0, 7) ? ' id="thisMonth"' : '') + '><h3>' + MON[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4) + '</h3>' + monthGrid(ym, t) + '</div>';
      var pick = '<div class="colpick"><span>Months across</span>';
      for (var c = 1; c <= 3; c++) pick += '<button type="button" data-c="' + c + '"' + (c > ci.max ? ' disabled title="Make the window wider"' : '') + (c === ci.n ? ' aria-pressed="true"' : '') + '>' + c + '</button>';
      return h + '</div><div class="side">' + pick + '</div>' + detailCard(selDay || (covered(t) ? t : null)) + LEGEND + '</div></div>';
    }
    if (!calYM) calYM = (covered(t) ? t : D.range.start).slice(0, 7);
    var y = +calYM.slice(0, 4), m = +calYM.slice(5) - 1;
    var prevOk = calYM > D.range.start.slice(0, 7), nextOk = calYM < D.range.end.slice(0, 7);
    h = '<div class="calhead"><button type="button" id="prev" aria-label="Previous month"' + (prevOk ? '' : ' disabled') + '>‹</button><h3>' + MON[m] + ' ' + y + '</h3>' +
      '<button type="button" class="today" id="goToday">Today</button><button type="button" id="next" aria-label="Next month"' + (nextOk ? '' : ' disabled') + '>›</button></div>' + monthGrid(calYM, t) + LEGEND;
    return h + detailCard(selDay && selDay.slice(0, 7) === calYM ? selDay : (t.slice(0, 7) === calYM ? t : null));
  }
  function colInfo() {
    var room = Math.min(window.innerWidth, 1400) - 48 - 320;
    var max = Math.max(1, Math.min(3, Math.floor(room / 240))), pref = +store('amelia.cols') || 0;
    return { max: max, n: pref ? Math.min(pref, max) : max };
  }

  /* ---------- counting days ---------- */
  // A night counts for Tom when it falls inside one of his blocks. Past nights are either confirmed or still to confirm.
  function tally(from, to) {
    var t = key(new Date()), r = { conf: 0, pend: 0, plan: 0, total: Math.max(0, diff(from, to) + 1) };
    D.tom.forEach(function (b) {
      for (var k = b.s > from ? b.s : from; k <= b.e && k <= to; k = add(k, 1)) {
        if (k >= t) r.plan++; else if (b.status === 'confirmed') r.conf++; else r.pend++;
      }
    });
    r.tom = r.conf + r.pend + r.plan; r.audra = r.total - r.tom;
    return r;
  }
  function pct(n, d) { return d ? Math.round(n / d * 100) : 0; }
  function bar(r) {
    return '<div class="bar"><i class="tom" style="width:' + (r.total ? r.tom / r.total * 100 : 0) + '%"></i><i class="audra" style="flex:1"></i></div>' +
      '<div class="split"><span><b>Tom ' + r.tom + '</b> nights · ' + pct(r.tom, r.total) + '%</span><span><b>Audra ' + r.audra + '</b> nights · ' + pct(r.audra, r.total) + '%</span></div>';
  }
  function nights(b) { return diff(b.s, b.e) + 1; }
  function visitState(b, t) { return b.s >= t ? 'plan' : b.e >= t ? 'now' : b.status === 'confirmed' ? 'conf' : 'pend'; }
  var VS = { plan: ['Planned', 'est'], now: ['Happening now', 'tom'], conf: ['Confirmed', 'ok'], pend: ['To confirm', 'listed'] };
  function visitRow(b, t) {
    var st = VS[visitState(b, t)], n = nights(b);
    return row(b.s, esc(span(b)) + (b.loc ? ' · ' + esc(b.loc) : ''), esc(b.note), '<span class="chip tom">' + n + (n === 1 ? ' night' : ' nights') + '</span><span class="chip ' + st[1] + '">' + st[0] + '</span>');
  }
  function viewDays() {
    var t = key(new Date()), y0 = +D.range.start.slice(0, 4), y1 = +D.range.end.slice(0, 4), h = '<div class="cols"><div class="col"><h2>Nights with each parent</h2>';
    for (var y = y0; y <= y1; y++) {
      var from = y + '-01-01', to = y + '-12-31', r = tally(from, to), yest = add(t, -1);
      h += '<div class="card"><p class="eyebrow">' + y + ' · whole year' + (to >= t ? ', as planned' : '') + '</p>' + bar(r) + '<ul class="kv">' +
        '<li><span>Tom, spent and confirmed</span><b>' + r.conf + '</b></li><li><span>Tom, spent but still to confirm</span><b>' + r.pend + '</b></li><li><span>Tom, still to come</span><b>' + r.plan + '</b></li></ul>';
      if (t > from && t <= to) { var sf = tally(from, yest); h += '<p class="eyebrow" style="margin-top:12px">' + y + ' · so far, to ' + fmt(yest) + '</p>' + bar(sf); }
      h += '</div>';
    }
    (D.splits || []).forEach(function (sp) { h += '<div class="card"><p class="eyebrow">' + esc(sp.label) + ' · ' + fmt(sp.from) + ' to ' + fmt(sp.to) + '</p>' + bar(tally(sp.from, sp.to)) + '</div>'; });
    h += '<p class="small">Whoever has Amelia at midnight owns that day. Confirmed means the visit happened as shown. Planned and unconfirmed nights can still change.</p></div><div class="col">';
    var pend = D.tom.filter(function (b) { return visitState(b, t) === 'pend'; });
    if (pend.length) h += '<h2>Visits to confirm</h2><div class="card list">' + pend.map(function (b) { return visitRow(b, t); }).join('') + '</div>';
    h += '<h2>All visits with Tom</h2><div class="card list">' + D.tom.map(function (b) { return visitRow(b, t); }).join('') + '</div></div></div>';
    return h;
  }
  function viewEvents() {
    var t = key(new Date());
    function card(x) {
      var w = withWho(x);
      return row(x.s, esc(x.n), esc(span(x) + ' · ' + x.w) + (x.x ? '<br>' + esc(x.x) : ''),
        '<span class="chip ' + x.st + '">' + ST[x.st] + '</span><span class="chip ' + (w || 'est') + '">' + (w ? 'With ' + NAME[w] : 'Handover') + '</span>');
    }
    var up = D.events.filter(function (x) { return x.e >= t; }), past = D.events.filter(function (x) { return x.e < t; });
    var h = '<h2>Horse trials coming up</h2>' + (up.length ? '<div class="card list">' + up.map(card).join('') + '</div>' : '<div class="card"><p>Nothing scheduled yet.</p></div>');
    if (past.length) h += '<h2>Earlier this season</h2><div class="card list">' + past.map(card).join('') + '</div>';
    h += '<p class="small">Confirmed dates come from the organiser or US Eventing. Listed dates come from sign-up pages or other calendars. Estimated dates use the same weekend as last year.</p>';
    return h;
  }
  function viewRules() {
    return '<h2>The rules, in plain words</h2><div class="card" style="padding-top:2px;padding-bottom:2px">' + D.rules.map(function (r) {
      return '<details><summary>' + esc(r.t) + '</summary><ul><li>' + r.p.map(esc).join('</li><li>') + '</li></ul></details>';
    }).join('') + '</div><p class="small">' + esc(D.rulesNote) + '</p>';
  }
  function render() {
    document.querySelectorAll('nav button').forEach(function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    var v = $('#view'); v.className = 'v-' + tab;
    v.innerHTML = tab === 'today' ? viewToday() : tab === 'calendar' ? viewCalendar() : tab === 'events' ? viewEvents() : tab === 'days' ? viewDays() : viewRules();
    var x;
    if ((x = $('#noinstall'))) x.onclick = function () { store('amelia.noinstall', '1'); render(); };
    if (tab === 'calendar') {
      if ($('#prev')) { $('#prev').onclick = function () { shift(-1); }; $('#next').onclick = function () { shift(1); }; }
      if ($('#goToday')) $('#goToday').onclick = function () { var t = key(new Date()); calYM = (covered(t) ? t : D.range.start).slice(0, 7); selDay = null; render(); };
      v.querySelectorAll('.colpick button').forEach(function (b) { b.onclick = function () { store('amelia.cols', b.dataset.c); render(); }; });
      v.querySelectorAll('.day[data-k]').forEach(function (b) { b.onclick = function () { selDay = b.dataset.k; render(); }; });
    }
  }
  function shift(n) { var d = new Date(+calYM.slice(0, 4), +calYM.slice(5) - 1 + n, 1); calYM = key(d).slice(0, 7); selDay = null; render(); }

  if (WIDE.addEventListener) WIDE.addEventListener('change', function () { if (D) render(); });
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (D && tab === 'calendar' && WIDE.matches) render(); }, 150); });
  // Re-draw when the app comes back to the front, so "today" is never stale.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && D) render(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });
  boot();
})();
