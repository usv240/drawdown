// Drawdown site behaviour. Every figure the page works out uses the app's own
// date rules (js/dates.js, copied from app/src/lib/dates.js).
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduce = reduceQuery.matches;
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', function (e) { reduce = e.matches; });
  var phone = function () { return window.matchMedia('(max-width: 1024px)').matches; };

  // 0. Light and dark. Light is the default; a visitor's choice is kept in
  //    localStorage. With reduced motion the switch is instant.
  var toggle = document.querySelector('[data-theme-toggle]');
  function isDark() { return doc.getAttribute('data-theme') === 'dark'; }
  function syncToggle() { if (toggle) toggle.setAttribute('aria-pressed', String(isDark())); }
  syncToggle();
  if (toggle) {
    toggle.addEventListener('click', function () {
      var dark = !isDark();
      if (!reduce) {
        doc.classList.add('theme-anim');
        window.setTimeout(function () { doc.classList.remove('theme-anim'); }, 320);
      }
      if (dark) doc.setAttribute('data-theme', 'dark'); else doc.removeAttribute('data-theme');
      try { localStorage.setItem('drawdown-theme', dark ? 'dark' : 'light'); } catch (e) {}
      syncToggle();
    });
  }

  // 1. Info popovers. One pattern for every "i" button: it opens on hover (after
  //    a short delay, instant when another was just open), on keyboard focus and
  //    on tap; it closes on Escape, on blur, on a tap elsewhere and on mouse out.
  //    The text is also tied to the button with aria-describedby, so screen
  //    readers hear it without the visual popover, which is aria-hidden.
  var pop = document.createElement('div');
  pop.className = 'info-pop';
  pop.setAttribute('aria-hidden', 'true');
  document.body.appendChild(pop);
  var openBtn = null, pinned = false, showTimer = 0, hideTimer = 0, lastClosed = 0;

  function placePop(btn) {
    var r = btn.getBoundingClientRect();
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    pop.style.maxWidth = Math.min(300, vw - 24) + 'px';
    var w = pop.offsetWidth, h = pop.offsetHeight, gap = 10;
    var below = r.bottom + gap + h <= vh - 8 || r.top - gap - h < 8;
    var top = below ? r.bottom + gap : r.top - gap - h;
    var cx = r.left + r.width / 2;
    var left = Math.max(12, Math.min(cx - w / 2, vw - w - 12));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.style.transformOrigin = Math.round(cx - left) + 'px ' + (below ? '0' : '100%');
    pop.setAttribute('data-side', below ? 'below' : 'above');
  }
  function showPop(btn, instant) {
    window.clearTimeout(showTimer); window.clearTimeout(hideTimer);
    if (openBtn && openBtn !== btn) openBtn.setAttribute('aria-expanded', 'false');
    var wasOpen = !!openBtn;
    openBtn = btn;
    pop.textContent = btn.getAttribute('data-info');
    btn.setAttribute('aria-expanded', 'true');
    pop.classList.toggle('is-instant', !!instant || wasOpen || Date.now() - lastClosed < 400);
    pop.classList.add('is-open');
    placePop(btn);
  }
  function hidePop() {
    window.clearTimeout(showTimer); window.clearTimeout(hideTimer);
    if (!openBtn) return;
    openBtn.setAttribute('aria-expanded', 'false');
    openBtn = null; pinned = false; lastClosed = Date.now();
    pop.classList.remove('is-open');
  }
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  document.querySelectorAll('.info').forEach(function (btn, i) {
    var text = btn.getAttribute('data-info') || '';
    var desc = document.createElement('span');
    desc.id = 'info-text-' + i;
    desc.className = 'vh';
    desc.textContent = text;
    btn.insertAdjacentElement('afterend', desc);
    btn.setAttribute('aria-describedby', desc.id);
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('mouseenter', function () {
      if (!canHover.matches) return;
      window.clearTimeout(hideTimer);
      if (openBtn === btn) return;
      if (openBtn || Date.now() - lastClosed < 400) { showPop(btn, true); return; }
      showTimer = window.setTimeout(function () { showPop(btn); }, 220);
    });
    btn.addEventListener('mouseleave', function () {
      window.clearTimeout(showTimer);
      if (pinned || document.activeElement === btn) return;
      hideTimer = window.setTimeout(hidePop, 140);
    });
    btn.addEventListener('focus', function () { showPop(btn, true); });
    btn.addEventListener('blur', function () { if (openBtn === btn) hidePop(); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      if (openBtn === btn && pinned) { hidePop(); return; }
      showPop(btn, true);
      pinned = true;
    });
  });
  // The popover itself can be hovered (WCAG 1.4.13), so moving onto it keeps it.
  pop.addEventListener('mouseenter', function () { window.clearTimeout(hideTimer); });
  pop.addEventListener('mouseleave', function () { if (!pinned && openBtn && document.activeElement !== openBtn) hideTimer = window.setTimeout(hidePop, 140); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openBtn) hidePop(); });
  document.addEventListener('pointerdown', function (e) {
    if (openBtn && e.target !== openBtn && !pop.contains(e.target)) hidePop();
  });
  var popTick = false;
  function followPop() { popTick = false; if (openBtn) placePop(openBtn); }
  window.addEventListener('scroll', function () { if (openBtn && !popTick) { popTick = true; requestAnimationFrame(followPop); } }, { passive: true });
  window.addEventListener('resize', function () { if (openBtn) placePop(openBtn); });

  // 2. Entrances: heading, then text, then picture, once per section.
  var groups = document.querySelectorAll('main section');
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -12% 0px' }) : null;
  groups.forEach(function (section) {
    if (section.classList.contains('hero')) return;
    var parts = section.querySelectorAll('.head-info, section > .h2, .about-head > *, .about-col, .about-steps li, .glossary, .statement, .problem-notes p, .board-head p, .control-row, .deadline-out, .results, .shot, .ask-text > p, .starters, .service-head > *, .service-mcp, .code-block, .console-controls, .stack-head > *, .stack-list, .try-text p, .dialog');
    parts.forEach(function (el, i) {
      if (!io) return;
      el.classList.add('reveal');
      el.style.setProperty('--d', Math.min(i, 6) * 75 + 'ms');
      io.observe(el);
    });
  });

  // 3. Hero reel: the frame between the two halves of the sentence passes
  //    through three of Drawdown's screens as the page scrolls.
  var hero = document.querySelector('.hero');
  var reel = document.querySelector('[data-reel]');
  var frames = reel ? reel.querySelectorAll('.frame') : [];
  var ticking = false;
  function moveReel() {
    ticking = false;
    if (!reel || reduce || phone()) { if (reel) reel.style.transform = ''; return; }
    var r = hero.getBoundingClientRect();
    var span = hero.offsetHeight - window.innerHeight;
    var p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
    var step = frames[0].offsetHeight + 24;
    reel.style.transform = 'translateY(' + (-p * (frames.length - 1) * step).toFixed(1) + 'px)';
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(moveReel); } }, { passive: true });
  window.addEventListener('resize', moveReel);
  moveReel();

  // 3b. The countdown under the hero: days left to ask for the extension on
  //     the public book's 28 Jan 2027 deadline, worked out in this browser
  //     with the app's own date code (js/dates.js). The wording follows the
  //     route: EPC up to the deadline, a USAC Customer Service case for the
  //     15 days after it (47 CFR 54.514(b)), then the extended deadline.
  var cd = document.querySelector('[data-countdown]');
  if (cd) {
    var DUE = '2027-01-28';
    var CASE_LAST = addDays(DUE, 15);              // 12 Feb 2027
    var EXTENDED = rollForward(addDays(DUE, 120)); // 28 May 2027
    var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var now = new Date();
    var todayIso = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    var BOOK = '$1,116,210.34 of school internet money for 29 Texas clients';
    var cdNum = cd.querySelector('[data-cd-num]');
    var cdUnit = cd.querySelector('[data-cd-unit]');
    var cdLine = cd.querySelector('[data-cd-line]');
    var days, unit, line;
    if (todayIso <= DUE) {
      days = daysBetween(todayIso, DUE);
      unit = days === 0 ? 'today is the day' : (days === 1 ? 'day left' : 'days left');
      line = BOOK + ' is due ' + formatDate(DUE) + (days === 0 ? ', and today is the last day to ask for its extension in EPC.' : ': ' + days + ' ' + unit + ' to ask for its extension in EPC.') + ' (USAC\'s record, 18 Dec 2026.)';
    } else if (todayIso <= CASE_LAST) {
      days = daysBetween(todayIso, CASE_LAST);
      unit = days === 0 ? 'today is the day' : (days === 1 ? 'day left' : 'days left');
      line = 'The EPC date for ' + BOOK + ' was ' + formatDate(DUE) + '. A USAC Customer Service case can still ask for the extension until ' + formatDate(CASE_LAST) + (days === 0 ? ', today.' : ': ' + days + ' ' + unit + '.') + ' (USAC\'s record, 18 Dec 2026.)';
    } else {
      days = null;
      line = 'The extension window for this public book ran to ' + formatDate(CASE_LAST) + '. Where USAC granted it, the new invoice deadline is ' + formatDate(EXTENDED) + '; Drawdown tracks both dates for any book.';
    }
    cdLine.textContent = line;
    if (days === null) {
      cdNum.textContent = formatDate(EXTENDED).split(' ').slice(0, 2).join(' ');
      cdUnit.textContent = 'extended deadline';
    } else if (days === 0) {
      cdNum.textContent = formatDate(todayIso).split(' ').slice(0, 2).join(' ');
      cdUnit.textContent = unit;
    } else {
      cdUnit.textContent = unit;
      // Count up once on first view; with reduced motion the number is set at once.
      if (reduce || !window.requestAnimationFrame) { cdNum.textContent = String(days); }
      else {
        var t0 = null, DUR = 700;
        var tick = function (t) {
          if (t0 === null) t0 = t;
          var k = Math.min(1, (t - t0) / DUR);
          var eased = 1 - Math.pow(1 - k, 3);
          cdNum.textContent = String(Math.round(eased * days));
          if (k < 1) requestAnimationFrame(tick);
        };
        cdNum.textContent = '0';
        requestAnimationFrame(tick);
      }
    }
    cd.classList.add('is-live');
  }

  // 3c. The demo video. Set VIDEO_ID once the video is public; until then
  //     the slot, its nav link and its privacy line stay hidden.
  var VIDEO_ID = '';
  var videoSlot = document.querySelector('[data-video]');
  if (videoSlot && /^[A-Za-z0-9_-]{6,20}$/.test(VIDEO_ID)) {
    var frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + VIDEO_ID;
    frame.title = 'Drawdown demo video';
    frame.loading = 'lazy';
    frame.allow = 'accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    videoSlot.appendChild(frame);
    videoSlot.hidden = false;
    document.querySelectorAll('[data-video-link], [data-video-privacy]').forEach(function (el) { el.hidden = false; });
  }

  // 4. Bill to line: the statement nearest the middle of the screen sets the panel.
  var panel = document.querySelector('.panel');
  var steps = document.querySelectorAll('.step');
  function setStep(n) {
    steps.forEach(function (s) { s.classList.toggle('is-active', s.getAttribute('data-step') === String(n)); });
    if (panel) panel.setAttribute('data-state', String(n));
  }
  setStep(0);
  if ('IntersectionObserver' in window) {
    var stepIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) setStep(e.target.getAttribute('data-step')); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach(function (s) { stepIo.observe(s); });
  }

  // 5. The board: one open row at a time.
  var rows = document.querySelectorAll('.row');
  var detail = document.querySelector('.row-detail');
  function openRow(row) {
    rows.forEach(function (r) { r.classList.remove('is-open'); r.setAttribute('aria-expanded', 'false'); });
    row.classList.add('is-open');
    row.setAttribute('aria-expanded', 'true');
    row.insertAdjacentElement('afterend', detail);
    detail.textContent = row.getAttribute('data-detail');
  }
  rows.forEach(function (r) { r.addEventListener('click', function () { openRow(r); }); });
  var first = document.querySelector('.row.is-open');
  if (first && detail) openRow(first);

  // 6. Your deadline: the last day to ask for the extension, by 47 CFR 54.514(b).
  var input = document.getElementById('dl-input');
  var outDay = document.querySelector('[data-out="day"]');
  var outYear = document.querySelector('[data-out="year"]');
  var outWhy = document.querySelector('[data-out="why"]');
  var RULE_START = '2026-06-18';
  function work() {
    var d = input.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      outDay.textContent = 'Pick a date';
      outYear.textContent = '';
      outWhy.textContent = 'Type or pick USAC\'s invoice deadline for one funding request.';
      return;
    }
    var after = d >= RULE_START;
    var ask = after ? addDays(d, 15) : addDays(d, -1);
    var extended = rollForward(addDays(d, 120));
    var parts = formatDate(ask).split(' ');
    outDay.textContent = parts[0] + ' ' + parts[1];
    outYear.textContent = parts[2];
    outWhy.textContent = after
      ? 'The last day to ask for the one 120-day extension: in EPC up to the deadline, then through a USAC Customer Service case until the deadline plus 15 days, under 47 CFR 54.514(b) since 18 Jun 2026. Drawdown works this date out from USAC\'s deadline. If granted, the deadline moves to ' + formatDate(extended) + '.'
      : 'Before 18 Jun 2026 the extension had to be asked before the deadline, so the last day was the day before it. If granted, the deadline moved to ' + formatDate(extended) + '.';
  }
  if (input) { input.addEventListener('input', work); work(); }

  // 7. Shared helpers for the two USAC calls on this page.
  var FIELDS = ['ben', 'organization_name', 'funding_request_number', 'funding_commitment_request', 'total_authorized_disbursement', 'extension_request_for_invoicing', 'last_date_to_invoice'];
  function money(c) {
    return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function cents(v) { var n = parseFloat(v); return isFinite(n) ? Math.round(n * 100) : 0; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cleanNumber(v) { return String(v || '').replace(/\s/g, ''); }
  function validNumber(n) { return /^\d{4,12}$/.test(n); }

  // The same selection as the app's Setup preview (app/src/lib/sync.js):
  // Funded, funding years from four back to one ahead, and (filtered after the
  // call) money left and a USAC deadline no more than a year past, or none yet.
  function bookQuery(kind, n) {
    var today = new Date().toISOString().slice(0, 10);
    var y = Number(today.slice(0, 4));
    var current = today.slice(5) >= '07-01' ? y : y - 1;
    var years = [];
    for (var k = current - 4; k <= current + 1; k++) years.push("'" + k + "'");
    var where = "form_471_frn_status_name='Funded' AND funding_year in (" + years.join(',') + ") AND " +
      (kind === 'crn' ? "crn_data like '%" + n + "%'" : "ben='" + n + "'");
    var url = 'https://opendata.usac.org/resource/qdmp-ygft.json?' + new URLSearchParams({
      $select: FIELDS.join(','), $where: where, $limit: '20000'
    }).toString();
    return { url: url, today: today, yearAgo: addDays(today, -365) };
  }
  var lastStatus = 0;
  function getRows(url) {
    return fetch(url).then(function (r) {
      lastStatus = r.status;
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }
  function liveRows(rows, q) {
    return rows.filter(function (r) {
      var dl = (r.last_date_to_invoice || '').slice(0, 10);
      return cents(r.funding_commitment_request) - cents(r.total_authorized_disbursement) > 0 && (!dl || dl >= q.yearAgo);
    });
  }
  function toCsv(rows) {
    var cell = function (v) {
      var s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [FIELDS.join(',')].concat(rows.map(function (r) {
      return FIELDS.map(function (f) { return cell(r[f]); }).join(',');
    })).join('\r\n') + '\r\n';
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function flash(btn, text) {
    var was = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', was);
    btn.textContent = text;
    btn.classList.add('is-done');
    window.setTimeout(function () { btn.textContent = was; btn.classList.remove('is-done'); }, 1600);
  }
  function copyText(text, btn) {
    var done = function () { flash(btn, 'Copied'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (e) {}
    t.remove();
  }
  function fileStem(kind, n) { return 'drawdown-' + kind + '-' + n + '-' + new Date().toISOString().slice(0, 10); }

  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var el = document.querySelector(btn.getAttribute('data-copy'));
      if (el) copyText(el.textContent, btn);
    });
  });

  // 8. Preview any book from USAC Open Data, in the browser.
  var form = document.getElementById('preview');
  var lastPreview = null;
  if (form) {
    var result = form.querySelector('.result');
    var button = form.querySelector('button[type="submit"]');
    var num = form.querySelector('#num');
    var downloads = form.querySelector('.downloads');
    var say = function (html) { result.innerHTML = html; };
    var clearPreview = function () { result.textContent = ''; downloads.hidden = true; lastPreview = null; };
    form.querySelectorAll('input[name="kind"]').forEach(function (r) {
      r.addEventListener('change', function () { num.value = r.value === 'crn' ? '16062048' : '123602'; clearPreview(); });
    });
    form.querySelectorAll('[data-preset]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var p = chip.getAttribute('data-preset').split(':');
        form.querySelector('input[name="kind"][value="' + p[0] + '"]').checked = true;
        num.value = p[1];
        runPreview();
      });
    });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); runPreview(); });

    var runPreview = function () {
      var kind = form.querySelector('input[name="kind"]:checked').value;
      var n = cleanNumber(num.value);
      if (!validNumber(n)) { downloads.hidden = true; say('<p class="r-warn">Type the number as digits only, for example 16062048.</p>'); num.focus(); return; }
      var q = bookQuery(kind, n);
      button.disabled = true; button.textContent = 'Reading USAC';
      downloads.hidden = true;
      say('<p class="r-note">Asking USAC Open Data for this book.</p>');
      var started = performance.now();
      getRows(q.url).then(function (rows) {
        var live = liveRows(rows, q);
        if (!live.length) {
          say('<p class="r-big">' + (kind === 'crn' ? 'Consultant ' : 'Entity ') + esc(n) + ' has zero funded requests with money left on USAC\'s record today.</p><p class="r-note">Check the number, or pick a public book above.</p>');
          return;
        }
        var clients = new Set(live.map(function (r) { return r.ben; }));
        var idle = live.filter(function (r) { var dl = (r.last_date_to_invoice || '').slice(0, 10); return dl >= q.today && cents(r.total_authorized_disbursement) === 0 && r.extension_request_for_invoicing !== 'Yes'; });
        var idleCents = idle.reduce(function (s, r) { return s + cents(r.funding_commitment_request); }, 0);
        var firstDue = idle.map(function (r) { return r.last_date_to_invoice.slice(0, 10); }).sort()[0];
        var onFirst = idle.filter(function (r) { return r.last_date_to_invoice.slice(0, 10) === firstDue; }).length;
        var secs = ((performance.now() - started) / 1000).toFixed(1);
        var html = '<p class="r-big">' + live.length.toLocaleString('en-US') + ' funding requests to track for ' + clients.size.toLocaleString('en-US') + (clients.size === 1 ? ' client' : ' clients') + ', counted as Drawdown\'s Setup preview counts them.</p>';
        html += idle.length
          ? '<p class="r-note">' + idle.length + ' of them, ' + money(idleCents) + ' committed, have a deadline ahead, $0 paid out so far and the extension still open to ask. The first is due ' + formatDate(firstDue) + ' (' + onFirst + ' on that day).</p>'
          : '<p class="r-note">Every one of them has money paid out or an extension asked.</p>';
        html += '<p class="r-note">USAC FRN Status, read in ' + secs + ' s. In-process invoices stay private to USAC.</p>';
        say(html);
        lastPreview = { kind: kind, n: n, rows: live };
        downloads.hidden = false;
      }).catch(function () {
        say('<p class="r-warn">USAC Open Data is busy just now. Try again in a minute; the number you typed is the one thing sent.</p>');
      }).then(function () { button.disabled = false; button.textContent = 'Preview from USAC'; });
    };

    downloads.querySelectorAll('[data-download]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!lastPreview) return;
        var stem = fileStem(lastPreview.kind, lastPreview.n);
        if (btn.getAttribute('data-download') === 'csv') download(stem + '.csv', toCsv(lastPreview.rows), 'text/csv;charset=utf-8');
        else download(stem + '.json', JSON.stringify(lastPreview.rows, null, 2) + '\n', 'application/json');
        flash(btn, 'Saved');
      });
    });
  }

  // 9. Use it as a service: one live call, with the request and the raw JSON.
  var live = document.getElementById('live-form');
  if (live) {
    var liveKind = live.querySelector('#live-kind');
    var liveNum = live.querySelector('#live-num');
    var liveBtn = live.querySelector('button[type="submit"]');
    var urlOut = document.getElementById('live-url');
    var jsonOut = document.getElementById('live-json');
    var status = document.getElementById('live-status');
    var copyJson = document.querySelector('[data-copy-json]');
    var dlRaw = document.querySelector('[data-download-raw]');
    var lastRaw = null;
    var showUrl = function () {
      var n = cleanNumber(liveNum.value);
      urlOut.textContent = validNumber(n) ? bookQuery(liveKind.value, n).url : 'Type the number as digits only, for example 16062048.';
    };
    liveKind.addEventListener('change', function () { liveNum.value = liveKind.value === 'crn' ? '16062048' : '123602'; showUrl(); });
    liveNum.addEventListener('input', showUrl);
    showUrl();
    var runLive = function () {
      var n = cleanNumber(liveNum.value);
      if (!validNumber(n)) { showUrl(); liveNum.focus(); return; }
      var kind = liveKind.value;
      var q = bookQuery(kind, n);
      urlOut.textContent = q.url;
      liveBtn.disabled = true; liveBtn.textContent = 'Calling USAC';
      status.textContent = 'Response, JSON: waiting for USAC';
      var started = performance.now();
      getRows(q.url).then(function (rows) {
        var ms = Math.round(performance.now() - started);
        lastRaw = { kind: kind, n: n, rows: rows };
        var shown = rows.slice(0, 25);
        jsonOut.textContent = JSON.stringify(shown, null, 2);
        status.textContent = 'Response, JSON: ' + lastStatus + ', ' + rows.length.toLocaleString('en-US') + (rows.length === 1 ? ' row' : ' rows') + ' in ' + ms + ' ms' + (rows.length > 25 ? ', first 25 shown' : '');
        copyJson.disabled = false; dlRaw.disabled = false;
      }).catch(function (err) {
        status.textContent = 'Response: USAC Open Data is busy just now (' + err.message + '). Try again in a minute.';
      }).then(function () { liveBtn.disabled = false; liveBtn.textContent = 'Run live call'; });
    };
    live.addEventListener('submit', function (ev) { ev.preventDefault(); runLive(); });
    live.querySelectorAll('[data-preset]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var p = chip.getAttribute('data-preset').split(':');
        liveKind.value = p[0]; liveNum.value = p[1];
        runLive();
      });
    });
    copyJson.addEventListener('click', function () { if (lastRaw) copyText(JSON.stringify(lastRaw.rows, null, 2), copyJson); });
    dlRaw.addEventListener('click', function () {
      if (!lastRaw) return;
      download(fileStem(lastRaw.kind, lastRaw.n) + '-raw.json', JSON.stringify(lastRaw.rows, null, 2) + '\n', 'application/json');
      flash(dlRaw, 'Saved');
    });
  }
})();
