(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Sticky glass navigation
  const header = document.querySelector('.site-header');
  const setStuck = () => header.classList.toggle('is-stuck', window.scrollY > 24);
  setStuck();
  window.addEventListener('scroll', setStuck, { passive: true });

  // Scroll reveals
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        obs.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(el => observer.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('is-in'));
  }

  // Overlays (menu and lightbox) share the scroll lock and focus handling
  const lockBody = locked => document.body.classList.toggle('is-locked', locked);
  let lastFocused = null;

  const restoreFocus = () => {
    if (lastFocused) lastFocused.focus();
    lastFocused = null;
  };

  // Mobile menu
  const menu = document.getElementById('menu-overlay');
  const menuOpenBtn = document.getElementById('menu-open');
  const menuCloseBtn = document.getElementById('menu-close');

  const setMenu = open => {
    menu.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', String(!open));
    menuOpenBtn.setAttribute('aria-expanded', String(open));
    lockBody(open);
    if (open) {
      lastFocused = menuOpenBtn;
      window.setTimeout(() => menuCloseBtn.focus(), 90);
    } else {
      restoreFocus();
    }
  };

  menuOpenBtn.addEventListener('click', () => setMenu(true));
  menuCloseBtn.addEventListener('click', () => setMenu(false));
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));

  // Fiktives Beispiel: Sprachnotiz / Aufbereitet
  const segBtns = Array.from(document.querySelectorAll('.seg-btn'));
  const exampleRaw = document.getElementById('example-raw');
  const exampleSummary = document.getElementById('example-summary');
  const exampleLabel = document.getElementById('example-label');

  segBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const showSummary = btn.dataset.example === 'summary';
      exampleRaw.hidden = showSummary;
      exampleSummary.hidden = !showSummary;
      exampleLabel.textContent = showSummary ? 'Mögliche Zusammenfassung' : 'Fiktive Sprachnotiz';
      segBtns.forEach(item => {
        const active = item === btn;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
    });
  });

  // Galerie: Pfeiltasten
  const track = document.getElementById('gallery-track');
  const prevBtn = document.getElementById('gallery-prev');
  const nextBtn = document.getElementById('gallery-next');

  const scrollStep = () => {
    const card = track.querySelector('.shot');
    const gap = parseFloat(getComputedStyle(track).columnGap) || 24;
    return card ? card.getBoundingClientRect().width + gap : 300;
  };

  prevBtn.addEventListener('click', () => track.scrollBy({ left: -scrollStep(), behavior: reduceMotion ? 'auto' : 'smooth' }));
  nextBtn.addEventListener('click', () => track.scrollBy({ left: scrollStep(), behavior: reduceMotion ? 'auto' : 'smooth' }));

  // Lightbox
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxClose = document.getElementById('lightbox-close');

  const closeLightbox = () => {
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('aria-hidden', 'true');
    lockBody(false);
    restoreFocus();
  };

  document.querySelectorAll('.shot-frame').forEach(btn => {
    btn.addEventListener('click', () => {
      const img = btn.querySelector('img');
      lastFocused = btn;
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt;
      lightboxCaption.textContent = (btn.dataset.caption || img.alt) + ' · Development Build, nicht final';
      lightbox.classList.add('is-open');
      lightbox.setAttribute('aria-hidden', 'false');
      lockBody(true);
      window.setTimeout(() => lightboxClose.focus(), 90);
    });
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', event => {
    if (event.target === lightbox) closeLightbox();
  });

  // Escape schließt Menü oder Lightbox; Tab bleibt in der offenen Ebene
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (lightbox.classList.contains('is-open')) closeLightbox();
      else if (menu.classList.contains('is-open')) setMenu(false);
      return;
    }
    if (event.key !== 'Tab') return;

    const openLayer = lightbox.classList.contains('is-open') ? lightbox : menu.classList.contains('is-open') ? menu : null;
    if (!openLayer) return;
    const focusables = Array.from(openLayer.querySelectorAll('a[href], button:not([disabled])')).filter(el => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
})();
