(function () {
  'use strict';

  var PolyKit = globalThis.PolyKit;
  if (!PolyKit || !PolyKit.buildThemeCSS) return;

  var ext = globalThis.chrome || globalThis.browser;
  var root = document.documentElement;
  var settings = PolyKit.cloneDefaults();
  var themeStyle = null;
  var customStyle = null;
  var perfStyle = null;
  var themeSheet = null;
  var customSheet = null;
  var perfSheet = null;
  var rootObserver = null;
  var headObserver = null;
  var applying = false;
  var movingCustom = false;
  var themeManaged = false;
  var fxManaged = false;
  var mediaQuery = globalThis.matchMedia ? globalThis.matchMedia('(prefers-color-scheme: dark)') : null;
  var defer = typeof queueMicrotask === 'function'
    ? queueMicrotask
    : function (fn) { setTimeout(fn, 0); };

  function canUseAdoptedSheets() {
    try {
      return !!(document.adoptedStyleSheets && typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype && CSSStyleSheet.prototype.replaceSync);
    } catch (e) { return false; }
  }

  function ensureSheet(which) {
    if (!canUseAdoptedSheets()) return null;
    try {
      if (which === 'theme') {
        if (!themeSheet) themeSheet = new CSSStyleSheet();
        return themeSheet;
      }
      if (!customSheet) customSheet = new CSSStyleSheet();
      return customSheet;
    } catch (e) { return null; }
  }

  function syncAdoptedSheets() {
    if (!canUseAdoptedSheets()) return;
    try {
      var current = Array.prototype.slice.call(document.adoptedStyleSheets || []);
      var next = current.filter(function (s) { return s !== themeSheet && s !== customSheet; });
      if (themeSheet) next.push(themeSheet);
      if (customSheet) next.push(customSheet);
      // Only write if changed to avoid churn
      var same = next.length === current.length;
      if (same) {
        for (var i = 0; i < next.length; i++) { if (next[i] !== current[i]) { same = false; break; } }
      }
      if (!same) document.adoptedStyleSheets = next;
    } catch (e) {}
  }

  function setSheetCSS(which, css) {
    var sheet = ensureSheet(which);
    if (!sheet) return false;
    try {
      sheet.replaceSync(css || '');
      syncAdoptedSheets();
      return true;
    } catch (e) { return false; }
  }

  function ensureStyles() {
    var host = document.head || root;
    if (!themeStyle) {
      themeStyle = document.createElement('style');
      themeStyle.id = 'polykit-theme';
      host.appendChild(themeStyle);
    }
    if (!customStyle) {
      customStyle = document.createElement('style');
      customStyle.id = 'polykit-custom';
      host.appendChild(customStyle);
    }
    if (document.head) promoteStyles();
  }

  function promoteStyles() {
    if (!document.head) return;
    if (themeStyle && themeStyle.parentNode !== document.head) document.head.appendChild(themeStyle);
    if (customStyle && customStyle.parentNode !== document.head) document.head.appendChild(customStyle);
    moveCustomStyleToEnd();
  }

  function moveCustomStyleToEnd() {
    if (!customStyle || !document.head || customStyle.parentNode !== document.head) return;
    if (customStyle === document.head.lastElementChild) return;
    movingCustom = true;
    document.head.appendChild(customStyle);
    movingCustom = false;
  }

  function desiredTheme() {
    if (settings.mode === 'light') return 'light';
    if (settings.mode === 'dark') return 'dark';
    if (settings.mode === 'system') return mediaQuery && mediaQuery.matches ? 'dark' : 'light';
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function updateMetaColor(theme) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    var tokens = PolyKit.resolveTheme(settings, theme);
    var color = tokens['--pw-theme-meta'];
    if (color && meta.getAttribute('content') !== color) meta.setAttribute('content', color);
  }

  function restoreSiteTheme() {
    if (!themeManaged) return;
    var stored = null;
    try { stored = localStorage.getItem('polyworld_theme'); } catch (e) {}
    var theme = stored === 'light' || stored === 'dark'
      ? stored
      : (mediaQuery && mediaQuery.matches ? 'dark' : 'light');
    if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
    themeManaged = false;
  }

  function restoreSiteEffects() {
    if (!fxManaged) return;
    var off = false;
    try { off = localStorage.getItem('polyworld_site_effects') === '0'; } catch (e) {}
    if (off) root.classList.add('pw-fx-off');
    else root.classList.remove('pw-fx-off');
    fxManaged = false;
  }

  function buildClassicRail() {
    function el(tag, attrs, children) {
      var node = document.createElement(tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          if (k === 'className') node.className = attrs[k];
          else if (k === 'text') node.textContent = attrs[k];
          else node.setAttribute(k, attrs[k]);
        });
      }
      (children || []).forEach(function (child) {
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      });
      return node;
    }

    var rail = el('aside', { id: 'pk-classic-rail', className: 'pk-classic-rail', 'aria-label': 'PolyWorld sidebar' });

    var balance = el('section', { className: 'pk-rail-section' }, [
      el('h2', { text: 'Balance' }),
      el('div', { className: 'pk-rail-balance', 'data-pk-rail-balance': '' })
    ]);

    function railLink(href, label, arrow) {
      return el('a', { className: 'pk-rail-link', href: href }, [
        label + ' ',
        el('span', { 'aria-hidden': 'true', text: arrow })
      ]);
    }

    var currency = el('section', { className: 'pk-rail-section' }, [
      el('h2', { text: 'Currency' }),
      railLink('/buy-bricks/', 'Buy Bricks', '+'),
      railLink('/buy-bux/', 'Buy Bux', '+'),
      railLink('/exchange/', 'Exchange', '\u203A'),
      railLink('/trading/', 'Trade Limiteds', '\u203A')
    ]);

    var gotw = el('section', { className: 'pk-rail-section' }, [
      el('h2', { text: 'Game of the Week' }),
      el('a', { className: 'pk-rail-card', href: '/gotw/' }, [
        el('strong', { text: 'Vote for next week' }),
        el('span', { className: 'pk-rail-note', text: 'Help pick the next GOTW winner.' })
      ])
    ]);

    var vote = el('section', { className: 'pk-rail-section' }, [
      el('h2', { text: 'Vote' }),
      railLink('/gotw/', 'Vote in this week\u2019s poll', '\u203A')
    ]);

    var chat = el('section', { className: 'pk-rail-section' }, [
      el('h2', { text: 'Chat' }),
      el('button', { className: 'pk-rail-link', type: 'button', 'data-pk-chat': '' }, [
        'Open chat ',
        el('span', { 'aria-hidden': 'true', text: '\u203A' })
      ])
    ]);

    rail.appendChild(balance);
    rail.appendChild(currency);
    rail.appendChild(gotw);
    rail.appendChild(vote);
    rail.appendChild(chat);
    return rail;
  }

  var BALANCE_SELECTORS = [
    '.home-hero-currency',
    '.pw-balance',
    '.pw-nav-balance',
    '.pw-nav-currency',
    '.pw-nav-currency-menu',
    '.pw-nav-currency-btn',
    '[data-pw-balance]',
    '.balance-amount',
    '.currency-balance'
  ];

  function balanceText(node) {
    return (node && node.textContent ? node.textContent : '').replace(/\s+/g, ' ').trim();
  }

  function findBalanceNodes() {
    var nodes = [];
    var seen = [];
    function add(node) {
      if (!node || node.closest('#pk-classic-rail') || seen.indexOf(node) > -1) return;
      var text = balanceText(node);
      if (!text) return;
      if (/^(sign in|log in|login)/i.test(text)) return;
      seen.push(node);
      nodes.push(node);
    }

    // Preferred: the nav currency container (its HTML already carries live balances)
    var navContainer = document.querySelector('.pw-nav-currency');
    if (navContainer && navContainer.querySelector('.pw-nav-currency-btn')) {
      add(navContainer);
      if (nodes.length) return nodes;
    }

    // Otherwise use the individual nav currency buttons
    var navButtons = document.querySelectorAll('.pw-nav-currency-btn');
    if (navButtons.length) {
      Array.prototype.forEach.call(navButtons, add);
      if (nodes.length) return nodes;
    }

    for (var i = 0; i < BALANCE_SELECTORS.length; i++) {
      var node = document.querySelector(BALANCE_SELECTORS[i]);
      if (!node) continue;
      if (node.children && node.children.length) {
        Array.prototype.forEach.call(node.children, add);
      } else {
        add(node);
      }
      if (nodes.length) return nodes;
    }
    return nodes;
  }

  function refreshClassicRail(rail) {
    var slot = rail.querySelector('[data-pk-rail-balance]');
    if (slot) {
      var nodes = findBalanceNodes();
      if (nodes.length) {
        var frag = document.createDocumentFragment();
        nodes.forEach(function (source) {
          frag.appendChild(source.cloneNode(true));
        });
        slot.replaceChildren(frag);
        slot.setAttribute('data-ready', '1');
        slot.setAttribute('data-has-balance', '1');
        slot.removeAttribute('data-timed-out');
      } else if (!slot.getAttribute('data-timed-out')) {
        while (slot.firstChild) slot.removeChild(slot.firstChild);
        var note = document.createElement('span');
        note.className = 'pk-rail-note';
        note.textContent = 'Loading balances…';
        slot.appendChild(note);
        slot.setAttribute('data-ready', '0');
      }
    }

    var chat = rail.querySelector('[data-pk-chat]');
    if (chat && !chat.getAttribute('data-ready')) {
      chat.setAttribute('data-ready', '1');
      chat.addEventListener('click', function () {
        var bar = document.querySelector('#chat-friends-bar .chat-bar-header');
        if (bar) {
          bar.click();
          return;
        }
        var widget = document.getElementById('chat-widget');
        if (widget) widget.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    }

    // Retry while the balance hasn't appeared yet (logged-in balance can load async)
    if (slot && !slot.getAttribute('data-has-balance')) {
      if (!rail._pkBalanceTimer) {
        var attempts = 0;
        rail._pkBalanceTimer = setInterval(function () {
          var el = document.getElementById('pk-classic-rail');
          if (!el || !document.body.contains(el) || el !== rail) {
            clearInterval(rail._pkBalanceTimer);
            rail._pkBalanceTimer = null;
            return;
          }
          var s = el.querySelector('[data-pk-rail-balance]');
          if (s && s.getAttribute('data-has-balance')) {
            clearInterval(rail._pkBalanceTimer);
            rail._pkBalanceTimer = null;
            return;
          }
          attempts++;
          refreshClassicRail(el);
          if (attempts > 40) {
            clearInterval(rail._pkBalanceTimer);
            rail._pkBalanceTimer = null;
            if (s && !s.getAttribute('data-has-balance')) {
              s.setAttribute('data-ready', '1');
              s.setAttribute('data-timed-out', '1');
              while (s.firstChild) s.removeChild(s.firstChild);
              var n = document.createElement('span');
              n.className = 'pk-rail-note';
              n.textContent = 'Sign in to see your balances.';
              s.appendChild(n);
            }
          }
        }, 1500);
      }
    }
  }

  function updateClassicRail() {
    var existing = document.getElementById('pk-classic-rail');
    if (!settings.enabled || !settings.classic || isPlayPage() || !document.body) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      existing = buildClassicRail();
      document.body.appendChild(existing);
    }
    refreshClassicRail(existing);
  }

  function isSettingsPage() {
    return /^\/settings\/?$/.test(location.pathname);
  }

  function isPlayPage() {
    return /\/play\//.test(location.pathname);
  }

  function injectSettingsEntry() {
    if (!document.body) return;
    var existing = document.getElementById('pk-settings-entry');
    if (!isSettingsPage()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    var card = document.createElement('section');
    card.id = 'pk-settings-entry';
    card.style.cssText = 'margin:16px 0;padding:0;background:var(--pw-panel,#1b1e22);color:var(--pw-ink,#f2f4f6);border:1px solid var(--pw-line,#31363d);border-radius:var(--pw-radius,8px);overflow:hidden;';

    var head = document.createElement('div');
    head.style.cssText = 'padding:14px 16px;border-bottom:1px solid var(--pw-line,#31363d);';

    var h = document.createElement('h2');
    h.textContent = 'PolyKit Settings';
    h.style.cssText = 'margin:0 0 4px;font:700 18px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--pw-ink,#f2f4f6);';

    var p = document.createElement('p');
    p.textContent = 'Customize PolyWorld\'s appearance and utilities. Changes sync with the PolyKit popup.';
    p.style.cssText = 'margin:0;font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--pw-muted,#9aa3ad);';

    head.appendChild(h);
    head.appendChild(p);

    var frame = document.createElement('iframe');
    frame.id = 'pk-settings-frame';
    frame.title = 'PolyKit settings';
    var src = ext && ext.runtime && ext.runtime.getURL ? ext.runtime.getURL('popup/popup.html') : '';
    frame.src = src;
    frame.style.cssText = 'display:block;width:100%;height:720px;border:0;background:var(--pw-bg,#121417);';
    frame.loading = 'lazy';

    card.appendChild(head);
    card.appendChild(frame);

    // Prefer placing inside the main settings content area (append so it's visible when scrolling down)
    var target = document.querySelector('.settings-page, .settings, [data-settings], main .pw-shell, main, .pw-main .pw-shell, .pw-main');
    if (target) {
      target.appendChild(card);
    } else {
      document.body.appendChild(card);
    }
  }

  // --- Secret location warning test button (/profile/215/) ---
  // Never renders the warning on the website; it flags the toolbar extension menu
  // to show #languagePingHint near the Language setting for 50 seconds.
  var LOCATION_WARNING_TEST_KEY = 'polykit.testLocationWarningUntil';
  var LOCATION_WARNING_DURATION_MS = 50000;

  function ensureLocationWarningTestStyle() {
    if (!document.head) return;
    var styleEl = document.getElementById('pk-location-warning-test-style');
    if (styleEl && styleEl.parentNode === document.head) return;
    if (styleEl) styleEl.remove();
    styleEl = document.createElement('style');
    styleEl.id = 'pk-location-warning-test-style';
    styleEl.textContent = [
      'html body #pk-location-warning-test {',
      '  position: relative !important; left: auto !important; right: auto !important; bottom: auto !important;',
      '  clear: both !important; box-sizing: border-box !important; display: block !important;',
      '  width: 100% !important; height: auto !important; max-width: none !important;',
      '  margin: 0 !important; padding: 12px 16px 48px 16px !important;',
      '  transform: none !important; z-index: 2 !important;',
      '}',
      '@media (min-width: 1180px) {',
      '  html[data-polykit-mode="twenty-six-six"] body #pk-location-warning-test {',
      '    padding: 12px calc(var(--pk-classic-rail, 300px) + 16px) 48px calc(var(--pk-classic-nav, 190px) + 16px) !important;',
      '  }',
      '}',
      'html body #pk-location-warning-test-btn {',
      '  display: inline-block !important; margin: 0 !important; padding: 3px 7px !important;',
      '  font: 11px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif !important; font-weight: 500 !important;',
      '  letter-spacing: normal !important; text-transform: none !important;',
      '  border-radius: 4px !important; border: 1px solid var(--pw-line, #31363d) !important;',
      '  background: var(--pw-panel, #1b1e22) !important; color: var(--pw-muted, #9aa3ad) !important;',
      '  opacity: 0.85 !important; cursor: pointer !important;',
      '}',
      'html body #pk-location-warning-test-btn:hover { opacity: 1 !important; color: var(--pw-ink, #f2f4f6) !important; }'
    ].join('\n');
    document.head.appendChild(styleEl);
  }

  function isLocationWarningTestPage() {
    return /^\/profile\/215\/?$/.test(location.pathname);
  }

  function updateLocationWarningTest() {
    var existing = document.getElementById('pk-location-warning-test');
    if (!settings.enabled || !isLocationWarningTestPage()) {
      if (existing) existing.remove();
      var styleEl = document.getElementById('pk-location-warning-test-style');
      if (styleEl) styleEl.remove();
      return;
    }
    if (!document.body) return;
    ensureLocationWarningTestStyle();
    if (existing && existing.parentNode === document.body && document.getElementById('pk-location-warning-test-btn')) return;
    if (existing) existing.remove();

    var wrap = document.createElement('div');
    wrap.id = 'pk-location-warning-test';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'pk-location-warning-test-btn';
    btn.textContent = 'test location warning';
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (!ext || !ext.storage || !ext.storage.local || !ext.storage.local.set) return;
      var payload = {};
      payload[LOCATION_WARNING_TEST_KEY] = Date.now() + LOCATION_WARNING_DURATION_MS;
      try { ext.storage.local.set(payload, function () {}); } catch (e) {}
    });

    wrap.appendChild(btn);
    document.body.appendChild(wrap);
  }

  // --- Site translation ---
  // es/de/tr/pt/pt-BR go through the LibreTranslate API; en-GB stays local (spelling only).
  function toBritishSpelling(text) {
    return PolyKit.toBritishSpelling ? PolyKit.toBritishSpelling(text) : text;
  }

  var i18nOriginals = new WeakMap();
  var i18nAttrOriginals = new WeakMap();
  var i18nObserver = null;
  var i18nApplying = 0;
  var i18nPending = false;
  var i18nFlushLang = null;
  var i18nPendingNodes = [];
  var i18nPendingAttrs = [];

  function runWithI18nApplying(fn) {
    i18nApplying++;
    try { return fn(); }
    finally {
      // MutationObserver callbacks run as microtasks after DOM writes, so the
      // guard is released on a later microtask rather than synchronously.
      Promise.resolve().then(function () { i18nApplying = Math.max(0, i18nApplying - 1); });
    }
  }

  function getI18nLang() {
    return settings && settings.enabled && !isPlayPage() ? (settings.language || 'en-US') : 'en-US';
  }

  function isI18nActive() {
    var lang = getI18nLang();
    return lang === 'en-GB' || !!PolyKit.apiTargetFor(lang);
  }

  function shouldSkipI18nNode(node) {
    if (!node || !node.parentElement) return true;
    var el = node.parentElement;
    if (el.closest('#pk-settings-entry, #pk-settings-frame, #pk-classic-rail, #pk-location-warning-test, #polykit-theme, #polykit-custom, script, style, noscript, textarea, input, code, pre')) return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function withTranslatedValue(original, translated) {
    if (!translated || translated === original) return original;
    var trimmed = original.trim();
    if (!trimmed) return original;
    if (original === trimmed) return translated;
    return original.replace(trimmed, function () { return translated; });
  }

  function resetI18nQueue(lang) {
    if (i18nFlushLang !== lang) {
      i18nFlushLang = lang;
      i18nPendingNodes = [];
      i18nPendingAttrs = [];
    }
  }

  function queueI18nNode(node, original, lang) {
    resetI18nQueue(lang);
    i18nPendingNodes.push({ node: node, original: original });
  }

  function queueI18nAttr(el, attr, original, lang) {
    resetI18nQueue(lang);
    i18nPendingAttrs.push({ el: el, attr: attr, original: original });
  }

  function flushI18nApi(lang) {
    if (!PolyKit.apiTargetFor(lang) || i18nFlushLang !== lang) return;
    var nodes = i18nPendingNodes;
    var attrs = i18nPendingAttrs;
    i18nPendingNodes = [];
    i18nPendingAttrs = [];

    var strings = [];
    var seen = Object.create(null);
    function add(text) {
      if (!PolyKit.isTranslatableText(text)) return;
      var trimmed = text.trim();
      if (seen[trimmed]) return;
      if (PolyKit.getApiTranslation(trimmed, lang)) return;
      seen[trimmed] = true;
      strings.push(trimmed);
    }
    nodes.forEach(function (entry) { add(entry.original); });
    attrs.forEach(function (entry) { add(entry.original); });
    if (!strings.length) return;

    PolyKit.translateStrings(strings, lang).then(function (map) {
      if (getI18nLang() !== lang) return;
      var missing = 0;
      runWithI18nApplying(function () {
        nodes.forEach(function (entry) {
          if (!i18nOriginals.has(entry.node) || i18nOriginals.get(entry.node) !== entry.original) return;
          var translated = map[entry.original.trim()] || PolyKit.getApiTranslation(entry.original.trim(), lang);
          if (!translated) { missing++; return; }
          var next = withTranslatedValue(entry.original, translated);
          if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
        });
        attrs.forEach(function (entry) {
          var originals = i18nAttrOriginals.get(entry.el);
          if (!originals || originals[entry.attr] !== entry.original) return;
          var translated = map[entry.original.trim()] || PolyKit.getApiTranslation(entry.original.trim(), lang);
          if (!translated) { missing++; return; }
          var next = withTranslatedValue(entry.original, translated);
          if (entry.el.getAttribute(entry.attr) !== next) entry.el.setAttribute(entry.attr, next);
        });
      });
      // If some strings were left untranslated (cap/cooldown), retry later.
      if (missing && getI18nLang() === lang) {
        setTimeout(function () {
          if (getI18nLang() === lang && isI18nActive()) scheduleI18n();
        }, 4000);
      }
    }).catch(function () {});
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var original = i18nOriginals.has(node) ? i18nOriginals.get(node) : node.nodeValue;
    if (!i18nOriginals.has(node)) i18nOriginals.set(node, original);

    var lang = getI18nLang();
    if (!isI18nActive() || shouldSkipI18nNode(node)) {
      if (node.nodeValue !== original) node.nodeValue = original;
      return;
    }

    var next = original;
    if (lang === 'en-GB') {
      next = toBritishSpelling(original);
    } else {
      var trimmed = original.trim();
      var cached = PolyKit.getApiTranslation(trimmed, lang);
      if (cached) {
        next = withTranslatedValue(original, cached);
      } else if (PolyKit.isTranslatableText(trimmed)) {
        if (node.nodeValue !== original) node.nodeValue = original;
        queueI18nNode(node, original, lang);
        return;
      }
    }

    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateElementAttrs(el, lang, apiLang) {
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return;
    if (el.closest && el.closest('#pk-settings-entry, #pk-settings-frame, #pk-classic-rail, #pk-location-warning-test, #polykit-theme, #polykit-custom')) return;
    if (el.isContentEditable) return;
    var attrs = ['placeholder', 'title', 'aria-label', 'value'];
    var originals = i18nAttrOriginals.get(el);
    if (!originals) { originals = {}; i18nAttrOriginals.set(el, originals); }
    for (var ai = 0; ai < attrs.length; ai++) {
      var attr = attrs[ai];
      if (attr === 'value' && tag !== 'INPUT' && tag !== 'BUTTON') continue;
      if (!el.hasAttribute(attr)) continue;
      var v = el.getAttribute(attr);
      if (!(attr in originals)) originals[attr] = v;
      var ov = originals[attr];
      var next = ov;
      if (lang === 'en-GB' && ov) {
        next = toBritishSpelling(ov);
      } else if (apiLang && ov) {
        var trimmedAttr = ov.trim();
        var cachedAttr = PolyKit.getApiTranslation(trimmedAttr, lang);
        if (cachedAttr) {
          next = withTranslatedValue(ov, cachedAttr);
        } else if (PolyKit.isTranslatableText(trimmedAttr)) {
          if (el.getAttribute(attr) !== ov) el.setAttribute(attr, ov);
          queueI18nAttr(el, attr, ov, lang);
          continue;
        }
      }
      if (el.getAttribute(attr) !== next) el.setAttribute(attr, next);
    }
  }

  function translateTree(rootNode) {
    if (!rootNode) return;
    if (rootNode.nodeType === 3) { translateTextNode(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) return;
    var lang = getI18nLang();
    var apiLang = PolyKit.apiTargetFor(lang);
    if (apiLang) resetI18nQueue(lang);

    if (rootNode.nodeType === 1) translateElementAttrs(rootNode, lang, apiLang);
    var walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
    var n; var count = 0;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 1) translateElementAttrs(n, lang, apiLang);
      else translateTextNode(n);
      if (++count > 4000) break; // safety cap per pass
    }
    if (apiLang) flushI18nApi(lang);
  }

  function applyI18n() {
    if (!document.body) return;
    runWithI18nApplying(function () {
      try { translateTree(document.body); } catch (e) {}
    });
  }

  function scheduleI18n() {
    if (i18nPending) return;
    i18nPending = true;
    setTimeout(function () {
      i18nPending = false;
      if (isI18nActive()) applyI18n();
    }, 600);
  }

  function setupI18nObserver() {
    if (i18nObserver || !document.body) return;
    i18nObserver = new MutationObserver(function (records) {
      if (i18nApplying || !isI18nActive()) return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === 'characterData') {
          // Site updated this text node; treat current value as the new original.
          i18nOriginals.delete(r.target);
          if (getI18nLang() === 'en-GB') {
            runWithI18nApplying(function () {
              try { translateTextNode(r.target); } catch (e) {}
            });
          } else {
            scheduleI18n();
          }
        } else if (r.addedNodes && r.addedNodes.length) {
          scheduleI18n();
          return;
        }
      }
    });
    i18nObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stripProfileThemes() {
    if (!settings.enabled || !settings.hideProfileThemes || isPlayPage()) return;
    var nodes = document.querySelectorAll('.profile-shell.has-profile-theme');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      node.classList.remove('has-profile-theme', 'has-profile-bg', 'is-pt-dimmed');
      var props = ['--rd-bg','--rd-panel','--rd-soft','--rd-line','--rd-ink','--rd-ink-soft','--rd-muted','--rd-lime','--rd-lime-hot','--rd-lime-deep','--rd-wash','--rd-lime-wash','--pw-bg','--pw-lime','--pw-lime-hover','--pw-ink','--pw-muted','--pw-soft','--pw-panel','--pw-line','--pt-bg-text','--pt-bg-text-muted','--pt-bg-image','--pt-bg-overlay','--pt-bg-size','--pt-bg-repeat'];
      for (var j = 0; j < props.length; j++) node.style.removeProperty(props[j]);
      if (!node.getAttribute('style') || !node.getAttribute('style').trim()) node.removeAttribute('style');
      var toRemove = [];
      for (var k = 0; k < node.attributes.length; k++) {
        var name = node.attributes[k].name;
        if (name.indexOf('data-pt-') === 0) toRemove.push(name);
      }
      for (var a = 0; a < toRemove.length; a++) node.removeAttribute(toRemove[a]);
    }
    var extras = document.querySelectorAll('.pw-pt-dim-toggle, .pw-pt-bright-overlay');
    for (var r = 0; r < extras.length; r++) {
      if (extras[r] && extras[r].parentNode) extras[r].parentNode.removeChild(extras[r]);
    }
  }

  var profileThemeObserver = null;
  function setupProfileThemeObserver() {
    if (profileThemeObserver || !document.body) return;
    profileThemeObserver = new MutationObserver(function () {
      if (!settings.enabled || !settings.hideProfileThemes || isPlayPage()) return;
      if (document.querySelector('.profile-shell.has-profile-theme, .pw-pt-dim-toggle, .pw-pt-bright-overlay')) {
        stripProfileThemes();
      }
    });
    profileThemeObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  var PERF_CSS = [
    '/* PolyKit web play performance mode */',
    'html[data-polykit-perf="on"] .pw-nav,',
    'html[data-polykit-perf="on"] .pw-footer,',
    'html[data-polykit-perf="on"] .pw-site-banner,',
    'html[data-polykit-perf="on"] #chat-friends-bar,',
    'html[data-polykit-perf="on"] #chat-widget,',
    'html[data-polykit-perf="on"] .pk-classic-rail { display: none !important; }',
    'html[data-polykit-perf="on"] body { padding-top: 0 !important; }',
    'html[data-polykit-perf="on"] .pw-main { min-height: 100dvh !important; }',
    'html[data-polykit-perf="on"] *,',
    'html[data-polykit-perf="on"] *::before,',
    'html[data-polykit-perf="on"] *::after {',
    '  animation-duration: 0s !important;',
    '  animation-delay: 0s !important;',
    '  transition-duration: 0s !important;',
    '  transition-delay: 0s !important;',
    '  scroll-behavior: auto !important;',
    '}',
    'html[data-polykit-perf="on"] * {',
    '  box-shadow: none !important;',
    '  text-shadow: none !important;',
    '  backdrop-filter: none !important;',
    '  -webkit-backdrop-filter: none !important;',
    '}'
  ].join('\n');

  function ensurePerfStyle() {
    if (!perfStyle) {
      perfStyle = document.createElement('style');
      perfStyle.id = 'polykit-perf';
    }
    var host = document.head || root;
    if (perfStyle.parentNode !== host) host.appendChild(perfStyle);
    return perfStyle;
  }

  function applyPerfMode() {
    var active = !!(settings.enabled && settings.webPlayPerformance && isPlayPage());
    if (active) {
      ensurePerfStyle();
      if (perfStyle.textContent !== PERF_CSS) perfStyle.textContent = PERF_CSS;
      if (root.getAttribute('data-polykit-perf') !== 'on') root.setAttribute('data-polykit-perf', 'on');
      if (!root.classList.contains('pw-fx-off')) root.classList.add('pw-fx-off');
      fxManaged = true;
    } else {
      if (root.hasAttribute('data-polykit-perf')) root.removeAttribute('data-polykit-perf');
      if (perfStyle && perfStyle.textContent) perfStyle.textContent = '';
      // On play pages there is no customization pass to restore effects, so do it here.
      if (isPlayPage() && (!settings.enabled || !settings.reduceEffects)) {
        var off = false;
        try { off = localStorage.getItem('polyworld_site_effects') === '0'; } catch (e) {}
        if (!off) root.classList.remove('pw-fx-off');
        fxManaged = false;
      }
    }
  }

  function syncFontLink() {
    var existing = document.getElementById('polykit-font-link');
    var wanted = '';
    if (settings.enabled && !isPlayPage()) {
      var font = PolyKit.getFont(settings.font, settings.customFontName);
      if (font && font.google) wanted = 'https://fonts.googleapis.com/css2?family=' + font.google + '&display=swap';
    }
    if (!wanted) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing && existing.getAttribute('href') === wanted) return;
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var link = document.createElement('link');
    link.id = 'polykit-font-link';
    link.rel = 'stylesheet';
    link.href = wanted;
    (document.head || document.documentElement).appendChild(link);
  }

  function applyStored(value) {
    var previousMode = settings.mode;
    settings = PolyKit.normalizeSettings(value);
    ensureStyles();

    applying = true;

    var customizationActive = settings.enabled && !isPlayPage();

    if (!customizationActive) {
      restoreSiteTheme();
      restoreSiteEffects();
      root.removeAttribute('data-polykit');
      root.removeAttribute('data-polykit-compact');
      root.removeAttribute('data-polykit-bold');
      root.removeAttribute('data-polykit-mode');
      setSheetCSS('theme', '');
      setSheetCSS('custom', '');
      if (themeStyle) themeStyle.textContent = '';
      if (customStyle) customStyle.textContent = '';
      syncFontLink();
      updateClassicRail();
      updateLocationWarningTest();
      applyPerfMode();
      applyI18n();
      applying = false;
      return;
    }

    root.setAttribute('data-polykit', 'on');
    root.setAttribute('data-polykit-compact', settings.compact ? 'on' : 'off');
    root.setAttribute('data-polykit-bold', settings.boldText ? 'on' : 'off');
    if (settings.classic) root.setAttribute('data-polykit-mode', 'twenty-six-six');
    else root.removeAttribute('data-polykit-mode');

    if (settings.mode === 'site') {
      if (previousMode !== 'site') restoreSiteTheme();
    } else {
      var wanted = desiredTheme();
      if (root.getAttribute('data-theme') !== wanted) root.setAttribute('data-theme', wanted);
      themeManaged = true;
    }

    if (settings.reduceEffects) {
      if (!root.classList.contains('pw-fx-off')) root.classList.add('pw-fx-off');
      fxManaged = true;
    } else if (fxManaged) {
      restoreSiteEffects();
    }

    var themeCSS = PolyKit.buildThemeCSS(settings);
    var userCSS = settings.customCSS || '';
    // Apply via adoptedStyleSheets when possible (bypasses page CSP). Also keep <style> tags as fallback.
    setSheetCSS('theme', themeCSS);
    setSheetCSS('custom', userCSS);
    if (themeStyle) {
      if (!themeStyle.parentNode) (document.head || root).appendChild(themeStyle);
      themeStyle.textContent = themeCSS;
    }
    if (customStyle) {
      if (!customStyle.parentNode) (document.head || root).appendChild(customStyle);
      customStyle.textContent = userCSS;
    }
    moveCustomStyleToEnd();
    syncAdoptedSheets();
    updateMetaColor(desiredTheme());
    syncFontLink();
    updateClassicRail();
    updateLocationWarningTest();
    stripProfileThemes();
    applyPerfMode();
    applyI18n();

    applying = false;
  }

  function setupRootObserver() {
    if (rootObserver) return;
    rootObserver = new MutationObserver(function () {
      if (applying || !settings.enabled || isPlayPage()) return;

      applying = true;
      if (settings.mode !== 'site') {
        var wanted = desiredTheme();
        if (root.getAttribute('data-theme') !== wanted) root.setAttribute('data-theme', wanted);
      } else {
        updateMetaColor(desiredTheme());
      }

      if (settings.reduceEffects && !root.classList.contains('pw-fx-off')) {
        root.classList.add('pw-fx-off');
        fxManaged = true;
      }
      if (!settings.reduceEffects && fxManaged && root.classList.contains('pw-fx-off')) {
        restoreSiteEffects();
      }
      applying = false;
    });
    rootObserver.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  }

  function setupHeadObserver() {
    if (headObserver || !document.head) return;
    headObserver = new MutationObserver(function (records) {
      if (applying || movingCustom || !settings.enabled) return;
      var perfActive = !!(settings.webPlayPerformance && isPlayPage());
      if (isPlayPage() && !perfActive) return;
      var needsEnsure = false;
      var addedSomething = false;
      for (var i = 0; i < records.length; i++) {
        var record = records[i];
        if (record.removedNodes && record.removedNodes.length) {
          for (var j = 0; j < record.removedNodes.length; j++) {
            var rn = record.removedNodes[j];
            if (rn === themeStyle || rn === customStyle || rn === perfStyle) { needsEnsure = true; break; }
          }
        }
        if (!addedSomething && record.addedNodes && record.addedNodes.length) {
          for (var k = 0; k < record.addedNodes.length; k++) {
            var an = record.addedNodes[k];
            if (an.nodeType === 1 && an !== customStyle && an !== themeStyle && an !== perfStyle) { addedSomething = true; break; }
          }
        }
        if (needsEnsure && addedSomething) break;
      }
      if (needsEnsure) {
        applying = true;
        if (!isPlayPage()) {
          if (themeStyle && !themeStyle.parentNode) document.head.appendChild(themeStyle);
          if (customStyle && !customStyle.parentNode) document.head.appendChild(customStyle);
          syncAdoptedSheets();
        }
        if (perfActive && perfStyle && !perfStyle.parentNode) document.head.appendChild(perfStyle);
        applying = false;
      }
      if (addedSomething || needsEnsure) defer(function () {
        if (!isPlayPage()) { moveCustomStyleToEnd(); syncAdoptedSheets(); }
        if (perfActive && perfStyle && perfStyle.parentNode && document.head && perfStyle.parentNode !== document.head) {
          document.head.appendChild(perfStyle);
        }
      });
    });
    headObserver.observe(document.head, { childList: true });
  }

  function waitForRoot(callback) {
    if (document.documentElement) {
      root = document.documentElement;
      callback();
      return;
    }
    var observer = new MutationObserver(function () {
      if (!document.documentElement) return;
      observer.disconnect();
      root = document.documentElement;
      callback();
    });
    observer.observe(document, { childList: true });
  }

  function setupNavigationWatch() {
    var last = location.href;
    function check() {
      if (location.href === last) return;
      last = location.href;
      // Re-apply because /play/ pages must not be customized
      applyStored(settings);
      // Defer to allow the page to render its settings content
      setTimeout(injectSettingsEntry, 50);
      setTimeout(injectSettingsEntry, 400);
      setTimeout(updateLocationWarningTest, 50);
      setTimeout(updateLocationWarningTest, 400);
    }
    window.addEventListener('popstate', check);
    try {
      var push = history.pushState;
      var replace = history.replaceState;
      history.pushState = function () { var r = push.apply(this, arguments); check(); return r; };
      history.replaceState = function () { var r = replace.apply(this, arguments); check(); return r; };
    } catch (e) {}
    setInterval(function () { check(); updateLocationWarningTest(); }, 1000);
  }

  function start() {
    ensureStyles();
    setupRootObserver();
    setupHeadObserver();
    applyStored(PolyKit.DEFAULT_SETTINGS);
    setupNavigationWatch();

    if (ext && ext.storage && ext.storage.local && ext.storage.local.get) {
      try {
        ext.storage.local.get(PolyKit.SETTINGS_KEY, function (data) {
          applyStored(data && data[PolyKit.SETTINGS_KEY] ? data[PolyKit.SETTINGS_KEY] : PolyKit.DEFAULT_SETTINGS);
        });
      } catch (e) {}
    }

    if (ext && ext.storage && ext.storage.onChanged) {
      try {
        ext.storage.onChanged.addListener(function (changes, areaName) {
          if (areaName === 'local' && changes[PolyKit.SETTINGS_KEY]) {
            applyStored(changes[PolyKit.SETTINGS_KEY].newValue);
          }
        });
      } catch (e) {}
    }

    if (mediaQuery) {
      var onThemeChange = function () {
        if (settings.enabled && settings.mode === 'system') applyStored(settings);
      };
      if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onThemeChange);
      else if (mediaQuery.addListener) mediaQuery.addListener(onThemeChange);
    }

    function onDomReady() {
      ensureStyles();
      promoteStyles();
      setupHeadObserver();
      setupI18nObserver();
      setupProfileThemeObserver();
      updateMetaColor(desiredTheme());
      updateClassicRail();
      syncFontLink();
      stripProfileThemes();
      applyPerfMode();
      injectSettingsEntry();
      updateLocationWarningTest();
      applyI18n();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onDomReady);
    else onDomReady();
  }

  waitForRoot(start);
})();
