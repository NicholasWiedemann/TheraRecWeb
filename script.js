(() => {
  const menuButton = document.querySelector(".menu-toggle");
  const navigation = document.querySelector("#site-nav");

  if (menuButton && navigation) {
    menuButton.addEventListener("click", () => {
      const open = navigation.classList.toggle("open");
      menuButton.setAttribute("aria-expanded", String(open));
      menuButton.setAttribute("aria-label", open ? "Menü schließen" : "Menü öffnen");
    });
    navigation.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
      navigation.classList.remove("open");
      menuButton.setAttribute("aria-expanded", "false");
    }));
  }

  const tabs = document.querySelectorAll(".example-tab");
  const note = document.querySelector("#view-note");
  const sorted = document.querySelector("#view-sorted");
  const paperTitle = document.querySelector("#paper-title");

  tabs.forEach(tab => tab.addEventListener("click", () => {
    const showSorted = tab.dataset.view === "sorted";
    note.hidden = showSorted;
    sorted.hidden = !showSorted;
    paperTitle.textContent = showSorted ? "MÖGLICHE ZUSAMMENFASSUNG" : "PERSÖNLICHE NOTIZ";
    tabs.forEach(item => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  }));

  const lightbox = document.querySelector("#lightbox");
  const lightboxImage = lightbox?.querySelector("img");
  const lightboxCaption = lightbox?.querySelector("p");
  const closeButton = lightbox?.querySelector(".lightbox-close");
  let previousFocus = null;

  const closeLightbox = () => {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.style.overflow = "";
    if (previousFocus) previousFocus.focus();
  };

  document.querySelectorAll(".shot-open").forEach(button => {
    button.addEventListener("click", () => {
      const image = button.querySelector("img");
      if (!image || !lightbox || !lightboxImage) return;
      previousFocus = button;
      lightboxImage.src = image.currentSrc || image.src;
      lightboxImage.alt = image.alt;
      lightboxCaption.textContent = image.alt + " — Development Build, nicht final";
      lightbox.hidden = false;
      document.body.style.overflow = "hidden";
      closeButton?.focus();
    });
  });

  closeButton?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", event => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeLightbox();
  });
})();