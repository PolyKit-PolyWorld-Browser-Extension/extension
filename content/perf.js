(function () {
  'use strict';

  var MAX_FPS = 30;
  var MAX_W = 1280;
  var MAX_H = 720;
  var active = false;
  var lastFrame = 0;
  var frameInterval = 1000 / MAX_FPS;

  function isActive() {
    try {
      if (document.documentElement && document.documentElement.getAttribute('data-polykit-perf') === 'on') return true;
      if (window !== window.top && window.top.document && window.top.document.documentElement) {
        return window.top.document.documentElement.getAttribute('data-polykit-perf') === 'on';
      }
    } catch (e) {}
    return false;
  }

  function sync() { active = isActive(); }

  function observeRoot(root, flag) {
    if (!root || root[flag]) return;
    root[flag] = true;
    try {
      new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-polykit-perf'] });
    } catch (e) {}
  }

  function setup() {
    if (document.documentElement) observeRoot(document.documentElement, '__pkPerfObserved');
    try {
      if (window !== window.top && window.top.document && window.top.document.documentElement) {
        observeRoot(window.top.document.documentElement, '__pkPerfObservedTop');
      }
    } catch (e) {}
    sync();
  }

  if (document.documentElement) {
    setup();
  } else {
    var wait = new MutationObserver(function () {
      if (document.documentElement) {
        wait.disconnect();
        setup();
      }
    });
    wait.observe(document, { childList: true });
  }

  // Throttle requestAnimationFrame to MAX_FPS when active.
  var origRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    return origRAF(function (ts) {
      if (!active) {
        lastFrame = ts;
        return cb(ts);
      }
      if (ts - lastFrame < frameInterval) {
        return window.requestAnimationFrame(cb);
      }
      lastFrame = ts;
      return cb(ts);
    });
  };

  // Cap canvas backing resolution to 720p when active.
  function capDim(v, max) {
    if (!active || typeof v !== 'number' || !isFinite(v) || v <= max) return v;
    return max;
  }

  var wDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
  var hDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'height');
  if (wDesc && wDesc.set && wDesc.get) {
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      configurable: true,
      enumerable: wDesc.enumerable,
      get: function () { return wDesc.get.call(this); },
      set: function (v) { return wDesc.set.call(this, capDim(v, MAX_W)); }
    });
  }
  if (hDesc && hDesc.set && hDesc.get) {
    Object.defineProperty(HTMLCanvasElement.prototype, 'height', {
      configurable: true,
      enumerable: hDesc.enumerable,
      get: function () { return hDesc.get.call(this); },
      set: function (v) { return hDesc.set.call(this, capDim(v, MAX_H)); }
    });
  }

  // Clamp existing canvases once when mode activates.
  function clampExisting() {
    if (!active) return;
    var canvases = document.getElementsByTagName('canvas');
    for (var i = 0; i < canvases.length; i++) {
      var c = canvases[i];
      try {
        var w = c.width;
        var h = c.height;
        var scale = Math.min(1, MAX_W / w, MAX_H / h);
        if (scale < 1) {
          c.width = Math.max(1, Math.round(w * scale));
          c.height = Math.max(1, Math.round(h * scale));
        }
      } catch (e) {}
    }
  }

  var lastActive = false;
  setInterval(function () {
    sync();
    if (active && !lastActive) clampExisting();
    lastActive = active;
  }, 500);
})();
