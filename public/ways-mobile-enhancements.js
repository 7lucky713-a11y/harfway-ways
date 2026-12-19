(() => {
  const STYLE_ID = 'ways-mobile-enhancements-style';
  const VOLUME_KEY = 'ways_mobile_volume_v1';

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      @media (max-width:899px){
        .ways-mobile-volume{
          display:flex;
          align-items:center;
          height:32px;
          padding:0 8px;
          border:1px solid #ffffff3d;
          border-radius:999px;
          background:#050505cc;
        }
        .ways-mobile-volume input{
          width:64px;
          height:12px;
          margin:0;
          accent-color:var(--accent,#efff35);
          cursor:pointer;
        }
        .ways-ad-mobile.landscape > video,
        .ways-ad-mobile.landscape .ways-ad-mobile-media{
          object-fit:contain!important;
          object-position:center!important;
          background:#000!important;
        }
        .ways-ad-mobile.portrait > video,
        .ways-ad-mobile.portrait .ways-ad-mobile-media{
          object-fit:cover!important;
          object-position:center!important;
          background:#000!important;
        }
      }
      @media (max-width:380px){
        .ways-mobile-volume{padding:0 6px}
        .ways-mobile-volume input{width:50px}
      }
    `;
    document.head.appendChild(style);
  }

  function readVolume() {
    try {
      const raw = localStorage.getItem(VOLUME_KEY);
      if (raw !== null && raw !== '') {
        const stored = Number(raw);
        if (Number.isFinite(stored)) return Math.max(0, Math.min(0.8, stored));
      }
    } catch {}
    return 0.8;
  }

  let mobileVolume = readVolume();

  function saveVolume(value) {
    mobileVolume = Math.max(0, Math.min(0.8, Number(value) || 0));
    try { localStorage.setItem(VOLUME_KEY, String(mobileVolume)); } catch {}
  }

  const CANONICAL_AUDIO_ORIGIN = 'https://ways.harf-way.com';
  const elementVolumeSupport = new WeakMap();
  const audioRoutes = new WeakMap();
  let mobileAudioContext = null;

  function supportsElementVolume(video) {
    if (elementVolumeSupport.has(video)) return elementVolumeSupport.get(video);
    const previous = video.volume;
    let supported = false;
    try {
      video.volume = 0.5;
      supported = Math.abs(Number(video.volume) - 0.5) < 0.02;
      video.volume = previous;
    } catch {
      try { video.volume = previous; } catch {}
    }
    elementVolumeSupport.set(video, supported);
    return supported;
  }

  function getAudioContext() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    if (!mobileAudioContext) mobileAudioContext = new Context();
    return mobileAudioContext;
  }

  function applyVideoVolume(video, activate = false) {
    if (!video) return false;
    if (supportsElementVolume(video)) {
      video.volume = mobileVolume;
      return true;
    }

    const canonicalOrigin = window.location.origin === CANONICAL_AUDIO_ORIGIN;
    const canUseAudioContext = !!(window.AudioContext || window.webkitAudioContext);
    if (!canonicalOrigin || !canUseAudioContext) return false;

    let route = audioRoutes.get(video);
    const shouldCreateRoute = activate || mobileAudioContext?.state === 'running';
    if (!route && shouldCreateRoute) {
      try {
        const context = getAudioContext();
        if (!context) return false;
        const source = context.createMediaElementSource(video);
        const gain = context.createGain();
        source.connect(gain);
        gain.connect(context.destination);
        route = { gain };
        audioRoutes.set(video, route);
      } catch {
        return false;
      }
    }

    if (!route) return true;
    const context = getAudioContext();
    route.gain.gain.setTargetAtTime(mobileVolume, context.currentTime, 0.015);
    if (activate && context.state !== 'running') context.resume().catch(() => {});
    return true;
  }

  function updateSliderAvailability() {
    const slider = document.querySelector('#mVolume');
    if (!slider) return;
    const videos = [...document.querySelectorAll('.m-card video, .ways-ad-mobile video')];
    const needsAudioContext = videos.some((video) => !supportsElementVolume(video));
    const canUseAudioContext = window.location.origin === CANONICAL_AUDIO_ORIGIN
      && !!(window.AudioContext || window.webkitAudioContext);
    const unavailableOnPreview = needsAudioContext && !canUseAudioContext;
    slider.disabled = unavailableOnPreview;
    slider.title = unavailableOnPreview
      ? 'スマートフォンの音量調整は本番URLで確認できます'
      : `音量 ${Math.round(mobileVolume * 100)}%`;
    const sound = document.querySelector('#mSound');
    if (sound) sound.title = unavailableOnPreview
      ? 'Previewでは音量調整を確認できません'
      : '音声';
  }

  function applyVolume(scope = document, activate = false) {
    scope.querySelectorAll?.('.m-card video, .ways-ad-mobile video').forEach((video) => {
      applyVideoVolume(video, activate);
    });
    updateSliderAvailability();
  }

  function syncSoundToVolume() {
    const sound = document.querySelector('#mSound');
    if (!sound) return;
    const soundOn = sound.classList.contains('on');
    if (mobileVolume <= 0 && soundOn) sound.click();
    if (mobileVolume > 0 && !soundOn) sound.click();
    applyVolume(document);
  }

  function mountVolumeSlider() {
    const tools = document.querySelector('.mobile .m-tools');
    const sound = document.querySelector('#mSound');
    if (!tools || !sound || document.querySelector('#mVolume')) return false;

    const wrap = document.createElement('label');
    wrap.className = 'ways-mobile-volume';
    wrap.setAttribute('aria-label', '音量');

    const slider = document.createElement('input');
    slider.id = 'mVolume';
    slider.type = 'range';
    slider.min = '0';
    slider.max = '0.8';
    slider.step = '0.05';
    slider.value = String(mobileVolume);
    slider.setAttribute('aria-label', '音量');
    slider.title = `音量 ${Math.round(mobileVolume * 100)}%`;

    slider.addEventListener('input', () => {
      saveVolume(slider.value);
      slider.title = `音量 ${Math.round(mobileVolume * 100)}%`;
      syncSoundToVolume();
      applyVolume(document, true);
    });

    wrap.appendChild(slider);
    sound.insertAdjacentElement('afterend', wrap);
    applyVolume(document);
    return true;
  }

  function setOrientation(card, width, height) {
    if (!card || !width || !height) return;
    card.classList.remove('portrait', 'landscape');
    card.classList.add(height > width ? 'portrait' : 'landscape');
  }

  function prepareAdCard(card) {
    if (!card || card.dataset.waysOrientationReady === '1') return;
    card.dataset.waysOrientationReady = '1';

    card.classList.remove('portrait');
    card.classList.add('landscape');

    const image = card.querySelector('.ways-ad-mobile-media');
    if (image) {
      const applyImage = () => setOrientation(card, image.naturalWidth, image.naturalHeight);
      if (image.complete && image.naturalWidth) applyImage();
      else image.addEventListener('load', applyImage, { once: true });
    }

    const video = card.querySelector('video');
    if (video) {
      const applyVideo = () => setOrientation(card, video.videoWidth, video.videoHeight);
      if (video.videoWidth) applyVideo();
      else video.addEventListener('loadedmetadata', applyVideo, { once: true });
      video.volume = mobileVolume;
    }
  }

  function scan(scope = document) {
    mountVolumeSlider();
    applyVolume(scope);
    scope.querySelectorAll?.('.ways-ad-mobile').forEach(prepareAdCard);
  }

  function boot() {
    addStyles();
    scan(document);
    const sound = document.querySelector('#mSound');
    sound?.addEventListener('click', () => applyVolume(document, true), true);
    document.addEventListener('pointerdown', () => {
      if (innerWidth >= 900) return;
      const context = getAudioContext();
      if (context && context.state !== 'running') context.resume().catch(() => {});
      applyVolume(document, true);
    }, { capture: true, once: true });

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches?.('.ways-ad-mobile')) prepareAdCard(node);
          node.querySelectorAll?.('.ways-ad-mobile').forEach(prepareAdCard);
          applyVolume(node);
        }
      }
      mountVolumeSlider();
    });

    observer.observe(document.body, { childList: true, subtree: true });

    // Mobile game cards already expose a round pause button. Mirror that same
    // play/pause behavior on direct taps to the video surface, without
    // changing links, tags, sound controls, or desktop behavior.
    document.addEventListener('click', (event) => {
      if (innerWidth >= 900) return;

      const card = event.target?.closest?.('.m-card');
      if (!card) return;

      // Do not hijack intentional UI interactions layered over the video.
      if (event.target?.closest?.('button, a, input, label, .m-meta, .m-context, .m-tools')) {
        return;
      }

      const video = card.querySelector('video');
      if (!video) return;

      const pauseButton = card.querySelector('.m-pause');

      event.preventDefault();
      event.stopPropagation();

      if (video.paused) {
        video.play().then(() => {
          if (pauseButton) pauseButton.textContent = '⏸';
        }).catch(() => {
          if (pauseButton) pauseButton.textContent = '▶';
        });
      } else {
        video.pause();
        if (pauseButton) pauseButton.textContent = '▶';
      }
    }, true);

    // Keep the visible mobile pause button in sync even when playback state is
    // changed by the feed observer or by the direct video tap handler above.
    document.addEventListener('play', (event) => {
      if (innerWidth >= 900) return;
      if (!(event.target instanceof HTMLVideoElement)) return;
      const card = event.target.closest('.m-card');
      const pauseButton = card?.querySelector('.m-pause');
      if (pauseButton) pauseButton.textContent = '⏸';
    }, true);

    document.addEventListener('pause', (event) => {
      if (innerWidth >= 900) return;
      if (!(event.target instanceof HTMLVideoElement)) return;
      const card = event.target.closest('.m-card');
      const pauseButton = card?.querySelector('.m-pause');
      if (pauseButton) pauseButton.textContent = '▶';
    }, true);

    // Desktop promoted shelf cards are stage-open controls. Their card click
    // must never perform a native/default navigation to the advertiser URL.
    // The existing ways-ads.js click handler is allowed to continue and
    // renders the promoted video/image in the center stage; only the explicit
    // PROMOTED STORE CTA should navigate away from WAYS.
    document.addEventListener('click', (event) => {
      if (innerWidth < 900) return;
      if (!event.target?.closest?.('.ways-ad-card')) return;
      event.preventDefault();
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
