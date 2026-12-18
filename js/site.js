// Drawdown site behaviour. Every figure the page works out uses the app's own
// date rules (js/dates.js, copied from app/src/lib/dates.js).
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var phone = function () { return window.matchMedia('(max-width: 1024px)').matches; };

  // 1. Entrances: heading, then text, then picture, once per section.
  var groups = document.querySelectorAll('main section');
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -12% 0px' }) : null;
  groups.forEach(function (section) {
    if (section.classList.contains('hero')) return;
    var parts = section.querySelectorAll('.h2, .strip-title, .strip-names li, .statement, .problem-notes p, .board-head p, .control, .deadline-out, .results, .shot, .ask-text > p, .ask-text pre, .try-text p, .dialog');
    parts.forEach(function (el, i) {
      if (!io) return;
      el.classList.add('reveal');
      el.style.setProperty('--d', Math.min(i, 6) * 75 + 'ms');
      io.observe(el);
    });
  });

  // 2. Hero reel: the frame between the two halves of the sentence passes
  //    through four of Drawdown's screens as the page scrolls.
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

  // 3. Bill to line: the statement nearest the middle of the screen sets the panel.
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

  // 4. The board: one open row at a time.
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

  // 5. Your deadline: the last day to ask for the extension, by 47 CFR 54.514(b).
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
      ? 'The last day to ask for the one 120-day extension: the deadline plus 15 days, under 47 CFR 54.514(b) since 18 Jun 2026. USAC does not publish this date. If granted, the deadline moves to ' + formatDate(extended) + '.'
      : 'Before 18 Jun 2026 the extension had to be asked before the deadline, so the last day was the day before it. If granted, the deadline moved to ' + formatDate(extended) + '.';
  }
  if (input) { input.addEventListener('input', work); work(); }

  // 6. Preview any book from USAC Open Data, in the browser.
  var form = document.getElementById('preview');
  if (!form) return;
  var result = form.querySelector('.result');
  var button = form.querySelector('button');
  var num = form.querySelector('#num');
  form.querySelectorAll('input[name="kind"]').forEach(function (r) {
    r.addEventListener('change', function () { num.value = r.value === 'crn' ? '16062048' : '123602'; result.textContent = ''; });
  });
  function money(cents) {
    return '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function cents(v) { var n = parseFloat(v); return isFinite(n) ? Math.round(n * 100) : 0; }
  function say(html) { result.innerHTML = html; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var kind = form.querySelector('input[name="kind"]:checked').value;
    var n = num.value.replace(/\s/g, '');
    if (!/^\d{4,12}$/.test(n)) { say('<p class="r-warn">Type the number as digits only, for example 16062048.</p>'); num.focus(); return; }
    // The same selection as the app's Setup preview (app/src/lib/sync.js):
    // Funded, funding years from four back to one ahead, money left, and a
    // USAC deadline no more than a year past (or none yet).
    var today = new Date().toISOString().slice(0, 10);
    var y = Number(today.slice(0, 4));
    var current = today.slice(5) >= '07-01' ? y : y - 1;
    var years = [];
    for (var k = current - 4; k <= current + 1; k++) years.push("'" + k + "'");
    var yearAgo = addDays(today, -365);
    var where = "form_471_frn_status_name='Funded' AND funding_year in (" + years.join(',') + ") AND " +
      (kind === 'crn' ? "crn_data like '%" + n + "%'" : "ben='" + n + "'");
    var url = 'https://opendata.usac.org/resource/qdmp-ygft.json?' + new URLSearchParams({
      $select: 'ben,organization_name,funding_request_number,funding_commitment_request,total_authorized_disbursement,extension_request_for_invoicing,last_date_to_invoice',
      $where: where, $limit: '20000'
    }).toString();
    button.disabled = true; button.textContent = 'Reading USAC';
    say('<p class="r-note">Asking USAC Open Data for this book.</p>');
    var started = performance.now();
    fetch(url).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(function (rows) {
      var live = rows.filter(function (r) {
        var dl = (r.last_date_to_invoice || '').slice(0, 10);
        return cents(r.funding_commitment_request) - cents(r.total_authorized_disbursement) > 0 && (!dl || dl >= yearAgo);
      });
      if (!live.length) {
        say('<p class="r-big">USAC has no funded request with money left for ' + (kind === 'crn' ? 'consultant ' : 'entity ') + esc(n) + '.</p><p class="r-note">Check the number, or try 16062048.</p>');
        return;
      }
      var clients = new Set(live.map(function (r) { return r.ben; }));
      var idle = live.filter(function (r) { var dl = (r.last_date_to_invoice || '').slice(0, 10); return dl >= today && cents(r.total_authorized_disbursement) === 0 && r.extension_request_for_invoicing !== 'Yes'; });
      var idleCents = idle.reduce(function (s, r) { return s + cents(r.funding_commitment_request); }, 0);
      var firstDue = idle.map(function (r) { return r.last_date_to_invoice.slice(0, 10); }).sort()[0];
      var onFirst = idle.filter(function (r) { return r.last_date_to_invoice.slice(0, 10) === firstDue; }).length;
      var secs = ((performance.now() - started) / 1000).toFixed(1);
      var html = '<p class="r-big">' + live.length.toLocaleString('en-US') + ' funding requests to track for ' + clients.size.toLocaleString('en-US') + (clients.size === 1 ? ' client' : ' clients') + ', counted as Drawdown\'s Setup preview counts them.</p>';
      html += idle.length
        ? '<p class="r-note">' + idle.length + ' of them, ' + money(idleCents) + ' committed, have a deadline ahead, nothing paid out and no extension asked. The first is due ' + formatDate(firstDue) + ' (' + onFirst + ' on that day).</p>'
        : '<p class="r-note">Every one of them has money paid out or an extension asked.</p>';
      html += '<p class="r-note">USAC FRN Status, read in ' + secs + ' s. Invoices in process are not public.</p>';
      say(html);
    }).catch(function () {
      say('<p class="r-warn">USAC Open Data did not answer just now. Try again in a minute; nothing was sent but the number you typed.</p>');
    }).then(function () { button.disabled = false; button.textContent = 'Preview from USAC'; });
  });
})();
