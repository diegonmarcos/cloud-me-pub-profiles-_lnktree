/* #1995 VCard Personal / Professional card renderer. Runtime-driven by qrcodes.json (the same manifest the generator
   reads): cards[], contact / contacts[], links{}, qrcodes[], vcfFiles[]. No contact data lives in this file. */
(function () {
  'use strict';
  var COPY_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
  var OPEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
  var toastEl;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { toastEl.textContent = ''; }, 2500);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      var ta = el('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : fail(new Error('copy refused')); } catch (e) { fail(e); }
      ta.remove();
    });
  }
  function stripScheme(u) { return u.replace(/^https?:\/\//, '').replace(/\/$/, ''); }

  // The fields in the order of the owner's card design: phone, email, address, links, birthday, then the handles
  // (#2019: "Socials @..." is the last line of the design; the manifest lists it first because that is the vCard order).
  function fieldsOf(contact, links) {
    var f = [], handles = [], a = contact.address;
    if (contact.tel) f.push({ label: 'Phone', text: contact.tel, copy: contact.tel, href: 'tel:' + contact.tel.replace(/\s+/g, '') });
    if (contact.email) f.push({ label: 'Email', text: contact.email, copy: contact.email, href: 'mailto:' + contact.email });
    if (a) {
      var addr = [a.street, a.city, a.country].filter(Boolean).join(', ');
      f.push({ label: 'Address', text: addr, copy: [a.street, [a.postalCode, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).join(', '),
               href: 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(addr) });
    }
    (contact.urls || []).forEach(function (u) {
      var e = u.ref ? links[u.ref] : u;
      if (!e) return;
      if (/^https?:\/\//.test(e.value)) f.push({ label: e.type, text: stripScheme(e.value), copy: e.value, href: e.value });
      else handles.push({ label: e.type, text: e.type + ' ' + e.value, copy: e.value });
    });
    if (contact.birthday) f.push({ label: 'Birthday', text: 'BDAY ' + contact.birthday, copy: contact.birthday });
    return f.concat(handles);
  }

  function build(manifest, card) {
    var contact = card.contact ? manifest.contacts[card.contact] : manifest.contact;
    var links = manifest.links || {};
    var pub = (manifest.page && manifest.page.publicDir) || 'public';
    var qr = (manifest.qrcodes || []).filter(function (q) { return q.id === card.qr; })[0];
    var vcf = (manifest.vcfFiles || []).filter(function (v) { return v.id === card.vcf; })[0];
    var vcfName = vcf ? vcf.output.split('/').pop() : '';

    var root = document.getElementById('vcard');
    root.innerHTML = '';
    var fields = fieldsOf(contact, links);

    // #2019 THE CARD FACE, as the owner's design: one landscape card, name and lines at the left, the QR in a white tile at the
    // right, the label bottom left. Nothing else is drawn on it (no icons, no chips); its sizes are in container units, so the
    // same card scales to any width (vcard-card.css) instead of restacking on a phone.
    var art = el('article', 'vc-card');
    art.dataset.accent = card.id;
    art.setAttribute('aria-label', card.title + ': ' + contact.displayName);
    var face = el('div', 'vc-face');
    var main = el('div', 'vc-main');
    main.appendChild(el('h1', 'vc-name', contact.displayName));
    [contact.title, contact.role].filter(Boolean).forEach(function (t) { main.appendChild(el('p', 'vc-sub', t)); });
    var lines = el('ul', 'vc-lines');
    fields.forEach(function (fd) { lines.appendChild(el('li', '', fd.text)); });
    main.appendChild(lines);
    face.appendChild(main);
    if (qr) {
      var qrSrc = pub + '/' + qr.output;
      var qrAlt = 'QR code of the ' + card.title + ' vCard: scan it to add ' + contact.displayName + ' to your contacts';
      var box = el('button', 'vc-qr');
      box.type = 'button';
      box.setAttribute('aria-label', 'QR code of the ' + card.title + ' vCard, tap to enlarge');
      var img = el('img');
      img.src = qrSrc; img.width = 800; img.height = 800; img.alt = qrAlt;
      box.appendChild(img);
      // a tap shows the code large over the page (the card face itself never changes), a second tap or Escape closes it
      var zoom = el('button', 'vc-zoom');
      zoom.type = 'button'; zoom.hidden = true;
      zoom.setAttribute('aria-label', 'Close the enlarged QR code');
      var big = el('img');
      big.src = qrSrc; big.width = 800; big.height = 800; big.alt = qrAlt;
      zoom.appendChild(big);
      box.addEventListener('click', function () { zoom.hidden = false; zoom.focus(); });
      zoom.addEventListener('click', function () { zoom.hidden = true; box.focus(); });
      zoom.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { zoom.hidden = true; box.focus(); } });
      face.appendChild(box);
    }
    face.appendChild(el('div', 'vc-label', card.label || 'VCARD'));
    art.appendChild(face);
    root.appendChild(art);
    if (qr) root.appendChild(zoom);

    // The per-line actions live UNDER the card (rule 16: nothing removed, only moved off the face): tap a line to copy it, the arrow opens it.
    var panel = el('section', 'vc-panel');
    panel.setAttribute('aria-label', 'Copy or open a line of the card');
    var ul = el('ul', 'vc-fields');
    fields.forEach(function (fd) {
      var li = el('li');
      var b = el('button', 'vc-copy');
      b.type = 'button';
      b.setAttribute('aria-label', 'Copy ' + fd.label + ': ' + fd.copy);
      b.appendChild(el('small', 'vc-field-label', fd.label));
      b.appendChild(el('span', '', fd.text));
      b.insertAdjacentHTML('beforeend', COPY_SVG);
      b.addEventListener('click', function () {
        copyText(fd.copy).then(function () {
          b.dataset.done = '1'; setTimeout(function () { delete b.dataset.done; }, 1500);
          toast('Copied ' + fd.label + ': ' + fd.copy);
        }, function () { toast('Could not copy, select the text instead'); });
      });
      li.appendChild(b);
      if (fd.href) {
        var o = el('a', 'vc-open');
        o.href = fd.href; o.setAttribute('aria-label', 'Open ' + fd.label);
        if (/^https/.test(fd.href)) { o.target = '_blank'; o.rel = 'noopener'; }
        o.innerHTML = OPEN_SVG;
        li.appendChild(o);
      }
      ul.appendChild(li);
    });
    panel.appendChild(ul);
    root.appendChild(panel);

    var actions = el('div', 'vc-actions');
    if (vcfName) {
      var dl = el('a', 'vc-btn vc-btn--primary', 'Download .vcf');
      dl.href = pub + '/' + vcfName; dl.setAttribute('download', vcfName); dl.type = 'text/vcard';
      actions.appendChild(dl);
    }
    var vp = card.vcfPhoto && (manifest.vcfFiles || []).filter(function (v) { return v.id === card.vcfPhoto; })[0];
    if (vp) {
      var d2 = el('a', 'vc-btn', 'Download .vcf with photo');
      var n2 = vp.output.split('/').pop();
      d2.href = pub + '/' + n2; d2.setAttribute('download', n2); d2.type = 'text/vcard';
      actions.appendChild(d2);
    }
    root.appendChild(actions);
    toastEl = el('p', 'vc-toast'); toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
    root.appendChild(toastEl);
    root.appendChild(el('p', 'vc-hint', 'Tap a line of the list to copy it, the arrow opens it. Tap the QR to enlarge it, scan it or download the .vcf to add the contact.'));
    document.title = card.title + ' | ' + contact.displayName;
  }

  // #2048 the page says what it is doing: the shell's watchdog (vcard-*.html) reads this mark; a script that never ran leaves it unset and the
  // watchdog names the script. The card data has a time limit: a request that never answers shows why and a Retry, never an empty page.
  window.__vcardCard = 'running';
  var LOAD_MS = 10000;
  function failed(msg) {
    window.__vcardCard = 'failed';
    var root = document.getElementById('vcard');
    root.innerHTML = '';
    var p = el('p', 'vc-status', 'Could not load the card: ' + msg);
    p.setAttribute('role', 'status');
    p.dataset.state = 'failed';
    var again = el('button', 'vc-btn vc-retry', 'Retry');
    again.type = 'button';
    again.addEventListener('click', load);
    root.appendChild(p);
    root.appendChild(again);
  }
  function load() {
    var id = document.body.dataset.card;
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      if (ctl) ctl.abort();
      failed('qrcodes.json did not answer within ' + LOAD_MS / 1000 + ' s');
    }, LOAD_MS);
    fetch('./qrcodes.json', ctl ? { cache: 'no-store', signal: ctl.signal } : { cache: 'no-store' }).then(function (r) {
      if (r.ok === false) throw new Error('qrcodes.json answered ' + r.status);
      return r.json();
    }).then(function (m) {
      if (done) return;
      var card = (m.cards || []).filter(function (c) { return c.id === id; })[0];
      if (!card) throw new Error('card "' + id + '" not in qrcodes.json cards[]');
      build(m, card);
      done = true; clearTimeout(timer);
      window.__vcardCard = 'drawn';
    }).catch(function (e) {
      if (done) return;
      done = true; clearTimeout(timer);
      failed(e.message);
    });
  }
  load();
})();
