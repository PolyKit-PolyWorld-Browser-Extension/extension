(function () {
  'use strict';

  var PolyKit = globalThis.PolyKit;
  var FILTER_API_URL = 'https://polyworld.games/api/filter.php'; //bruh
  var DEBOUNCE_MS = 220;
  var MAX_CACHE_SIZE = 250;

  var overlay = null;
  var overlayInner = null;
  var activeField = null;
  var activeKind = null; // 'field' | 'editable'
  var raf = 0;
  var debounceTimer = 0;
  var requestSeq = 0;
  var styleEl = null;
  var highlightSupported = typeof globalThis.Highlight === 'function' && !!globalThis.CSS && !!CSS.highlights;
  var HIGHLIGHT_NAME = 'pw-profanity';
  var enabled = true;
  var settingEnabled = true;
  var lastSeenHref = location.href;
  var ext = globalThis.chrome || globalThis.browser;
  var SETTINGS_KEY = (PolyKit && PolyKit.SETTINGS_KEY) || 'polykit.settings.v1';

  // Cache for filter
  var filterCache = new Map();
  var inFlight = new Map();

  function setCache(key, val) {
    if (filterCache.size >= MAX_CACHE_SIZE) {
      var oldest = filterCache.keys().next().value;
      filterCache.delete(oldest);
    }
    filterCache.set(key, val);
  }

  function isFilterAllowedPage() {
    try {
      if (location.protocol !== 'https:') return false;
      if (String(location.hostname || '').toLowerCase() !== 'polyworld.games') return false;
      var path = location.pathname || '/';
      if (path === '/forum' || path.indexOf('/forum/') === 0) return true;
      if (path === '/settings' || path.indexOf('/settings/') === 0) return true;
      if (path.indexOf('/profile') === 0) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function fetchFiltered(text) {
    if (!enabled || !isFilterAllowedPage()) return Promise.resolve(text);
    if (!text || !text.trim()) return Promise.resolve(text);
    if (filterCache.has(text)) return Promise.resolve(filterCache.get(text));
    if (inFlight.has(text)) return inFlight.get(text);

    var url = FILTER_API_URL + '?text=' + encodeURIComponent(text);
    var req = fetch(url, {
      method: 'GET',
      credentials: 'include'
    })
      .then(function (res) {
        if (!res.ok) throw new Error('Filter API HTTP ' + res.status);
        return res.text();
      })
      .then(function (filtered) {
        setCache(text, filtered);
        inFlight.delete(text);
        return filtered;
      })
      .catch(function () {
        inFlight.delete(text);
        return text;
      });

    inFlight.set(text, req);
    return req;
  }

  function findFilteredSpans(original, filtered) {
    var spans = [];
    if (!original || !filtered || original === filtered) return spans;

    
    if (original.length === filtered.length) {
      var inSpan = false;
      var spanStart = 0;
      for (var i = 0; i < original.length; i++) {
        var isMasked = filtered[i] === '#' && original[i] !== '#';
        if (isMasked && !inSpan) {
          inSpan = true;
          spanStart = i;
        } else if (!isMasked && inSpan) {
          spans.push([spanStart, i]);
          inSpan = false;
        }
      }
      if (inSpan) spans.push([spanStart, original.length]);
      return spans;
    }

    // If the site did trimming or smth
    var oi = 0;
    var fi = 0;
    while (oi < original.length && fi < filtered.length) {
      if (original[oi] === filtered[fi]) {
        oi++;
        fi++;
        continue;
      }

      if (filtered[fi] === '#') {
        var start = oi;
        while (fi < filtered.length && filtered[fi] === '#') {
          fi++;
        }
        if (fi >= filtered.length) {
          oi = original.length;
        } else {
          var nextSync = original.indexOf(filtered[fi], oi);
          oi = nextSync === -1 ? original.length : nextSync;
        }
        if (oi > start) {
          spans.push([start, oi]);
          continue;
        }
      }

      oi++;
      fi++;
    }

    return spans;
  }

  function ensureStyle() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'polykit-profanity-style';
    styleEl.textContent =
      '.pw-pf-hit{background:rgba(255,64,64,.30)!important;box-shadow:inset 0 -2px 0 #ff3b30!important;border-radius:2px!important;color:transparent!important;-webkit-text-fill-color:transparent!important;}' +
      '::highlight(pw-profanity){background-color:rgba(255,64,64,.35);color:inherit;text-decoration-line:underline;text-decoration-color:#ff3b30;text-decoration-thickness:2px;}';
    (document.head || document.documentElement).appendChild(styleEl);
  }

  function isTextInput(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'TEXTAREA') return !el.disabled && !el.readOnly;
    if (tag !== 'INPUT') return false;
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['text', 'search', 'email', 'url', 'tel', 'number', ''].indexOf(type) > -1 && !el.disabled && !el.readOnly;
  }

  function getEditableRoot(el) {
    if (!el) return null;
    if (el.nodeType === 3) el = el.parentNode;
    if (!el || el.nodeType !== 1) return null;
    if (el.closest) {
      var ce = el.closest('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]');
      if (ce) return ce;
    }
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.isContentEditable) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  function renderHighlights(container, text, filteredText, isTextarea) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var value = text || '';
    var spans = findFilteredSpans(value, filteredText);

    if (!spans.length) {
      container.appendChild(document.createTextNode(value));
      if (isTextarea && value.slice(-1) === '\n') {
        container.appendChild(document.createElement('br'));
        container.appendChild(document.createTextNode('\u00A0'));
      }
      return;
    }

    var last = 0;
    for (var i = 0; i < spans.length; i++) {
      var start = spans[i][0];
      var end = spans[i][1];
      if (start > last) {
        container.appendChild(document.createTextNode(value.slice(last, start)));
      }
      var mark = document.createElement('span');
      mark.className = 'pw-pf-hit';
      mark.textContent = value.slice(start, end);
      container.appendChild(mark);
      last = end;
    }

    if (last < value.length) {
      container.appendChild(document.createTextNode(value.slice(last)));
    }
    if (isTextarea && value.slice(-1) === '\n') {
      container.appendChild(document.createElement('br'));
      container.appendChild(document.createTextNode('\u00A0'));
    }
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'pw-pf-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;display:none;overflow:hidden;z-index:2147483646;box-sizing:border-box;margin:0;border-color:transparent;background:transparent;';
    overlayInner = document.createElement('div');
    overlayInner.style.cssText = 'position:relative;left:0;top:0;width:100%;height:100%;padding:0;margin:0;border:0;background:transparent;color:transparent;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;overflow:visible;';
    overlay.appendChild(overlayInner);
    (document.documentElement || document.body).appendChild(overlay);
    return overlay;
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = 'none';
  }

  function copyTextStyles(from, to, inner) {
    var cs = globalThis.getComputedStyle(from);
    var props = [
      'fontFamily','fontSize','fontWeight','fontStyle','fontStretch','fontVariant','fontKerning',
      'letterSpacing','wordSpacing','textIndent','textTransform','textAlign','lineHeight',
      'paddingTop','paddingRight','paddingBottom','paddingLeft',
      'borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth',
      'borderTopStyle','borderRightStyle','borderBottomStyle','borderLeftStyle',
      'borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius',
      'boxSizing','tabSize','MozTabSize'
    ];
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      try { to.style[p] = cs[p]; } catch (e) {}
    }
    to.style.background = 'transparent';
    to.style.borderColor = 'transparent';
    to.style.outline = 'none';
    to.style.boxShadow = 'none';
    inner.style.font = cs.font;
    inner.style.fontFamily = cs.fontFamily;
    inner.style.fontSize = cs.fontSize;
    inner.style.fontWeight = cs.fontWeight;
    inner.style.fontStyle = cs.fontStyle;
    inner.style.letterSpacing = cs.letterSpacing;
    inner.style.wordSpacing = cs.wordSpacing;
    inner.style.textIndent = cs.textIndent;
    inner.style.textTransform = cs.textTransform;
    inner.style.textAlign = cs.textAlign;
    inner.style.lineHeight = cs.lineHeight;
    inner.style.tabSize = cs.tabSize;
    inner.style.padding = '0';
    inner.style.whiteSpace = cs.whiteSpace;
    inner.style.wordBreak = cs.wordBreak;
    inner.style.overflowWrap = cs.overflowWrap;
    inner.style.wordWrap = cs.wordWrap;
  }

  function positionOverlay(field) {
    if (!field || !field.isConnected) { hideOverlay(); return false; }
    ensureStyle();
    ensureOverlay();
    var rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) { hideOverlay(); return false; }
    overlay.style.display = 'block';
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    copyTextStyles(field, overlay, overlayInner);
    overlayInner.style.transform = 'translate(' + (-field.scrollLeft) + 'px,' + (-field.scrollTop) + 'px)';
    overlayInner.style.width = '100%';
    overlayInner.style.height = 'auto';
    overlayInner.style.minHeight = '100%';
    return true;
  }

  function syncFieldOverlay(field, filteredText) {
    if (!positionOverlay(field)) return;
    var value = field.value || '';
    var renderValue = field.tagName !== 'TEXTAREA' ? value.replace(/\n/g, ' ') : value;
    var renderFiltered = field.tagName !== 'TEXTAREA' ? (filteredText || '').replace(/\n/g, ' ') : (filteredText || '');
    renderHighlights(overlayInner, renderValue, renderFiltered, field.tagName === 'TEXTAREA');
  }

  function clearEditableHighlights() {
    if (!highlightSupported) return;
    try { CSS.highlights.delete(HIGHLIGHT_NAME); } catch (e) {}
  }

  function collectTextNodes(root) {
    var nodes = [];
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      nodes.push(node);
    }
    return nodes;
  }

  function applyEditableRanges(ranges) {
    if (!highlightSupported) return;
    try {
      if (!ranges.length) {
        CSS.highlights.delete(HIGHLIGHT_NAME);
        return;
      }
      var h = new Highlight(ranges[0]);
      for (var j = 1; j < ranges.length; j++) h.add(ranges[j]);
      CSS.highlights.set(HIGHLIGHT_NAME, h);
    } catch (e) {
      clearEditableHighlights();
    }
  }

  function syncEditableHighlightsSafe(root, seq) {
    if (!highlightSupported || !root || !root.isConnected) {
      clearEditableHighlights();
      return;
    }
    ensureStyle();
    var nodes = collectTextNodes(root);
    var tasks = [];

    for (var i = 0; i < nodes.length; i++) {
      (function (node) {
        var text = node.nodeValue || '';
        if (!text || !text.trim()) return;
        tasks.push(
          fetchFiltered(text).then(function (filtered) {
            return { node: node, text: text, filtered: filtered };
          })
        );
      })(nodes[i]);
    }

    if (!tasks.length) {
      clearEditableHighlights();
      return;
    }

    Promise.all(tasks).then(function (results) {
      if (seq !== requestSeq || !enabled || !isFilterAllowedPage() || activeField !== root || activeKind !== 'editable') return;
      var ranges = [];
      for (var i = 0; i < results.length; i++) {
        var item = results[i];
        if (!item.node.isConnected || item.node.nodeValue !== item.text) continue;
        var spans = findFilteredSpans(item.text, item.filtered);
        for (var s = 0; s < spans.length; s++) {
          try {
            var range = new Range();
            range.setStart(item.node, spans[s][0]);
            range.setEnd(item.node, spans[s][1]);
            ranges.push(range);
          } catch (e) {}
        }
      }
      applyEditableRanges(ranges);
    });
  }

  function scheduleSync(immediate) {
    if (!enabled) return;
    if (raf) {
      if (globalThis.cancelAnimationFrame) cancelAnimationFrame(raf);
      else clearTimeout(raf);
      raf = 0;
    }
    if (immediate) {
      syncNow(false);
      return;
    }
    raf = globalThis.requestAnimationFrame
      ? requestAnimationFrame(function () { syncNow(false); })
      : setTimeout(function () { syncNow(false); }, 16);
  }

  function scheduleDebouncedFetch() {
    if (!enabled) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = 0;
      syncNow(true);
    }, DEBOUNCE_MS);
  }

  function syncNow(allowFetch) {
    raf = 0;
    if (!enabled || !activeField) {
      hideOverlay();
      clearEditableHighlights();
      return;
    }

    var target = activeField;
    var kind = activeKind;

    if (kind === 'field') {
      clearEditableHighlights();
      var value = target.value || '';

      if (!value || !value.trim()) {
        syncFieldOverlay(target, value);
        return;
      }
      if (filterCache.has(value)) {
        syncFieldOverlay(target, filterCache.get(value));
        return;
      }

      positionOverlay(target);

      if (!allowFetch) return;
      var seq = ++requestSeq;
      fetchFiltered(value).then(function (filtered) {
        if (seq !== requestSeq || !enabled || !isFilterAllowedPage() || activeField !== target || activeKind !== 'field') return;
        syncFieldOverlay(target, filtered);
      });
    } else if (kind === 'editable') {
      hideOverlay();
      if (!allowFetch) return;
      var editSeq = ++requestSeq;
      syncEditableHighlightsSafe(target, editSeq);
    }
  }

  function detach() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = 0;
    }
    requestSeq++;
    activeField = null;
    activeKind = null;
    hideOverlay();
    clearEditableHighlights();
  }

  function attachField(field, kind, shouldFetch) {
    if (!enabled || !isFilterAllowedPage()) {
      detach();
      return;
    }
    ensureStyle();
    var isNewField = activeField !== field || activeKind !== kind;
    activeField = field;
    activeKind = kind;
    if (isNewField || shouldFetch) {
      scheduleSync(true);
      scheduleDebouncedFetch();
    } else {
      scheduleSync(false);
    }
  }

  function resolveTarget(target) {
    if (!target) return null;
    if (target.nodeType === 3) target = target.parentNode;
    if (!target || target.nodeType !== 1) return null;
    if (isTextInput(target)) return { el: target, kind: 'field' };
    var root = getEditableRoot(target);
    if (root) return { el: root, kind: 'editable' };
    return null;
  }

  function handleFocusIn(e) {
    if (!enabled) return;
    var t = resolveTarget(e.target);
    if (!t) return;
    attachField(t.el, t.kind, true);
  }

  function handleInput(e) {
    if (!enabled) return;
    var t = resolveTarget(e.target);
    if (!t) {
      if (activeKind === 'editable' && activeField && activeField.contains(e.target)) {
        scheduleDebouncedFetch();
      }
      return;
    }
    attachField(t.el, t.kind, false);
    scheduleDebouncedFetch();
  }

  function handleScroll(e) {
    if (!enabled || !activeField) return;
    if (activeKind === 'field') {
      if (e.target === activeField || e.target === document || e.target === window || (e.target && e.target.contains && e.target.contains(activeField))) {
        scheduleSync(false);
      }
    }
  }

  function handleBlur(e) {
    var next = e.relatedTarget;
    if (next) {
      var t = resolveTarget(next);
      if (t) return;
    }
    setTimeout(function () {
      if (!enabled || !isFilterAllowedPage()) {
        detach();
        return;
      }
      var ae = document.activeElement;
      var t = resolveTarget(ae);
      if (t) attachField(t.el, t.kind, true);
      else detach();
    }, 10);
  }

  function updateEffectiveEnabled() {
    var next = settingEnabled && isFilterAllowedPage();
    lastSeenHref = location.href;
    if (next === enabled) return;
    enabled = next;
    if (!enabled) {
      detach();
      return;
    }
    var t = resolveTarget(document.activeElement);
    if (t) attachField(t.el, t.kind, true);
  }

  function applyEnabled(next) {
    settingEnabled = !!next;
    updateEffectiveEnabled();
  }

  function setupLocationWatch() {
    function check() {
      if (location.href !== lastSeenHref) updateEffectiveEnabled();
    }
    window.addEventListener('popstate', check, true);
    window.addEventListener('hashchange', check, true);
    try {
      var origPush = history.pushState;
      var origReplace = history.replaceState;
      if (origPush) {
        history.pushState = function () {
          var r = origPush.apply(this, arguments);
          check();
          return r;
        };
      }
      if (origReplace) {
        history.replaceState = function () {
          var r = origReplace.apply(this, arguments);
          check();
          return r;
        };
      }
    } catch (e) {}
    setInterval(check, 1000);
  }

  function loadSetting() {
    if (!ext || !ext.storage || !ext.storage.local || !ext.storage.local.get) return;
    try {
      ext.storage.local.get(SETTINGS_KEY, function (data) {
        var raw = data && data[SETTINGS_KEY] ? data[SETTINGS_KEY] : null;
        var value = raw && typeof raw.highlightBlockedWords === 'boolean' ? raw.highlightBlockedWords : true;
        applyEnabled(value);
      });
    } catch (e) {}
  }

  function listenSetting() {
    if (!ext || !ext.storage || !ext.storage.onChanged) return;
    try {
      ext.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName !== 'local' || !changes[SETTINGS_KEY]) return;
        var raw = changes[SETTINGS_KEY].newValue;
        var value = raw && typeof raw.highlightBlockedWords === 'boolean' ? raw.highlightBlockedWords : true;
        applyEnabled(value);
      });
    } catch (e) {}
  }

  function init() {
    enabled = settingEnabled && isFilterAllowedPage();
    ensureStyle();
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('input', handleInput, true);
    document.addEventListener('keyup', handleInput, true);
    document.addEventListener('compositionend', handleInput, true);
    document.addEventListener('scroll', handleScroll, true);
    document.addEventListener('blur', handleBlur, true);
    window.addEventListener('resize', function () { if (enabled) scheduleSync(false); }, true);

    loadSetting();
    listenSetting();
    setupLocationWatch();

    var t = resolveTarget(document.activeElement);
    if (t && enabled) attachField(t.el, t.kind, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
