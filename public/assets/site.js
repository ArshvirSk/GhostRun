(function () {
  'use strict';

  var APK_URL = 'https://github.com/ArshvirSk/GhostRun/releases/latest';
  var BASE_URL = window.location.pathname.indexOf('/GhostRun') === 0
    ? window.location.origin + '/GhostRun'
    : window.location.origin;

  function normalizeCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
  }

  function normalizeHandle(raw) {
    return String(raw || '')
      .trim()
      .replace(/^@+/, '')
      .replace(/[^A-Za-z0-9_]/g, '')
      .slice(0, 20);
  }

  function isAndroidUA() {
    return /Android/i.test(navigator.userAgent);
  }

  function isMobileUA() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  function buildJoinUrls(code) {
    var clean = normalizeCode(code) || 'WXYZ';
    return {
      code: clean,
      deepLink: 'ghost-run://join?code=' + encodeURIComponent(clean),
      intentUrl:
        'intent://join?code=' +
        encodeURIComponent(clean) +
        '#Intent;scheme=ghost-run;package=com.ghostrun.app;end',
      webUrl: BASE_URL + '/join/?code=' + encodeURIComponent(clean),
    };
  }

  function buildFriendUrls(handle) {
    var clean = normalizeHandle(handle) || 'VESPER';
    return {
      handle: clean,
      deepLink: 'ghost-run://friends?add=' + encodeURIComponent(clean),
      intentUrl:
        'intent://friends?add=' +
        encodeURIComponent(clean) +
        '#Intent;scheme=ghost-run;package=com.ghostrun.app;end',
      webUrl: BASE_URL + '/invite/?add=' + encodeURIComponent(clean),
    };
  }

  function launchAppUrl(deepLink, intentUrl) {
    var target = isAndroidUA() && intentUrl ? intentUrl : deepLink;
    window.location.href = target;
  }

  function renderQR(el, value) {
    if (!el || !window.GhostRunQR || !value) return;
    window.GhostRunQR.toString(
      value,
      {
        type: 'svg',
        margin: 1,
        color: { dark: '#101014', light: '#ffffff' },
      },
      function (err, svg) {
        if (!err && svg) {
          el.innerHTML = svg;
        }
      }
    );
  }

  function copyWithFeedback(btn, text, label) {
    if (!btn || !text) return;
    var original = label || btn.textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        btn.textContent = 'Copied!';
        setTimeout(function () {
          btn.textContent = original;
        }, 1600);
      });
    } else {
      btn.textContent = text;
    }
  }

  // Export shared helpers for /join/ and /invite/ pages
  window.GhostRunWeb = {
    APK_URL: APK_URL,
    BASE_URL: BASE_URL,
    normalizeCode: normalizeCode,
    normalizeHandle: normalizeHandle,
    isAndroidUA: isAndroidUA,
    isMobileUA: isMobileUA,
    buildJoinUrls: buildJoinUrls,
    buildFriendUrls: buildFriendUrls,
    launchAppUrl: launchAppUrl,
    renderQR: renderQR,
    copyWithFeedback: copyWithFeedback,
  };

  // Adaptive Navbar Theme Tracking
  function initNav() {
    var nav = document.querySelector('.nav');
    if (!nav) return;

    var toggle = document.getElementById('nav-toggle');
    var drawer = document.getElementById('nav-drawer');
    if (toggle && drawer) {
      toggle.addEventListener('click', function () {
        var open = drawer.classList.toggle('open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      drawer.querySelectorAll('a').forEach(function (link) {
        link.addEventListener('click', function () {
          drawer.classList.remove('open');
          toggle.setAttribute('aria-expanded', 'false');
        });
      });
    }

    var themedBands = Array.prototype.slice.call(
      document.querySelectorAll('[data-theme]')
    );
    if (!themedBands.length) return;

    function updateNavTheme() {
      var probeY = 45;
      var active = 'dark';
      for (var i = 0; i < themedBands.length; i++) {
        var rect = themedBands[i].getBoundingClientRect();
        if (rect.top <= probeY && rect.bottom >= probeY) {
          active = themedBands[i].getAttribute('data-theme') || 'dark';
          break;
        }
      }
      nav.setAttribute('data-nav-theme', active);
    }

    updateNavTheme();
    window.addEventListener('scroll', updateNavTheme, { passive: true });
    window.addEventListener('resize', updateNavTheme);
  }

  // Scroll Reveal Observer
  function initReveals() {
    var items = document.querySelectorAll('.reveal');
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) {
        el.classList.add('in');
      });
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    items.forEach(function (el) {
      io.observe(el);
    });
  }

  // Homepage Interactive Elements
  function initHome() {
    // 0. If root page is hit with legacy query params (?add=... or ?code=...), forward seamlessly
    var path = window.location.pathname;
    var isHomePath = path === '/' || path === '/GhostRun' || path === '/GhostRun/' || /\/index\.html$/i.test(path);
    var params = new URLSearchParams(window.location.search);
    if (isHomePath && (params.get('add') || params.get('friend') || params.get('friend_invite'))) {
      window.location.replace('./invite/' + window.location.search);
      return;
    }
    if (isHomePath && params.get('code')) {
      window.location.replace('./join/?code=' + encodeURIComponent(normalizeCode(params.get('code'))));
      return;
    }

    // 1. Hero Quick Join Form
    var heroForm = document.getElementById('hero-join-form');
    var heroInput = document.getElementById('hero-code-input');
    if (heroForm && heroInput) {
      heroInput.addEventListener('input', function () {
        heroInput.value = normalizeCode(heroInput.value);
      });
      heroForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var clean = normalizeCode(heroInput.value);
        if (clean.length === 4) {
          window.location.href = './join/?code=' + encodeURIComponent(clean);
        } else {
          window.location.href = './join/';
        }
      });
    }

    // 2. Hero Phone Afterimage Theme Toggle
    var flipBtn = document.getElementById('hero-theme-flip');
    var heroImg = document.getElementById('hero-phone-img');
    var heroToastText = document.getElementById('hero-toast-text');
    if (flipBtn && heroImg) {
      var modeIndex = 0;
      var presets = [
        {
          label: 'Radar HUD · Dark',
          src: './assets/screens/hud-ping-dark.png',
          toast: '3 Runners swept 12s ago. Sector shrinks in 02:00.',
        },
        {
          label: 'Play Hub · Dark',
          src: './assets/screens/play-hub-dark.png',
          toast: 'Squad code WXYZ active — 3 operatives ready.',
        },
        {
          label: 'Daylight · Light',
          src: './assets/screens/play-hub-light.png',
          toast: 'Daylight mode active for bright sun visibility.',
        },
      ];
      flipBtn.addEventListener('click', function () {
        modeIndex = (modeIndex + 1) % presets.length;
        var next = presets[modeIndex];
        heroImg.src = next.src;
        flipBtn.textContent = next.label + ' ↻';
        if (heroToastText) heroToastText.textContent = next.toast;
      });
    }

    // 3. Website <-> App Connection Workbench
    var wbMode = 'code';
    var wbInput = document.getElementById('wb-input');
    var wbQr = document.getElementById('wb-qr');
    var wbUri = document.getElementById('wb-uri');
    var wbOpen = document.getElementById('wb-open-btn');
    var wbCopy = document.getElementById('wb-copy-btn');
    var wbTitle = document.getElementById('wb-preview-title');
    var tabBtns = document.querySelectorAll('[data-wb-mode]');

    function syncWorkbench() {
      if (!wbInput || !wbQr) return;
      var urls;
      if (wbMode === 'code') {
        var cleanCode = normalizeCode(wbInput.value) || 'K7P2';
        urls = buildJoinUrls(cleanCode);
        if (wbTitle) wbTitle.textContent = 'Lobby ' + urls.code + ' · Match Invite';
      } else {
        var cleanHandle = normalizeHandle(wbInput.value) || 'VESPER';
        urls = buildFriendUrls(cleanHandle);
        if (wbTitle) wbTitle.textContent = '@' + urls.handle + ' · Operative Beacon';
      }
      renderQR(wbQr, urls.webUrl);
      if (wbUri) wbUri.textContent = urls.deepLink + '  |  ' + urls.webUrl;
      if (wbOpen) {
        wbOpen.href = urls.deepLink;
        wbOpen.setAttribute('data-intent', urls.intentUrl);
        wbOpen.setAttribute('data-web', urls.webUrl);
      }
      if (wbCopy) {
        wbCopy.setAttribute('data-copy', urls.webUrl);
      }
    }

    if (tabBtns.length && wbInput) {
      tabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          tabBtns.forEach(function (b) {
            b.classList.remove('active');
          });
          btn.classList.add('active');
          wbMode = btn.getAttribute('data-wb-mode') || 'code';
          if (wbMode === 'code') {
            wbInput.maxLength = 4;
            wbInput.placeholder = 'Enter 4-char code (e.g. K7P2)';
            wbInput.value = 'K7P2';
          } else {
            wbInput.maxLength = 20;
            wbInput.placeholder = 'Enter operative handle (e.g. VESPER)';
            wbInput.value = 'VESPER';
          }
          syncWorkbench();
        });
      });

      wbInput.addEventListener('input', syncWorkbench);
      syncWorkbench();
    }

    if (wbOpen) {
      wbOpen.addEventListener('click', function (e) {
        if (isAndroidUA()) {
          e.preventDefault();
          launchAppUrl(wbOpen.href, wbOpen.getAttribute('data-intent'));
        }
      });
    }

    if (wbCopy) {
      wbCopy.addEventListener('click', function () {
        copyWithFeedback(wbCopy, wbCopy.getAttribute('data-copy'), 'Copy Invite Link');
      });
    }

    // 4. Filterable 9-Mode Showcase
    var filterPills = document.querySelectorAll('[data-mode-filter]');
    var modeCards = document.querySelectorAll('[data-mode-cat]');
    if (filterPills.length && modeCards.length) {
      filterPills.forEach(function (pill) {
        pill.addEventListener('click', function () {
          filterPills.forEach(function (p) {
            p.classList.remove('active');
          });
          pill.classList.add('active');
          var cat = pill.getAttribute('data-mode-filter');
          modeCards.forEach(function (card) {
            if (cat === 'all' || card.getAttribute('data-mode-cat') === cat) {
              card.removeAttribute('hidden');
            } else {
              card.setAttribute('hidden', '');
            }
          });
        });
      });
    }

    // 5. Bento Light/Dark Flip Demo
    var bentoFlip = document.getElementById('bento-theme-flip');
    var bentoImg = document.getElementById('bento-theme-img');
    if (bentoFlip && bentoImg) {
      var showingLight = false;
      bentoFlip.addEventListener('click', function () {
        showingLight = !showingLight;
        bentoImg.src = showingLight
          ? './assets/screens/play-hub-light.png'
          : './assets/screens/play-hub-dark.png';
        bentoFlip.textContent = showingLight ? 'Switch to Stealth Dark' : 'Switch to Daylight';
      });
    }

    // 6. Smart OS CTA behavior on Nav Get App
    var navDownload = document.getElementById('nav-download-cta');
    if (navDownload && isAndroidUA()) {
      navDownload.href = APK_URL;
      navDownload.textContent = 'Download APK';
    }

    // 7. Live Web Telemetry Stats Rollup (if public-telemetry is live)
    if (window.GhostRunTelemetry) {
      var statOps = document.getElementById('stat-operatives');
      var statOpsDesc = document.getElementById('stat-operatives-desc');
      var statRounds = document.getElementById('stat-rounds');
      var statRoundsDesc = document.getElementById('stat-rounds-desc');
      var statDist = document.getElementById('stat-distance');
      var statDistDesc = document.getElementById('stat-distance-desc');
      if (statOps && statRounds && statDist) {
        window.GhostRunTelemetry.getStats()
          .then(function (data) {
            if (!data || typeof data.total_rounds !== 'number') return;
            if (data.total_operatives > 0) {
              window.GhostRunTelemetry.animateValue(statOps, data.total_operatives, '+');
              if (statOpsDesc) {
                statOpsDesc.textContent = 'Registered operatives deployed across 9 distinct stealth and pursuit modes.';
              }
            }
            if (data.total_rounds > 0) {
              window.GhostRunTelemetry.animateValue(statRounds, data.total_rounds, '');
              if (statRoundsDesc) {
                statRoundsDesc.textContent = 'Live matches executed with anti-cheat RLS, 150m route trim, and offline fallbacks.';
              }
            }
            if (data.estimated_distance_km > 0) {
              window.GhostRunTelemetry.animateValue(statDist, Math.round(data.estimated_distance_km), 'km');
              if (statDistDesc) {
                statDistDesc.textContent = 'Foot distance tracked across real parks, campuses, and neighborhood streets.';
              }
            }
          })
          .catch(function () {
            // Static metrics remain as fallback
          });
      }
    }

    // 8. Interactive 9:16 Reels Selector
    var reelCards = document.querySelectorAll('.reel-card[data-reel]');
    if (reelCards.length) {
      reelCards.forEach(function (card) {
        card.addEventListener('click', function () {
          reelCards.forEach(function (c) {
            c.classList.remove('active');
          });
          card.classList.add('active');
        });
      });
    }

    // 9. Multi-Language Web Localization Switcher (NF-20 across homepage + all subpages)
    var WEB_DICT = {
      en: {
        heroTitle: 'The city is your arena. <span class="accent">Run before the ping.</span>',
        heroLede: 'Friends split into Runners and Hunters on foot across parks, campuses, and city blocks. The phone runs the radar clock, enforces boundaries, verifies in-person tags, and wipes raw routes when you are done.',
        deployBtn: 'Deploy →',
        connectTitle: 'From link to lobby in 5 seconds.',
        sidesTitle: 'Pick your role, then run.',
        modesTitle: 'Never play the same chase twice.',
        navHome: 'Home',
        navLeaderboards: 'Leaderboards',
        navPosterMaker: 'Poster Maker',
        navHq: 'HQ Events',
        navJoin: 'Join Code',
        subLeaderboards: 'Seasonal Echo Standings.',
        subMake: 'Assemble the squad in one post.',
        subHq: 'The whole campus plays. Your organizers run the board.',
        subJoin: 'Deploy to Lobby'
      },
      es: {
        heroTitle: 'La ciudad es tu arena. <span class="accent">Corre antes del pulso.</span>',
        heroLede: 'Divídanse en Corredores y Cazadores a pie por parques y calles. El teléfono lleva el reloj de radar, valida capturas y borra rutas privadas al terminar.',
        deployBtn: 'Entrar →',
        connectTitle: 'Del enlace al lobby en 5 segundos.',
        sidesTitle: 'Elige tu rol y corre.',
        modesTitle: 'Nunca juegues la misma persecución.',
        navHome: 'Inicio',
        navLeaderboards: 'Clasificación',
        navPosterMaker: 'Carteles',
        navHq: 'Eventos HQ',
        navJoin: 'Unirse',
        subLeaderboards: 'Clasificación de Temporada Echo.',
        subMake: 'Reúne al escuadrón en un cartel.',
        subHq: 'Todo el campus juega. Tus organizadores controlan el panel.',
        subJoin: 'Entrar al Lobby'
      },
      de: {
        heroTitle: 'Die Stadt ist deine Arena. <span class="accent">Lauf vor dem Ping.</span>',
        heroLede: 'Teilt euch in Läufer und Jäger auf echten Straßen auf. Das Smartphone steuert den Radar-Takt, prüft Grenzen und schützt deine privaten Routen.',
        deployBtn: 'Starten →',
        connectTitle: 'Vom Link in die Lobby in 5 Sekunden.',
        sidesTitle: 'Wähle deine Rolle und los.',
        modesTitle: 'Keine Jagd gleicht der anderen.',
        navHome: 'Start',
        navLeaderboards: 'Rangliste',
        navPosterMaker: 'Poster-Studio',
        navHq: 'HQ Events',
        navJoin: 'Beitreten',
        subLeaderboards: 'Saisonale Echo-Rangliste.',
        subMake: 'Trommle das Squad mit einem Poster zusammen.',
        subHq: 'Der ganze Campus spielt. Eure Organisatoren steuern das Board.',
        subJoin: 'Lobby beitreten'
      },
      fr: {
        heroTitle: 'La ville est ton arène. <span class="accent">Cours avant le ping.</span>',
        heroLede: 'Séparez-vous en Fugitifs et Chasseurs à pied dans la rue. Le téléphone gère le radar, vérifie les captures et efface vos trajets privés.',
        deployBtn: 'Rejoindre →',
        connectTitle: 'Du lien au salon en 5 secondes.',
        sidesTitle: 'Choisis ton camp et fonce.',
        modesTitle: 'Ne rejoue jamais la même traque.',
        navHome: 'Accueil',
        navLeaderboards: 'Classement',
        navPosterMaker: 'Affiches',
        navHq: 'Événements HQ',
        navJoin: 'Code Salon',
        subLeaderboards: 'Classement Saisonnier Echo.',
        subMake: 'Rassemble l’escouade avec une affiche.',
        subHq: 'Tout le campus joue. Vos organisateurs pilotent le tableau.',
        subJoin: 'Rejoindre le Salon'
      },
      ja: {
        heroTitle: '街がそのままアリーナになる。<span class="accent">ピングの前に走れ。</span>',
        heroLede: 'ランナーとハンターに分かれて公園や市街地でリアル追跡バトル。スマホがレーダーと境界線を管理し、終了後は経路プライバシーを自動保護します。',
        deployBtn: '参加 →',
        connectTitle: 'リンクから5秒でロビーへ接続。',
        sidesTitle: '役割を選んで駆け出そう。',
        modesTitle: '同じチェイスは二度と起きない。',
        navHome: 'ホーム',
        navLeaderboards: 'ランキング',
        navPosterMaker: 'ポスター作成',
        navHq: 'HQイベント',
        navJoin: 'コード参加',
        subLeaderboards: 'シーズンEchoランキング',
        subMake: 'ポスター1枚で仲間を招集',
        subHq: 'キャンパス全体がフィールドに。進行はHQで一元管理。',
        subJoin: 'ロビーに参加'
      }
    };

    function applyWebLocale(loc) {
      var dict = WEB_DICT[loc] || WEB_DICT.en;
      var h1 = document.querySelector('.hero-copy h1');
      var lede = document.querySelector('.hero-copy .lede');
      var deploy = document.querySelector('#hero-join-form button[type="submit"]');
      var connectH2 = document.querySelector('#connect h2');
      var sidesH2 = document.querySelector('#features h2');
      var modesH2 = document.querySelector('#modes h2');
      if (h1) h1.innerHTML = dict.heroTitle;
      if (lede) lede.textContent = dict.heroLede;
      if (deploy) deploy.textContent = dict.deployBtn;
      if (connectH2) connectH2.textContent = dict.connectTitle;
      if (sidesH2) sidesH2.textContent = dict.sidesTitle;
      if (modesH2) modesH2.textContent = dict.modesTitle;

      // Translate subpage primary headings & shared nav links
      var path = window.location.pathname;
      if (path.indexOf('/leaderboards') !== -1) {
        var lbH1 = document.querySelector('.board-hero h1');
        if (lbH1) lbH1.textContent = dict.subLeaderboards;
      } else if (path.indexOf('/make') !== -1) {
        var mkH1 = document.querySelector('.studio-wrap h1');
        if (mkH1) mkH1.textContent = dict.subMake;
      } else if (path.indexOf('/hq') !== -1) {
        var hqH1 = document.querySelector('.hq-hero h1');
        if (hqH1) hqH1.textContent = dict.subHq;
      } else if (path.indexOf('/join') !== -1) {
        var jH1 = document.getElementById('join-headline');
        if (jH1) jH1.textContent = dict.subJoin;
      }

      document.querySelectorAll('.nav-links a').forEach(function (a) {
        var href = a.getAttribute('href') || '';
        if (href === '../' || href === '#top') a.textContent = dict.navHome;
        else if (href.indexOf('leaderboards') !== -1) a.textContent = dict.navLeaderboards;
        else if (href.indexOf('make') !== -1) a.textContent = dict.navPosterMaker;
        else if (href.indexOf('hq') !== -1) a.textContent = dict.navHq;
        else if (href.indexOf('join') !== -1) a.textContent = dict.navJoin;
      });

      document.documentElement.lang = loc;
      try { localStorage.setItem('ghostrun_lang', loc); } catch (e) {}
    }

    var langPicker = document.getElementById('lang-picker');
    if (!langPicker) {
      var footerLinks = document.querySelector('.footer-links');
      if (footerLinks) {
        var wrapLbl = document.createElement('label');
        wrapLbl.setAttribute('for', 'lang-picker');
        wrapLbl.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);';
        wrapLbl.innerHTML = '<span>Lang</span><select id="lang-picker" aria-label="Choose language" style="background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:4px 8px;font-size:12px;"><option value="en">English</option><option value="es">Español</option><option value="de">Deutsch</option><option value="fr">Français</option><option value="ja">日本語</option></select>';
        footerLinks.appendChild(wrapLbl);
        langPicker = document.getElementById('lang-picker');
      }
    }

    if (langPicker) {
      try {
        var savedLang = localStorage.getItem('ghostrun_lang');
        if (savedLang && WEB_DICT[savedLang]) {
          langPicker.value = savedLang;
          applyWebLocale(savedLang);
        }
      } catch (e) {}
      langPicker.addEventListener('change', function () {
        applyWebLocale(langPicker.value);
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initNav();
    initReveals();
    initHome();
  });
})();
