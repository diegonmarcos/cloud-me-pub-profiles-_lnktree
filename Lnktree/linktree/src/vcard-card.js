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
    if (contact.tel) f.push({ label: 'Phone', nowrap: true, text: contact.tel, copy: contact.tel, href: 'tel:' + contact.tel.replace(/\s+/g, '') });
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
    var art = el('article', 'vc-card');
    art.dataset.accent = card.id;
    art.setAttribute('aria-label', card.title + ': ' + contact.displayName);

    // #2019 the QR comes first in the DOM so that on a phone it floats at the right of the name and the first lines,
    // as in the owner's design; it is a button: a tap enlarges it to the card's width for scanning, a second tap restores it.
    if (qr) {
      var box = el('button', 'vc-qr');
      box.type = 'button';
      box.setAttribute('aria-pressed', 'false');
      box.setAttribute('aria-label', 'QR code of the ' + card.title + ' vCard, tap to enlarge');
      var img = el('img');
      img.src = pub + '/' + qr.output; img.width = 800; img.height = 800;
      img.alt = 'QR code of the ' + card.title + ' vCard: scan it to add ' + contact.displayName + ' to your contacts';
      box.appendChild(img);
      box.addEventListener('click', function () {
        var big = art.classList.toggle('vc-card--qr-big');
        box.setAttribute('aria-pressed', big ? 'true' : 'false');
      });
      art.appendChild(box);
    }
    var main = el('div', 'vc-main');
    main.appendChild(el('h1', 'vc-name', contact.displayName));
    var sub = [contact.title, contact.role].filter(Boolean);
    sub.forEach(function (t) { main.appendChild(el('p', 'vc-sub', t)); });
    var ul = el('ul', 'vc-fields');
    fieldsOf(contact, links).forEach(function (fd) {
      var li = el('li');
      var b = el('button', 'vc-copy');
      b.type = 'button';
      b.setAttribute('aria-label', 'Copy ' + fd.label + ': ' + fd.copy);
      b.appendChild(el('span', fd.nowrap ? 'vc-nowrap' : '', fd.text));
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
    main.appendChild(ul);
    art.appendChild(main);

    art.appendChild(el('div', 'vc-label', card.label || 'VCARD'));
    root.appendChild(art);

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
    root.appendChild(el('p', 'vc-hint', 'Tap a line to copy it, the arrow opens it. Tap the QR to enlarge it, scan it or download the .vcf to add the contact.'));
    document.title = card.title + ' | ' + contact.displayName;
  }

  var id = document.body.dataset.card;
  fetch('./qrcodes.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (m) {
    var card = (m.cards || []).filter(function (c) { return c.id === id; })[0];
    if (!card) throw new Error('card "' + id + '" not in qrcodes.json cards[]');
    build(m, card);
  }).catch(function (e) {
    document.getElementById('vcard').textContent = 'Could not load the card: ' + e.message;
  });
})();
