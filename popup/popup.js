(function () {
  'use strict';

  if (globalThis.self !== globalThis.top) {
    document.documentElement.classList.add('pk-embedded');
  }

  var PolyKit = globalThis.PolyKit;
  var ext = globalThis.chrome || globalThis.browser;
  if (!PolyKit || !ext || !ext.storage) return;

  var KEY = PolyKit.SETTINGS_KEY;
  var storage = ext.storage.local;
  var settings = PolyKit.cloneDefaults();
  var saveTimer = null;
  var statusTimer = null;
  var uiStyle = document.createElement('style');
  uiStyle.id = 'pk-ui-dynamic';
  document.head.appendChild(uiStyle);

  function el(id) {
    return document.getElementById(id);
  }

  function t(msg) {
    var map = UI_I18N[settings.language] || null;
    if (map && map[msg]) return map[msg];
    if ((settings.language || 'en-US') === 'en-GB' && PolyKit.toBritishSpelling) return PolyKit.toBritishSpelling(msg);
    return msg;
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

  var UI_I18N = {
    es: {
      'Customize & enhance PolyWorld': 'Personaliza y mejora PolyWorld',
      'Appearance': 'Apariencia', 'Match site': 'Coincidir con el sitio', 'Light': 'Claro', 'Dark': 'Oscuro', 'Auto': 'Auto',
      'Twenty Six Point Six is a layout. It works with any of the appearance modes above.': 'Twenty Six Point Six es un diseño. Funciona con cualquiera de los modos de apariencia anteriores.',
      'Themes': 'Temas', 'Colors': 'Colores', 'Use theme colors': 'Usar colores del tema',
      'Accent': 'Acento', 'Background': 'Fondo', 'Panels': 'Paneles', 'Text': 'Texto',
      'Type & layout': 'Tipo y diseño', 'Font': 'Fuente', 'Text size': 'Tamaño de texto', 'Corner radius': 'Radio de esquina',
      'Bold text': 'Texto en negrita', 'Compact navigation': 'Navegación compacta', 'Reduce seasonal effects': 'Reducir efectos de temporada',
      'Utilities': 'Utilidades', 'Language': 'Idioma', 'Experimental': 'Experimental', 'Highlight blocked words in red': 'Resaltar palabras bloqueadas en rojo',
      'Hide custom profile themes': 'Ocultar temas de perfil personalizados',
      'Performance mode on web play': 'Modo de rendimiento en juego web',
      'On /play/ pages: hides page chrome, reduces effects, caps FPS to 30, and limits resolution to 720p.': 'En páginas /play/: oculta la interfaz, reduce efectos, limita a 30 FPS y a resolución 720p.',
      'Custom CSS': 'CSS personalizado', 'Advanced': 'Avanzado',
      'Applied only on polyworld.games. Changes save automatically.': 'Se aplica solo en polyworld.games. Los cambios se guardan automáticamente.',
      'Open PolyWorld ↗': 'Abrir PolyWorld ↗', 'Reset': 'Restablecer', 'Ready': 'Listo',
      'Saving…': 'Guardando…', 'Saved — open PolyWorld tabs update': 'Guardado — las pestañas de PolyWorld se actualizan'
    },
    de: {
      'Customize & enhance PolyWorld': 'PolyWorld anpassen und verbessern',
      'Appearance': 'Darstellung', 'Match site': 'Wie Seite', 'Light': 'Hell', 'Dark': 'Dunkel', 'Auto': 'Auto',
      'Twenty Six Point Six is a layout. It works with any of the appearance modes above.': 'Twenty Six Point Six ist ein Layout. Es funktioniert mit jedem der obigen Darstellungsmodi.',
      'Themes': 'Themen', 'Colors': 'Farben', 'Use theme colors': 'Themenfarben verwenden',
      'Accent': 'Akzent', 'Background': 'Hintergrund', 'Panels': 'Paneele', 'Text': 'Text',
      'Type & layout': 'Schrift & Layout', 'Font': 'Schriftart', 'Text size': 'Textgröße', 'Corner radius': 'Eckenradius',
      'Bold text': 'Fetter Text', 'Compact navigation': 'Kompakte Navigation', 'Reduce seasonal effects': 'Saisonale Effekte reduzieren',
      'Utilities': 'Werkzeuge', 'Language': 'Sprache', 'Experimental': 'Experimentell', 'Highlight blocked words in red': 'Blockierte Wörter rot markieren',
      'Hide custom profile themes': 'Benutzerdefinierte Profilthemen ausblenden',
      'Performance mode on web play': 'Leistungsmodus beim Webspielen',
      'On /play/ pages: hides page chrome, reduces effects, caps FPS to 30, and limits resolution to 720p.': 'Auf /play/-Seiten: blendet Seiten-UI aus, reduziert Effekte, begrenzt auf 30 FPS und 720p.',
      'Custom CSS': 'Benutzerdefiniertes CSS', 'Advanced': 'Erweitert',
      'Applied only on polyworld.games. Changes save automatically.': 'Gilt nur auf polyworld.games. Änderungen werden automatisch gespeichert.',
      'Open PolyWorld ↗': 'PolyWorld öffnen ↗', 'Reset': 'Zurücksetzen', 'Ready': 'Bereit',
      'Saving…': 'Speichern…', 'Saved — open PolyWorld tabs update': 'Gespeichert — offene PolyWorld-Tabs werden aktualisiert'
    }
  };

  function localizeText(text) {
    var lang = settings.language || 'en-US';
    var map = UI_I18N[lang] || null;
    if (map && map[text]) return map[text];
    if (lang === 'en-GB' && PolyKit.toBritishSpelling) return PolyKit.toBritishSpelling(text);
    return text;
  }

  function applyPopupI18n() {
    var lang = settings.language || 'en-US';
    var map = UI_I18N[lang] || null;
    var nodes = document.querySelectorAll('h1,h2,p,span,label,button,option,summary');
    nodes.forEach(function (node) {
      if (node.classList && node.classList.contains('pk-badge-exp')) return;
      if (node.children && node.children.length > 0) {
        // handle labels like "Language <span class=pk-badge-exp>Experimental</span>"
        if (node.tagName === 'LABEL' && node.getAttribute('for') === 'language') {
          var badge = node.querySelector('.pk-badge-exp');
          if (!node.dataset.pkI18n) node.dataset.pkI18n = 'Language';
          var base = localizeText(node.dataset.pkI18n);
          node.childNodes[0].textContent = base + ' ';
          if (badge) { badge.textContent = localizeText('Experimental'); }
          return;
        }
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

    var font = PolyKit.getFont(settings.font);
    var family = '';
    if (font) family = font.id === 'default' ? font.display : font.body;
    document.body.style.fontFamily = family;

    var scale = Number(settings.fontScale) || 1;
    document.documentElement.style.zoom = String(scale);
    uiStyle.textContent = settings.boldText
      ? 'body, body :where(p,span,a,li,dt,dd,td,th,label,button,input,textarea,select,small,strong,h1,h2,h3,h4,h5,h6,legend,figcaption,blockquote,div) { font-weight: 700 !important; }'
      : '';

    el('font').value = settings.font;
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
      select.appendChild(option);
    });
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
      persist(0);
    });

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

    el('resetAll').addEventListener('click', function () {
      if (!window.confirm('Reset PolyKit to its default theme?')) return;
      settings = PolyKit.cloneDefaults();
      render();
      persist(0);
    });

    ['accent', 'background', 'panel', 'text'].forEach(bindColor);
  }

  function load() {
    storage.get(KEY, function (data) {
      settings = PolyKit.normalizeSettings(data && data[KEY] ? data[KEY] : PolyKit.DEFAULT_SETTINGS);
      render();
    });
  }

  if (ext.storage && ext.storage.onChanged) {
    ext.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local' || !changes[KEY]) return;
      settings = PolyKit.normalizeSettings(changes[KEY].newValue || PolyKit.DEFAULT_SETTINGS);
      render();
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
