PolyKit — unofficial utility tools for polyworld.games

A small toolbox for PolyWorld. It does two things well: it lets you customize how polyworld.games looks, and it flags blocked words as you type so you catch them before you post.

WHAT IT DOES

Twenty Six Point Six — an optional classic wide layout for PolyWorld. It brings back a wider, fixed-sidebar layout with a classic rail (balance/currency/quick links) while still working with any appearance mode and your color/radius settings.

Blocked word highlighting — as you type into a text field on polyworld.games/forum/, polyworld.games/settings/, or polyworld.games/profile pages, filtered words get highlighted in red right where you're typing. You see the problem before you hit send. It only runs on those page paths and can be turned off in the popup.

Themes — set accent, background, panel, and text colors for the site, or pick a built-in preset. Switch appearance (match site / light / dark / auto), swap fonts (including Londrina Solid or your own imported .ttf/.otf/.woff/.woff2 font file, stored locally on your device), adjust text size and corner radius, and use compact navigation or reduced seasonal effects. An optional custom CSS box is available for advanced tweaks.

Everything applies live. Open the popup, tweak, done — no reload, no digging through settings.

HOW IT WORKS

PolyKit only customizes polyworld.games. Your settings are stored on your own machine and applied to the page as CSS. If you select Español, Deutsch, Türkçe, Português or Português (Brasil), short English interface text is sent to the LibreTranslate-compatible API at translate.polykit.dev (hosted in the US) to be translated; English (including British English) is handled entirely locally with no network requests. The translation server is located in the US, so the toolbar extension menu shows a higher-ping warning near the Language setting for users who appear to be outside the US (detected locally from time zone/locale) when a translated language is selected; this notice never appears on the website. No data about you, your account, your bricks, your bux, or your browsing is collected.

PERMISSIONS

Access to polyworld.games — required to apply themes/utilities on the site.

Access to translate.polykit.dev — required only when Spanish, German, Turkish, Portuguese or Portuguese (Brazil) translation is enabled.

Storage — required to remember your settings between visits. Stored locally only.

No tabs, no history, no cookies, no all-urls access.

PRIVACY

No analytics, no tracking, no accounts. Outbound requests are translation requests to translate.polykit.dev when Spanish, German, Turkish, Portuguese or Portuguese (Brazil) is selected, and font stylesheet requests to Google Fonts (fonts.googleapis.com / fonts.gstatic.com) used by the popup interface and when Londrina Solid is selected. Imported custom font files are processed and stored entirely locally in browser storage and are never uploaded.

NOT AFFILIATED

This is an unofficial, community-made tool. It is not made by, endorsed by, or affiliated with PolyWorld or its developers. PolyWorld's own team can change their site at any time, and a change may break a feature until PolyKit is updated.

FEEDBACK

If a theme breaks, or a site update breaks the extension, report it on GitHub Issues (PolyKit-PolyWorld-Browser-Extension/extension) and it'll get fixed.
