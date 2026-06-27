(function () {
  const carousel = document.getElementById('carousel');
  if (!carousel) return;
  
  const slides = Array.from(carousel.querySelectorAll('.slide'));
  const btnPrev = document.getElementById('prev');
  const btnNext = document.getElementById('next');
  const btnPlayPause = document.getElementById('playPause');
  const dotsWrap = document.getElementById('dots');

  let current = 0;
  let autoplay = true;
  let interval = 5000;
  let timer = null;

  // Create dots
  slides.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'dot' + (i === 0 ? ' active' : '');
    d.dataset.index = i;
    d.addEventListener('click', () => goTo(parseInt(d.dataset.index)));
    dotsWrap.appendChild(d);
  });

  function updateDots() {
    dotsWrap.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('active', i === current));
  }

  function playCurrentVideo() {
    slides.forEach((s, i) => {
      const v = s.querySelector('video');
      if (!v) return;
      v.muted = true;
      if (i === current) { v.play().catch(() => { }); }
      else { try { v.pause(); v.currentTime = 0; } catch (e) { } }
    });
  }

  function goTo(index) {
    current = (index + slides.length) % slides.length;
    const gap = 0;
    const left = current * (carousel.clientWidth + gap);
    carousel.scrollTo({ left, behavior: 'smooth' });
    updateDots();
    playCurrentVideo();
  }

  function next() { goTo(current + 1); }
  function prev() { goTo(current - 1); }

  btnNext?.addEventListener('click', () => { next(); resetTimer(); });
  btnPrev?.addEventListener('click', () => { prev(); resetTimer(); });
  btnPlayPause?.addEventListener('click', () => {
    autoplay = !autoplay;
    btnPlayPause.textContent = autoplay ? 'Pause' : 'Play';
    if (autoplay) startTimer(); else stopTimer();
  });

  // Swipe support
  let touchStartX = 0;
  carousel.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });

  carousel.addEventListener('touchend', e => {
    const touchEndX = e.changedTouches[0].screenX;
    const diff = touchStartX - touchEndX;
    if (Math.abs(diff) > 50) {
      if (diff > 0) next();
      else prev();
      resetTimer();
    }
  });

  function startTimer() { stopTimer(); timer = setInterval(() => { next(); }, interval); }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function resetTimer() { if (autoplay) { stopTimer(); startTimer(); } }

  // Keyboard navigation
  carousel.setAttribute('tabindex', '0');
  carousel.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { next(); resetTimer(); }
    if (e.key === 'ArrowLeft') { prev(); resetTimer(); }
  });

  // Init
  goTo(0);
  if (autoplay) startTimer();
})();