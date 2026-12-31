(function (root) {
  'use strict';

  var PolyKit = (root.PolyKit = root.PolyKit || {});
  var ext = root.chrome || root.browser;

  // LibreTranslate-compatible API used for non-English API languages
  // (es, de, tr, pt, pt-BR). English (including en-GB) is never sent to this endpoint.
  var API_URL = 'https://translate.polykit.dev/translate';
  var STORAGE_KEY = 'polykit.translations.v1';
  var API_SOURCE = 'en';
  var API_LANGUAGES = { es: 'es', de: 'de', tr: 'tr', pt: 'pt', 'pt-BR': 'pt-BR' };
  var CACHE_TTL_MS = 12 * 24 * 60 * 60 * 1000; // 12 days
  var REQUEST_CHAR_LIMIT = 420; // server limit is 500; keep requests small
  var MAX_TEXT_LENGTH = 100;
  var MAX_STRINGS_PER_CALL = 120;
  var MAX_CACHE_PER_LANG = 2000;
  var TIMEOUT_MS = 30000; // generous so cold model loads / high latency don't abort early
  var RETRY_DELAY_MS = 1500;
  var FAILURE_COOLDOWN_MS = 60000;
  var RATE_LIMIT_COOLDOWN_MS = 120000;
  var SAVE_DELAY_MS = 1500;

  var cache = Object.create(null);
  var inflight = Object.create(null);
  var cooldown = Object.create(null);
  var saveTimer = null;
  var cacheDirty = false;
  var lastWarnAt = 0;

  function getMap(store, lang) {
    if (!store[lang]) store[lang] = new Map();
    return store[lang];
  }

  function isFresh(entry) {
    return !!entry && typeof entry.value === 'string' && entry.expiresAt > Date.now();
  }

  PolyKit.apiTargetFor = function (lang) {
    return Object.prototype.hasOwnProperty.call(API_LANGUAGES, lang) ? API_LANGUAGES[lang] : null;
  };

  PolyKit.isTranslatableText = function (text) {
    if (typeof text !== 'string') return false;
    var trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_TEXT_LENGTH) return false;
    if (/[\r\n]/.test(trimmed)) return false;
    if (!/[A-Za-zÀ-ÿ]/.test(trimmed)) return false;
    if (/^(https?:\/\/|www\.)/i.test(trimmed)) return false;
    if (/^[+#@/$]+$/.test(trimmed)) return false;
    return true;
  };

  PolyKit.getApiTranslation = function (text, lang) {
    var target = PolyKit.apiTargetFor(lang);
    if (!target || !PolyKit.isTranslatableText(text)) return null;
    var entry = getMap(cache, lang).get(text.trim());
    return isFresh(entry) ? entry.value : null;
  };

  // Load cached translations once before any request so repeat page loads and
  // popup opens don't re-send strings that are still within the 12-day TTL.
  var storageReady = new Promise(function (resolve) {
    if (!ext || !ext.storage || !ext.storage.local || !ext.storage.local.get) { resolve(); return; }
    try {
      ext.storage.local.get(STORAGE_KEY, function (data) {
        var stored = data && data[STORAGE_KEY];
        if (stored && typeof stored === 'object') {
          var now = Date.now();
          Object.keys(API_LANGUAGES).forEach(function (lang) {
            var entries = stored[lang];
            if (!entries || typeof entries !== 'object') return;
            var map = getMap(cache, lang);
            Object.keys(entries).forEach(function (key) {
              if (key.length > MAX_TEXT_LENGTH) return;
              var item = entries[key];
              // New format: [translatedText, savedAt]. Legacy: plain string.
              var value = Array.isArray(item) ? item[0] : item;
              var savedAt = Array.isArray(item) ? Number(item[1]) : now;
              if (typeof value !== 'string' || !isFinite(savedAt)) return;
              var expiresAt = savedAt + CACHE_TTL_MS;
              if (expiresAt > now && !map.has(key)) {
                map.set(key, { value: value, expiresAt: expiresAt });
              }
            });
          });
        }
        resolve();
      });
    } catch (e) { resolve(); }
  });

  function scheduleSave() {
    if (!ext || !ext.storage || !ext.storage.local || !ext.storage.local.set) return;
    cacheDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (!cacheDirty) return;
      cacheDirty = false;
      try {
        ext.storage.local.get(STORAGE_KEY, function (data) {
          var stored = (data && data[STORAGE_KEY] && typeof data[STORAGE_KEY] === 'object') ? data[STORAGE_KEY] : {};
          Object.keys(API_LANGUAGES).forEach(function (lang) {
            var map = cache[lang];
            if (!map) return;
            var entries = {};
            var count = 0;
            map.forEach(function (entry, key) {
              if (count >= MAX_CACHE_PER_LANG) return;
              if (!isFresh(entry)) { map.delete(key); return; }
              entries[key] = [entry.value, entry.expiresAt - CACHE_TTL_MS];
              count++;
            });
            stored[lang] = entries;
          });
          var payload = {};
          payload[STORAGE_KEY] = stored;
          ext.storage.local.set(payload, function () {});
        });
      } catch (e) {}
    }, SAVE_DELAY_MS);
  }

  function warnFailure(error, status, timedOut) {
    var now = Date.now();
    if (now - lastWarnAt < 15000) return;
    lastWarnAt = now;
    var label = timedOut ? 'timeout' : (status || 'network');
    console.warn('[PolyKit] Translation API unavailable (' + label + '): ' +
      (error && error.message ? error.message : 'request failed'));
  }

  function extractTranslatedText(data) {
    if (!data) return null;
    var value = data.translatedText;
    if (Array.isArray(value)) value = value[0];
    return typeof value === 'string' ? value : null;
  }

  function requestBatch(lines, target) {
    var body = new URLSearchParams();
    body.set('q', lines.join('\n'));
    body.set('source', API_SOURCE);
    body.set('target', target);
    body.set('format', 'text');

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timedOut = false;
    var timer = setTimeout(function () {
      timedOut = true;
      if (controller) {
        try { controller.abort(new Error('Request timed out')); }
        catch (e) { controller.abort(); }
      }
    }, TIMEOUT_MS);

    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      credentials: 'omit',
      signal: controller ? controller.signal : undefined
    }).catch(function (error) {
      // Catch only fetch rejections (network failure or abort) so validation
      // errors below are not mistaken for transient network errors.
      if (timedOut) {
        var timeoutError = new Error('Request timed out after ' + Math.round(TIMEOUT_MS / 1000) + 's');
        timeoutError.status = 0;
        timeoutError.timedOut = true;
        throw timeoutError;
      }
      var netError = new Error(
        error && error.name === 'AbortError'
          ? 'Request aborted'
          : (error && error.message ? error.message : 'Network request failed')
      );
      netError.status = 0;
      throw netError;
    }).then(function (response) {
      if (!response.ok) {
        var error = new Error('HTTP ' + response.status);
        error.status = response.status;
        throw error;
      }
      return response.json();
    }).then(function (data) {
      clearTimeout(timer);
      var translated = extractTranslatedText(data);
      if (typeof translated !== 'string') throw new Error('Invalid translation response');
      var parts = translated.split('\n');
      if (parts.length !== lines.length) throw new Error('Translation line count mismatch');
      return parts;
    }, function (error) {
      clearTimeout(timer);
      throw error;
    });
  }

  function chunkLines(lines) {
    var chunks = [];
    var current = [];
    var length = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var added = line.length + (current.length ? 1 : 0);
      if (current.length && length + added > REQUEST_CHAR_LIMIT) {
        chunks.push(current);
        current = [];
        length = 0;
        added = line.length;
      }
      current.push(line);
      length += added;
    }
    if (current.length) chunks.push(current);
    return chunks;
  }

  function requestBatchWithRetry(lines, target, attempt) {
    return requestBatch(lines, target).then(null, function (error) {
      // Retry once on timeout or network failure (e.g. server cold-starting a model).
      if (attempt === 0 && error && error.status === 0) {
        return new Promise(function (resolve) {
          setTimeout(function () { resolve(requestBatchWithRetry(lines, target, 1)); }, RETRY_DELAY_MS);
        });
      }
      throw error;
    });
  }

  function runBatch(lines, target, cacheMap, flightMap, coolMap) {
    if (!lines.length) return Promise.resolve();
    var promise = requestBatchWithRetry(lines, target, 0).then(function (parts) {
      var expiresAt = Date.now() + CACHE_TTL_MS;
      for (var i = 0; i < lines.length; i++) {
        var translated = parts[i];
        cacheMap.set(lines[i], {
          value: typeof translated === 'string' ? translated : lines[i],
          expiresAt: expiresAt
        });
      }
      scheduleSave();
    }, function (error) {
      warnFailure(error, error && error.status, !!(error && error.timedOut));
      var until = Date.now() + (error && error.status === 429 ? RATE_LIMIT_COOLDOWN_MS : FAILURE_COOLDOWN_MS);
      for (var i = 0; i < lines.length; i++) coolMap.set(lines[i], until);
    }).then(function () {
      for (var i = 0; i < lines.length; i++) flightMap.delete(lines[i]);
    });
    for (var i = 0; i < lines.length; i++) flightMap.set(lines[i], promise);
    return promise;
  }

  function clearMemoryCache() {
    Object.keys(cache).forEach(function (k) { delete cache[k]; });
    Object.keys(inflight).forEach(function (k) { delete inflight[k]; });
    Object.keys(cooldown).forEach(function (k) { delete cooldown[k]; });
  }

  PolyKit.resetApiTranslationCache = function () {
    clearMemoryCache();
    clearTimeout(saveTimer);
    saveTimer = null;
    cacheDirty = false;
    if (!ext || !ext.storage || !ext.storage.local || !ext.storage.local.remove) return Promise.resolve();
    return new Promise(function (resolve) {
      try {
        ext.storage.local.remove(STORAGE_KEY, function () { resolve(); });
      } catch (e) { resolve(); }
    });
  };

  // Keep in-memory caches in sync when another context (e.g. popup) resets storage.
  if (ext && ext.storage && ext.storage.onChanged && ext.storage.onChanged.addListener) {
    try {
      ext.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
        if (!changes[STORAGE_KEY].newValue) {
          clearMemoryCache();
          clearTimeout(saveTimer);
          saveTimer = null;
          cacheDirty = false;
        }
      });
    } catch (e) {}
  }

  /**
   * Translates English strings via the API for the given language.
   * Only strings missing from cache (or past the 12-day TTL) are requested.
   * Resolves with a map of original -> translated strings. Returns an empty map
   * for all other languages, including en-GB, without making any network request.
   */
  PolyKit.translateStrings = function (texts, lang) {
    var target = PolyKit.apiTargetFor(lang);
    var list = Array.isArray(texts) ? texts : [texts];
    if (!target) return Promise.resolve({});

    return storageReady.then(function () {
      var cacheMap = getMap(cache, lang);
      var flightMap = getMap(inflight, lang);
      var coolMap = getMap(cooldown, lang);
      var now = Date.now();
      var unique = [];
      var seen = Object.create(null);

      for (var i = 0; i < list.length; i++) {
        var text = list[i];
        if (!PolyKit.isTranslatableText(text)) continue;
        var trimmed = text.trim();
        if (isFresh(cacheMap.get(trimmed)) || flightMap.has(trimmed)) continue;
        if (coolMap.get(trimmed) > now) continue;
        if (!seen[trimmed]) {
          seen[trimmed] = true;
          unique.push(trimmed);
        }
      }

      var chunks = chunkLines(unique.slice(0, MAX_STRINGS_PER_CALL));

      // Run chunks sequentially (one request at a time) to keep API load light.
      var seq = Promise.resolve();
      function enqueue(chunk) {
        seq = seq.then(function () { return runBatch(chunk, target, cacheMap, flightMap, coolMap); });
      }
      for (var c = 0; c < chunks.length; c++) enqueue(chunks[c]);

      return seq.then(function () {
        var result = {};
        for (var j = 0; j < list.length; j++) {
          var s = list[j];
          if (typeof s === 'string') {
            var trimmed = s.trim();
            var entry = cacheMap.get(trimmed);
            if (isFresh(entry)) result[s] = entry.value;
          }
        }
        return result;
      });
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
