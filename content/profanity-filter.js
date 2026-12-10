(function () {
  'use strict';

  var PolyKit = globalThis.PolyKit;
  if (!PolyKit || !Array.isArray(PolyKit.PROFANITY_EN) || !PolyKit.PROFANITY_EN.length) return;

  var WORDS = PolyKit.PROFANITY_EN;
  var re = null;
  var overlay = null;
  var overlayInner = null;
  var activeField = null;
  var activeKind = null; // 'field' | 'editable'
  var raf = 0;
  var styleEl = null;
  var highlightSupported = typeof globalThis.Highlight === 'function' && !!globalThis.CSS && !!CSS.highlights;
  var textHighlight = null;
  var HIGHLIGHT_NAME = 'pw-profanity';
  var enabled = true;
  var ext = globalThis.chrome || globalThis.browser;
  var SETTINGS_KEY = (PolyKit && PolyKit.SETTINGS_KEY) || 'polykit.settings.v1';

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildRegex() {
    if (re) return re;
    var parts = [];
    for (var i = 0; i < WORDS.length; i++) {
      var w = WORDS[i];
      if (w) parts.push(escapeRegex(w));
    }
    if (!parts.length) return null;
    // Boundary: not preceded/followed by a letter or digit (unicode-friendly enough for this list)
    re = new RegExp('(^|[^0-9A-Za-z_])(' + parts.join('|') + ')(?=[^0-9A-Za-z_]|$)', 'gi');
    return re;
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

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    return false;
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

  function renderHighlights(container, text, isTextarea) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var rx = buildRegex();
    var value = text || '';
    if (!rx || !value) {
      container.appendChild(document.createTextNode(value));
      if (isTextarea && value.slice(-1) === '\n') {
        container.appendChild(document.createElement('br'));
        container.appendChild(document.createTextNode('\u00A0'));
      }
      return;
    }
    rx.lastIndex = 0;
    var last = 0;
    var m;
    while ((m = rx.exec(value)) !== null) {
      var lead = m[1] || '';
      var match = m[2] || '';
      var start = m.index + lead.length;
      var end = start + match.length;
      if (start < last) { rx.lastIndex = last; continue; }
      if (start > last) container.appendChild(document.createTextNode(value.slice(last, start)));
      var mark = document.createElement('span');
      mark.className = 'pw-pf-hit';
      mark.textContent = value.slice(start, end);
      container.appendChild(mark);
      last = end;
      if (rx.lastIndex < end) rx.lastIndex = end;
    }
    if (last < value.length) container.appendChild(document.createTextNode(value.slice(last)));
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

  function syncFieldOverlay(field) {
    if (!field || !field.isConnected) { hideOverlay(); return; }
    ensureStyle();
    ensureOverlay();
    var rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) { hideOverlay(); return; }
    overlay.style.display = 'block';
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    copyTextStyles(field, overlay, overlayInner);

    var value = field.value || '';
    // For single-line inputs, normalize newlines to spaces for mirroring
    var renderValue = field.tagName !== 'TEXTAREA' ? value.replace(/\n/g, ' ') : value;
    renderHighlights(overlayInner, renderValue, field.tagName === 'TEXTAREA');
    overlayInner.style.transform = 'translate(' + (-field.scrollLeft) + 'px,' + (-field.scrollTop) + 'px)';
    overlayInner.style.width = '100%';
    overlayInner.style.height = 'auto';
    overlayInner.style.minHeight = '100%';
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

  function syncEditableHighlightsSafe(root) {
    // Some engines support new Highlight(...ranges)
    if (!highlightSupported || !root || !root.isConnected) { clearEditableHighlights(); return; }
    ensureStyle();
    var rx = buildRegex();
    if (!rx) { clearEditableHighlights(); return; }
    var nodes = collectTextNodes(root);
    var ranges = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var text = node.nodeValue || '';
      if (!text) continue;
      rx.lastIndex = 0;
      var m;
      while ((m = rx.exec(text)) !== null) {
        var lead = m[1] || '';
        var match = m[2] || '';
        var start = m.index + lead.length;
        var end = start + match.length;
        if (end <= start) { rx.lastIndex = m.index + 1; continue; }
        try {
          var range = new Range();
          range.setStart(node, start);
          range.setEnd(node, end);
          ranges.push(range);
        } catch (e) {}
        if (rx.lastIndex < end) rx.lastIndex = end;
      }
    }
    try {
      if (!ranges.length) {
        CSS.highlights.delete(HIGHLIGHT_NAME);
        return;
      }
      var h = new Highlight(ranges[0]);
      for (var j = 1; j < ranges.length; j++) h.add(ranges[j]);
      CSS.highlights.set(HIGHLIGHT_NAME, h);
    } catch (e) {
      try {
        // constructor form: new Highlight(range1, range2, ...)
        var h2 = Object.create(Highlight.prototype);
        // last resort
        CSS.highlights.delete(HIGHLIGHT_NAME);
      } catch (e2) {
        clearEditableHighlights();
      }
    }
  }

  function scheduleSync() {
    if (!enabled) return;
    if (raf) return;
    raf = globalThis.requestAnimationFrame ? requestAnimationFrame(syncNow) : setTimeout(syncNow, 16);
  }

  function syncNow() {
    raf = 0;
    if (!enabled || !activeField) {
      hideOverlay();
      clearEditableHighlights();
      return;
    }
    if (activeKind === 'field') {
      clearEditableHighlights();
      syncFieldOverlay(activeField);
    } else if (activeKind === 'editable') {
      hideOverlay();
      syncEditableHighlightsSafe(activeField);
    }
  }

  function detach() {
    activeField = null;
    activeKind = null;
    hideOverlay();
    clearEditableHighlights();
  }

  function attachField(field, kind) {
    ensureStyle();
    if (activeField === field && activeKind === kind) {
      scheduleSync();
      return;
    }
    activeField = field;
    activeKind = kind;
    scheduleSync();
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
    attachField(t.el, t.kind);
  }

  function handleInput(e) {
    if (!enabled) return;
    var t = resolveTarget(e.target);
    if (!t) {
      // maybe typing happened inside active contenteditable
      if (activeKind === 'editable' && activeField && activeField.contains(e.target)) {
        scheduleSync();
      }
      return;
    }
    attachField(t.el, t.kind);
  }

  function handleScroll(e) {
    if (!enabled || !activeField) return;
    if (activeKind === 'field') {
      if (e.target === activeField || e.target === document || e.target === window || (e.target && e.target.contains && e.target.contains(activeField))) {
        scheduleSync();
      }
    } else if (activeKind === 'editable') {
      scheduleSync();
    }
  }

  function handleBlur(e) {
    // keep highlight if focus moved to another tracked field; focusin will handle
    var next = e.relatedTarget;
    if (next) {
      var t = resolveTarget(next);
      if (t) return;
    }
    // small delay so click/focus transitions settle
    setTimeout(function () {
      var ae = document.activeElement;
      var t = resolveTarget(ae);
      if (t) attachField(t.el, t.kind);
      else detach();
    }, 10);
  }

  function handleSelectionChange() {
    if (!enabled) return;
    if (activeKind === 'editable') scheduleSync();
  }

  function applyEnabled(next) {
    enabled = !!next;
    if (!enabled) {
      detach();
      return;
    }
    var t = resolveTarget(document.activeElement);
    if (t) attachField(t.el, t.kind);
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
    ensureStyle();
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('input', handleInput, true);
    document.addEventListener('keyup', handleInput, true);
    document.addEventListener('compositionend', handleInput, true);
    document.addEventListener('scroll', handleScroll, true);
    document.addEventListener('blur', handleBlur, true);
    window.addEventListener('resize', function(){ if (enabled) scheduleSync(); }, true);
    document.addEventListener('selectionchange', handleSelectionChange, true);

    loadSetting();
    listenSetting();

    // If something is already focused
    var t = resolveTarget(document.activeElement);
    if (t && enabled) attachField(t.el, t.kind);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
