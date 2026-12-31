(function () {
  'use strict';

  var isEmbedded = globalThis.self !== globalThis.top;
  if (isEmbedded) {
    document.documentElement.classList.add('pk-embedded');
  }

  var PolyKit = globalThis.PolyKit;
  var ext = globalThis.chrome || globalThis.browser;
  if (!PolyKit || !ext || !ext.storage) return;

  var KEY = PolyKit.SETTINGS_KEY;
  var LOCATION_WARNING_TEST_KEY = 'polykit.testLocationWarningUntil';
  var locationWarningTestUntil = 0;
  var locationWarningTestTimer = null;
  var storage = ext.storage.local;
  var settings = PolyKit.cloneDefaults();
  var saveTimer = null;
  var statusTimer = null;
  var uiStyle = document.createElement('style');
  uiStyle.id = 'pk-ui-dynamic';
  document.head.appendChild(uiStyle);
  var customFontStyle = document.createElement('style');
  customFontStyle.id = 'pk-custom-font-face';
  document.head.appendChild(customFontStyle);

  function el(id) {
    return document.getElementById(id);
  }

  function t(msg) {
    var lang = settings.language || 'en-US';
    if (lang === 'en-GB') return PolyKit.toBritishSpelling ? PolyKit.toBritishSpelling(msg) : msg;
    var cached = PolyKit.getApiTranslation(msg, lang);
    return cached || msg;
  }

  function setStatus(message) {
    var node = el('saveStatus');
    if (!node) return;
    node.textContent = t(message);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () {
      node.textContent = t('Ready');
    }, 2600);
  }

  function previewMode() {
    if (settings.mode === 'light' || settings.mode === 'dark') return settings.mode;
    return globalThis.matchMedia && globalThis.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function setColor(key, value) {
    var c = el('color-' + key);
    var h = el('hex-' + key);
    if (c) c.value = value || '#000000';
    if (h) h.value = value || '#000000';
  }

  var US_TIMEZONES = {
    'America/New_York': true, 'America/Detroit': true,
    'America/Kentucky/Louisville': true, 'America/Kentucky/Monticello': true,
    'America/Indiana/Indianapolis': true, 'America/Indiana/Vincennes': true,
    'America/Indiana/Winamac': true, 'America/Indiana/Marengo': true,
    'America/Indiana/Petersburg': true, 'America/Indiana/Tell_City': true, 'America/Indiana/Knox': true,
    'America/Chicago': true, 'America/Menominee': true,
    'America/North_Dakota/Center': true, 'America/North_Dakota/New_Salem': true,
    'America/North_Dakota/Beulah': true, 'America/Denver': true, 'America/Boise': true,
    'America/Phoenix': true, 'America/Los_Angeles': true,
    'America/Anchorage': true, 'America/Juneau': true, 'America/Sitka': true,
    'America/Metlakatla': true, 'America/Yakutat': true, 'America/Nome': true, 'America/Adak': true,
    'Pacific/Honolulu': true
  };

  // Local-only check using time zone + browser locale region (no network requests).
  // Returns true only when there is positive evidence the user is outside the US.
  function isLikelyOutsideUS() {
    var tz = '';
    try {
      if (globalThis.Intl && Intl.DateTimeFormat) {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      }
    } catch (e) {}

    if (tz && US_TIMEZONES[tz]) return false;
    if (tz && tz.indexOf('/') > 0 && tz.indexOf('Etc/') !== 0) return true;

    // Generic/UTC time zone (or unavailable): fall back to locale region.
    var region = '';
    try {
      var nav = globalThis.navigator || {};
      var locale = (nav.languages && nav.languages[0]) || nav.language || '';
      if (locale && globalThis.Intl && Intl.Locale) {
        region = new Intl.Locale(locale).region || '';
      }
      if (!region && locale) {
        var m = locale.match(/[-_]([A-Za-z]{2})(?:$|[-_])/);
        if (m) region = m[1].toUpperCase();
      }
    } catch (e) {}

    if (region) return region !== 'US';
    return false;
  }

  function scheduleLanguagePingWarningCheck() {
    if (locationWarningTestTimer) {
      clearTimeout(locationWarningTestTimer);
      locationWarningTestTimer = null;
    }
    var remaining = locationWarningTestUntil - Date.now();
    if (remaining > 0) {
      locationWarningTestTimer = setTimeout(function () {
        locationWarningTestTimer = null;
        updateLanguagePingWarning();
      }, remaining + 50);
    }
  }

  function updateLanguagePingWarning() {
    var hint = el('languagePingHint');
    if (!hint) return;
    // Toolbar extension menu only — never on the website (embedded /settings frame).
    if (isEmbedded) {
      hint.hidden = true;
      scheduleLanguagePingWarningCheck();
      return;
    }
    var lang = settings.language || 'en-US';
    var testing = locationWarningTestUntil > Date.now();
    hint.hidden = !(testing || (PolyKit.apiTargetFor(lang) && isLikelyOutsideUS()));
    scheduleLanguagePingWarningCheck();
  }

  var uiTranslationsLoadingLang = null;

  function applyPopupI18n() {
    var lang = settings.language || 'en-US';
    var apiLang = PolyKit.apiTargetFor(lang);
    var missing = [];
    var seen = Object.create(null);

    function localizeText(text) {
      if (!text) return text;
      if (lang === 'en-GB') return PolyKit.toBritishSpelling ? PolyKit.toBritishSpelling(text) : text;
      if (apiLang) {
        var cached = PolyKit.getApiTranslation(text, lang);
        if (cached) return cached;
        if (PolyKit.isTranslatableText(text) && !seen[text]) {
          seen[text] = true;
          missing.push(text);
        }
      }
      return text;
    }

    var nodes = document.querySelectorAll('h1,h2,p,span,label,button,option,summary');
    nodes.forEach(function (node) {
      if (node.children && node.children.length > 0) {
        // handle <summary>Custom CSS <span>Advanced</span></summary>
        if (node.tagName === 'SUMMARY') {
          var span = node.querySelector('span');
          var textNode = null;
          for (var i = 0; i < node.childNodes.length; i++) {
            if (node.childNodes[i].nodeType === 3 && node.childNodes[i].textContent.trim()) {
              textNode = node.childNodes[i];
              break;
            }
          }
          if (textNode) {
            if (!node.dataset.pkI18n) node.dataset.pkI18n = textNode.textContent.trim();
            textNode.textContent = localizeText(node.dataset.pkI18n) + ' ';
          }
          if (span) {
            if (!span.dataset.pkI18n) span.dataset.pkI18n = span.textContent.trim();
            span.textContent = localizeText(span.dataset.pkI18n);
          }
          return;
        }
        return;
      }
      if (!node.dataset.pkI18n) node.dataset.pkI18n = node.textContent.trim();
      var original = node.dataset.pkI18n;
      if (!original) return;
      if (node.id === 'fontScaleOut' || node.id === 'radiusOut' || node.id === 'saveStatus') return;
      if (node.closest('#presetGrid')) return;
      if (node.closest('#font') || node.closest('#language')) return;
      node.textContent = localizeText(original);
    });
    var brand = document.querySelector('.pk-brand p');
    if (brand) {
      var o = brand.dataset.pkI18n || brand.textContent.trim();
      brand.dataset.pkI18n = o;
      brand.textContent = localizeText(o);
    }

    if (apiLang && missing.length && uiTranslationsLoadingLang !== lang) {
      uiTranslationsLoadingLang = lang;
      PolyKit.translateStrings(missing, lang).then(function (map) {
        if (uiTranslationsLoadingLang === lang) uiTranslationsLoadingLang = null;
        if (Object.keys(map).length) applyPopupI18n();
      }).catch(function () {
        if (uiTranslationsLoadingLang === lang) uiTranslationsLoadingLang = null;
      });
    }
  }

  function render() {
    el('enabled').checked = settings.enabled;

    Array.prototype.forEach.call(el('modeGroup').querySelectorAll('button[data-mode]'), function (button) {
      button.classList.toggle('active', button.getAttribute('data-mode') === settings.mode);
    });
    var classicBtn = el('classicToggle');
    if (classicBtn) {
      classicBtn.classList.toggle('active', !!settings.classic);
      classicBtn.setAttribute('aria-pressed', settings.classic ? 'true' : 'false');
    }

    Array.prototype.forEach.call(el('presetGrid').querySelectorAll('button'), function (button) {
      button.classList.toggle('active', button.getAttribute('data-preset') === settings.preset);
    });

    var mode = previewMode();
    document.documentElement.setAttribute('data-theme', mode);

    var tokens = PolyKit.resolveTheme(settings, mode) || {};
    setColor('accent', tokens['--pw-lime']);
    setColor('background', tokens['--pw-bg']);
    setColor('panel', tokens['--pw-panel']);
    setColor('text', tokens['--pw-ink']);
    document.documentElement.style.setProperty('--pk-ui-accent', tokens['--pw-lime'] || '#8fce00');
    document.documentElement.style.setProperty('--pk-ui-on-accent', tokens['--pk-on-accent'] || '#101410');

    var uiRadius = Number(settings.radius);
    if (!Number.isFinite(uiRadius)) uiRadius = 6;
    uiRadius = Math.max(0, Math.min(24, uiRadius));
    document.documentElement.style.setProperty('--pk-ui-radius', uiRadius + 'px');
    document.documentElement.style.setProperty('--pk-ui-radius-sm', Math.max(0, uiRadius - 3) + 'px');

    var font = PolyKit.getFont(settings.font, settings.customFontName);
    var family = '';
    if (font) family = font.id === 'default' ? font.display : font.body;
    document.body.style.fontFamily = family;

    var scale = Number(settings.fontScale) || 1;
    document.documentElement.style.zoom = String(scale);
    uiStyle.textContent = settings.boldText
      ? 'body, body :where(p,span,a,li,dt,dd,td,th,label,button,input,textarea,select,small,strong,h1,h2,h3,h4,h5,h6,legend,figcaption,blockquote,div) { font-weight: 700 !important; }'
      : '';

    el('font').value = settings.font;
    updateCustomFontUI();
    el('fontScale').value = settings.fontScale;
    el('fontScaleOut').value = Math.round(settings.fontScale * 100) + '%';
    el('radius').value = settings.radius;
    el('radiusOut').value = settings.radius + 'px';
    el('boldText').checked = settings.boldText;
    el('compact').checked = settings.compact;
    el('reduceEffects').checked = settings.reduceEffects;
    el('highlightBlockedWords').checked = settings.highlightBlockedWords;
    el('hideProfileThemes').checked = settings.hideProfileThemes;
    if (el('webPlayPerformance')) el('webPlayPerformance').checked = !!settings.webPlayPerformance;
    if (el('language')) el('language').value = settings.language || 'en-US';
    updateLanguagePingWarning();
    applyPopupI18n();
    if (document.activeElement !== el('customCSS')) el('customCSS').value = settings.customCSS;
  }

  function buildPresets() {
    var grid = el('presetGrid');
    PolyKit.PRESETS.forEach(function (preset) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'pk-preset';
      button.setAttribute('data-preset', preset.id);

      var swatch = document.createElement('span');
      swatch.className = 'pk-swatch';
      swatch.style.setProperty('--swatch', preset.swatch);

      var name = document.createElement('span');
      name.textContent = preset.name;

      button.appendChild(swatch);
      button.appendChild(name);
      button.addEventListener('click', function () {
        settings.preset = preset.id;
        settings.colors = { accent: '', background: '', panel: '', text: '' };
        render();
        persist(0);
      });
      grid.appendChild(button);
    });
  }

  function buildFonts() {
    var select = el('font');
    PolyKit.FONTS.forEach(function (font) {
      var option = document.createElement('option');
      option.value = font.id;
      option.textContent = font.name;
      option.style.fontFamily = font.body;
      select.appendChild(option);
    });
    var customOption = document.createElement('option');
    customOption.value = 'custom';
    customOption.textContent = 'Custom (import / name)';
    select.appendChild(customOption);
  }

  function updateCustomFontUI() {
    var section = el('customFontSection');
    if (!section) return;
    section.hidden = settings.font !== 'custom';
    var nameInput = el('customFontName');
    if (nameInput && document.activeElement !== nameInput) {
      nameInput.value = settings.customFontName || '';
    }
    var safeName = String(settings.customFontName || '').replace(/["\\;\n\r{}]/g, '').trim();
    var data = String(settings.customFontData || '');
    customFontStyle.textContent = (safeName && data)
      ? '@font-face{font-family:"' + safeName + '";src:url("' + data.replace(/"/g, '') + '");font-display:swap;}'
      : '';
  }

  function buildLanguages() {
    var select = el('language');
    if (!select) return;
    (PolyKit.LANGUAGES || []).forEach(function (lang) {
      var option = document.createElement('option');
      option.value = lang.id;
      option.textContent = lang.name;
      select.appendChild(option);
    });
  }

  function persist(delay) {
    clearTimeout(saveTimer);
    setStatus('Saving…');
    saveTimer = setTimeout(function () {
      var payload = {};
      payload[KEY] = settings;
      storage.set(payload, function () {
        var err = ext.runtime && ext.runtime.lastError;
        if (err) {
          setStatus('Save failed (font too large for storage)');
          return;
        }
        setStatus('Saved — open PolyWorld tabs update');
      });
    }, typeof delay === 'number' ? delay : 160);
  }

  function bindColor(key) {
    var picker = el('color-' + key);
    var text = el('hex-' + key);

    picker.addEventListener('input', function () {
      settings.colors[key] = picker.value;
      text.value = picker.value;
      persist();
    });

    function applyText() {
      if (!PolyKit.color.isValidHex(text.value)) return;
      var value = PolyKit.color.normalizeHex(text.value, '');
      settings.colors[key] = value;
      picker.value = value;
      text.value = value;
      persist();
    }

    text.addEventListener('input', applyText);
    text.addEventListener('change', function () {
      if (!PolyKit.color.isValidHex(text.value)) {
        text.value = settings.colors[key] || picker.value;
      }
    });
  }

  function bind() {
    el('enabled').addEventListener('change', function () {
      settings.enabled = el('enabled').checked;
      render();
      persist(0);
    });

    el('modeGroup').addEventListener('click', function (event) {
      var button = event.target.closest('button[data-mode]');
      if (!button) return;
      settings.mode = button.getAttribute('data-mode');
      render();
      persist(0);
    });

    var classicToggle = el('classicToggle');
    if (classicToggle) {
      classicToggle.addEventListener('click', function () {
        settings.classic = !settings.classic;
        render();
        persist(0);
      });
    }

    el('clearColors').addEventListener('click', function () {
      settings.colors = { accent: '', background: '', panel: '', text: '' };
      render();
      persist(0);
    });

    el('font').addEventListener('change', function () {
      settings.font = el('font').value;
      render();
      persist(0);
    });

    var customFontNameInput = el('customFontName');
    if (customFontNameInput) {
      customFontNameInput.addEventListener('input', function () {
        settings.customFontName = customFontNameInput.value.slice(0, 80);
        updateCustomFontUI();
        persist();
      });
      customFontNameInput.addEventListener('change', function () {
        settings.customFontName = customFontNameInput.value.trim().slice(0, 80);
        customFontNameInput.value = settings.customFontName;
        updateCustomFontUI();
        persist(0);
      });
    }

    var customFontFileInput = el('customFontFile');
    if (customFontFileInput) {
      customFontFileInput.addEventListener('change', function () {
        var file = customFontFileInput.files && customFontFileInput.files[0];
        if (!file) return;
        if (file.size > 2621440) {
          setStatus('Font too large (max 2.5 MB)');
          customFontFileInput.value = '';
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          var raw = typeof reader.result === 'string' ? reader.result : '';
          var commaIdx = raw.indexOf(',');
          if (commaIdx < 0) {
            setStatus('Could not read font');
            customFontFileInput.value = '';
            return;
          }
          var extMatch = /\.(ttf|otf|woff2?)$/i.exec(file.name || '');
          var mime = extMatch
            ? ('font/' + extMatch[1].toLowerCase())
            : (file.type && file.type.indexOf('font/') === 0 ? file.type : 'application/octet-stream');
          var result = 'data:' + mime + ';base64,' + raw.slice(commaIdx + 1);
          settings.customFontData = result;
          if (!settings.customFontName || !settings.customFontName.trim()) {
            settings.customFontName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 80);
          }
          settings.font = 'custom';
          customFontFileInput.value = '';
          render();
          persist(0);
          setStatus('Font imported');
        };
        reader.onerror = function () {
          setStatus('Could not read font');
          customFontFileInput.value = '';
        };
        reader.readAsDataURL(file);
      });
    }

    var clearCustomFontBtn = el('clearCustomFont');
    if (clearCustomFontBtn) {
      clearCustomFontBtn.addEventListener('click', function () {
        settings.customFontData = '';
        if (customFontFileInput) customFontFileInput.value = '';
        render();
        persist(0);
        setStatus('Font file cleared');
      });
    }

    el('fontScale').addEventListener('input', function () {
      settings.fontScale = Number(el('fontScale').value);
      el('fontScaleOut').value = Math.round(settings.fontScale * 100) + '%';
      persist();
    });

    el('radius').addEventListener('input', function () {
      settings.radius = Number(el('radius').value);
      el('radiusOut').value = settings.radius + 'px';
      persist();
    });

    el('boldText').addEventListener('change', function () {
      settings.boldText = el('boldText').checked;
      persist(0);
    });

    el('compact').addEventListener('change', function () {
      settings.compact = el('compact').checked;
      persist(0);
    });

    el('reduceEffects').addEventListener('change', function () {
      settings.reduceEffects = el('reduceEffects').checked;
      persist(0);
    });

    el('highlightBlockedWords').addEventListener('change', function () {
      settings.highlightBlockedWords = el('highlightBlockedWords').checked;
      persist(0);
    });

    el('hideProfileThemes').addEventListener('change', function () {
      settings.hideProfileThemes = el('hideProfileThemes').checked;
      persist(0);
    });

    if (el('webPlayPerformance')) {
      el('webPlayPerformance').addEventListener('change', function () {
        settings.webPlayPerformance = el('webPlayPerformance').checked;
        persist(0);
      });
    }

    if (el('language')) {
      el('language').addEventListener('change', function () {
        settings.language = el('language').value;
        render();
        persist(0);
      });
    }

    el('customCSS').addEventListener('input', function () {
      settings.customCSS = el('customCSS').value;
      persist();
    });

    el('openSite').addEventListener('click', function () {
      ext.tabs.create({ url: 'https://polyworld.games/' });
      window.close();
    });

    var resetTranslationCacheBtn = el('resetTranslationCache');
    if (resetTranslationCacheBtn) {
      resetTranslationCacheBtn.addEventListener('click', function () {
        if (!window.confirm('Reset the saved translation cache?\n\nThis deletes cached translations stored on this device. Translated pages may load more slowly until translations are cached again.')) return;
        if (PolyKit.resetApiTranslationCache) {
          PolyKit.resetApiTranslationCache().then(function () {
            setStatus('Translation cache reset');
          });
        } else {
          setStatus('Translation cache unavailable');
        }
      });
    }

    el('resetAll').addEventListener('click', function () {
      if (!window.confirm('Reset PolyKit to its default theme?')) return;
      settings = PolyKit.cloneDefaults();
      render();
      persist(0);
    });

    ['accent', 'background', 'panel', 'text'].forEach(bindColor);
  }

  function load() {
    storage.get([KEY, LOCATION_WARNING_TEST_KEY], function (data) {
      locationWarningTestUntil = Number(data && data[LOCATION_WARNING_TEST_KEY]) || 0;
      settings = PolyKit.normalizeSettings(data && data[KEY] ? data[KEY] : PolyKit.DEFAULT_SETTINGS);
      render();
    });
  }

  if (ext.storage && ext.storage.onChanged) {
    ext.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local') return;
      if (changes[LOCATION_WARNING_TEST_KEY]) {
        locationWarningTestUntil = Number(changes[LOCATION_WARNING_TEST_KEY].newValue) || 0;
        updateLanguagePingWarning();
        applyPopupI18n();
      }
      if (changes[KEY]) {
        settings = PolyKit.normalizeSettings(changes[KEY].newValue || PolyKit.DEFAULT_SETTINGS);
        render();
      }
    });
  }

  if (globalThis.matchMedia) {
    var mq = globalThis.matchMedia('(prefers-color-scheme: dark)');
    var onMq = function () {
      if (settings.mode === 'system' || settings.mode === 'site') render();
    };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }

  buildPresets();
  buildFonts();
  buildLanguages();
  bind();
  render();
  load();
})();
