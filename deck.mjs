const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrapDegrees = (value) => ((value + 540) % 360) - 180;

const spinUpMs = 650;

export function mountDeck({ player, deck, lid, controls, platter, disc, play, needle, status, time, onSelect, onPlaybackChange }) {
  let liveTrack;
  let motorSince;
  let needleDown = false;
  let movingNeedle;
  let startTimer;
  let rotation = 0;
  let frame = 0;
  let lastFrame;
  let scratch;
  let audioContext;
  let mediaJob;
  let mediaUrl;
  let playRequest = 0;
  let bufferJob;
  let nextGrainTime = 0;
  let playError = false;

  function drawRotation() {
    disc.style.setProperty('--rotation', `${rotation}deg`);
    platter.style.setProperty('--rotation', `${rotation}deg`);
  }

  function spin(timestamp) {
    if (lastFrame !== undefined) {
      const speed = clamp((timestamp - motorSince) / spinUpMs, .12, 1);
      rotation = (rotation + (timestamp - lastFrame) * .27 * speed) % 360;
    }
    lastFrame = timestamp;
    drawRotation();
    frame = requestAnimationFrame(spin);
  }

  function updateControls() {
    const running = motorSince !== undefined;
    const spinning = running && !scratch;
    deck.dataset.motor = String(running);
    deck.dataset.needleDown = String(needleDown);
    play.setAttribute('aria-label', running ? 'Stop turntable motor' : 'Start turntable motor');
    play.setAttribute('aria-pressed', String(running));
    needle.setAttribute('aria-label', needleDown ? 'Lift needle' : 'Move needle onto record');
    needle.disabled = !liveTrack;
    status.textContent = playError ? 'Preview unavailable. Lift and lower the needle to retry.'
      : !liveTrack ? 'Platter empty' : player.paused ? `${liveTrack.title} loaded` : `Playing ${liveTrack.title}`;
    onPlaybackChange(liveTrack, Boolean(liveTrack && running && needleDown && (!player.paused || scratch?.wasPlaying)));
    if (spinning && !frame) frame = requestAnimationFrame(spin);
    if (!spinning && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = undefined;
    }
  }

  lid.addEventListener('click', () => {
    deck.dataset.coverOpen = 'true';
    controls.inert = false;
    lid.disabled = true;
    play.focus({ preventScroll: true });
  }, { once: true });

  function updateTime() {
    time.hidden = !Number.isFinite(player.duration);
    const format = (seconds) => `0:${String(Math.floor(seconds)).padStart(2, '0')}`;
    if (!time.hidden) time.textContent = `${format(player.currentTime)} / ${format(player.duration)}`;
  }

  function setTrack(track, artwork, preview) {
    if (liveTrack === track) {
      player.currentTime = 0;
      return;
    }
    stop();
    liveTrack = track;
    disc.hidden = false;
    player.removeAttribute('src');
    player.load();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = undefined;
    // A local blob is seekable even on static servers without byte ranges.
    const loading = fetch(preview, { cache: 'no-cache' }).then(async (response) => {
      if (!response.ok) throw new Error('Missing preview');
      const blob = await response.blob();
      if (mediaJob === loading) {
        mediaUrl = URL.createObjectURL(blob);
        player.src = mediaUrl;
      }
      return blob;
    }).catch(() => undefined);
    mediaJob = loading;
    disc.style.setProperty('--vinyl', track.vinyl);
    disc.style.setProperty('--groove', track.groove);
    disc.querySelector('img').src = artwork;
    rotation = 0;
    bufferJob = undefined;
    playError = false;
    drawRotation();
    updateControls();
    updateTime();
  }

  async function start() {
    if (!liveTrack || !needleDown || motorSince === undefined || scratch) return;
    const request = ++playRequest;
    playError = false;
    primeAudio();
    const media = await mediaJob;
    if (request !== playRequest || scratch) return;
    try {
      if (!media) throw new Error('Missing preview');
      await player.play();
    } catch {
      if (request === playRequest && !scratch && player.paused) {
        playError = true;
        updateControls();
      }
    }
  }

  function schedulePlayback() {
    clearTimeout(startTimer);
    if (!liveTrack || !needleDown || motorSince === undefined || scratch) return;
    const remaining = spinUpMs - (performance.now() - motorSince);
    if (remaining > 0) startTimer = setTimeout(start, remaining);
    else void start();
  }

  function pauseAudio() {
    clearTimeout(startTimer);
    playRequest += 1;
    player.pause();
  }

  function setNeedle(down) {
    needleDown = down && Boolean(liveTrack);
    deck.style.removeProperty('--needle-angle');
    if (!needleDown) pauseAudio();
    updateControls();
    if (needleDown) {
      primeAudio();
      schedulePlayback();
    }
  }

  function stop() {
    motorSince = undefined;
    setNeedle(false);
  }

  play.addEventListener('click', () => {
    if (motorSince !== undefined) {
      motorSince = undefined;
      pauseAudio();
    } else {
      motorSince = performance.now();
      if (liveTrack) primeAudio();
      schedulePlayback();
    }
    updateControls();
  });

  needle.addEventListener('pointerdown', (event) => {
    if (!liveTrack || !event.isPrimary || event.button !== 0 || scratch) return;
    movingNeedle = { id: event.pointerId, x: event.clientX, y: event.clientY };
    needle.setPointerCapture(event.pointerId);
    deck.dataset.needleMoving = 'true';
    primeAudio();
  });

  needle.addEventListener('pointermove', (event) => {
    if (event.pointerId !== movingNeedle?.id) return;
    if (!movingNeedle.moved && Math.hypot(event.clientX - movingNeedle.x, event.clientY - movingNeedle.y) < 8) return;
    movingNeedle.moved = true;
    if (needleDown) setNeedle(false);
    const pivot = center(deck.querySelector('.arm-base'));
    const degrees = Math.atan2(pivot.x - event.clientX, event.clientY - pivot.y) * 180 / Math.PI;
    deck.style.setProperty('--needle-angle', `${clamp(degrees, -12, 90)}deg`);
  });

  function finishNeedle(event) {
    if (event.pointerId !== movingNeedle?.id) return;
    const { moved } = movingNeedle;
    movingNeedle = undefined;
    deck.dataset.needleMoving = 'false';
    if (moved) setNeedle(event.type === 'pointerup' && isOnPlatter(event, .92));
  }

  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    needle.addEventListener(event, finishNeedle);
  }
  needle.addEventListener('click', (event) => {
    if (event.detail === 0) setNeedle(!needleDown);
  });

  function primeAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audioContext ??= new Audio();
      if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
      bufferJob ??= mediaJob
        .then((media) => media.arrayBuffer())
        .then((bytes) => audioContext.decodeAudioData(bytes))
        .then((forward) => {
          const reverse = audioContext.createBuffer(forward.numberOfChannels, forward.length, forward.sampleRate);
          for (let channel = 0; channel < forward.numberOfChannels; channel += 1) {
            reverse.copyToChannel(forward.getChannelData(channel).slice().reverse(), channel);
          }
          return { forward, reverse };
        })
        .catch(() => undefined);
    } catch {
      // Playback and seeking still work on browsers without decoded scratch audio.
    }
  }

  function playGrain(position, rate, gesture) {
    if (!bufferJob || audioContext.state !== 'running') return;
    const now = audioContext.currentTime;
    if (now < nextGrainTime) return;
    nextGrainTime = now + .035;
    void bufferJob.then((buffers) => {
      if (!buffers || scratch !== gesture) return;
      const source = audioContext.createBufferSource();
      const gain = audioContext.createGain();
      const at = audioContext.currentTime;
      const backward = rate < 0;
      source.buffer = backward ? buffers.reverse : buffers.forward;
      const speed = clamp(Math.abs(rate), .35, 3);
      const offset = clamp(backward ? source.buffer.duration - position : position, 0, source.buffer.duration - .025);
      source.playbackRate.value = speed;
      gain.gain.setValueAtTime(.001, at);
      gain.gain.linearRampToValueAtTime(.48, at + .008);
      gain.gain.exponentialRampToValueAtTime(.001, at + .07);
      source.connect(gain).connect(audioContext.destination);
      source.start(at, offset);
      source.stop(at + .073);
    });
  }

  function angle(event) {
    const { left, top, width, height } = platter.getBoundingClientRect();
    const x = event.clientX - left - width / 2;
    const y = event.clientY - top - height / 2;
    if (Math.hypot(x, y) < width * .09) return null;
    return Math.atan2(y, x) * 180 / Math.PI;
  }

  function isOnPlatter(event, radius = 1) {
    const target = center(platter);
    return Math.hypot(event.clientX - target.x, event.clientY - target.y) <= target.size * radius / 2;
  }

  disc.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || !liveTrack || scratch || movingNeedle || recordFlight) return;
    scratch = {
      id: event.pointerId,
      angle: angle(event),
      time: event.timeStamp,
      position: player.currentTime,
      wasPlaying: !player.paused,
    };
    pauseAudio();
    disc.setPointerCapture(event.pointerId);
    deck.dataset.scratching = 'true';
    nextGrainTime = 0;
    primeAudio();
    updateControls();
  });

  disc.addEventListener('pointermove', (event) => {
    if (event.pointerId !== scratch?.id) return;
    if (!scratch.lifted && !isOnPlatter(event, 1.15)) {
      const card = Array.from(shelf.querySelectorAll('[data-track]')).find((option) => option.dataset.track === liveTrack.id);
      const ghost = makeGhost(card);
      ghost.style.setProperty('--rotation', `${rotation}deg`);
      placeGhost(ghost, event.clientX, event.clientY, disc.offsetWidth * .93);
      scratch.lifted = { card, ghost };
      stop();
      deck.dataset.lifting = 'true';
    }
    if (scratch.lifted) {
      placeGhost(scratch.lifted.ghost, event.clientX, event.clientY, disc.offsetWidth * .93);
      deck.dataset.over = String(isOnPlatter(event));
      return;
    }
    const next = angle(event);
    if (next === null) {
      scratch.angle = null;
      return;
    }
    const delta = scratch.angle === null ? 0 : wrapDegrees(next - scratch.angle);
    const elapsed = Math.max(8, event.timeStamp - scratch.time);
    scratch.angle = next;
    scratch.time = event.timeStamp;
    if (Math.abs(delta) < .2) return;
    rotation += delta;
    drawRotation();
    if (Number.isFinite(player.duration)) {
      scratch.position = clamp(scratch.position + delta / 270, 0, Math.max(0, player.duration - .025));
      player.currentTime = scratch.position;
      if (needleDown && motorSince !== undefined) playGrain(scratch.position, delta / .27 / elapsed, scratch);
    }
  });

  function endScratch(event) {
    if (event.pointerId !== scratch?.id) return;
    const { lifted, wasPlaying } = scratch;
    scratch = undefined;
    deck.dataset.scratching = 'false';
    deck.dataset.lifting = 'false';
    deck.dataset.over = 'false';
    if (lifted) {
      if (event.type === 'pointerup' && !isOnPlatter(event)) unload(lifted);
      else lifted.ghost.remove();
    }
    if (!wasPlaying || lifted || !needleDown || motorSince === undefined) updateControls();
    schedulePlayback();
  }

  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    disc.addEventListener(event, endScratch);
  }
  disc.addEventListener('keydown', (event) => {
    if (event.key === 'Delete' && liveTrack && !scratch) {
      event.preventDefault();
      unload();
      play.focus();
      return;
    }
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || !Number.isFinite(player.duration)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    player.currentTime = clamp(player.currentTime + direction * .35, 0, Math.max(0, player.duration - .025));
    rotation += direction * 35;
    drawRotation();
  });

  for (const event of ['play', 'pause']) player.addEventListener(event, updateControls);
  player.addEventListener('ended', () => {
    stop();
    player.currentTime = 0;
  });
  for (const event of ['loadedmetadata', 'timeupdate', 'emptied']) player.addEventListener(event, updateTime);

  let drag;
  let skipClick = false;
  let recordFlight;
  let shelf;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function makeGhost(card) {
    const ghost = card.querySelector('.shelf-disc').cloneNode(true);
    ghost.className = 'disc drag-record';
    ghost.setAttribute('aria-hidden', 'true');
    document.body.append(ghost);
    return ghost;
  }

  function placeGhost(ghost, x, y, size) {
    ghost.style.width = `${size}px`;
    ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    return ghost.style.transform;
  }

  function center(element) {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2, size: element.offsetWidth };
  }

  function unload(lifted) {
    stop();
    liveTrack = undefined;
    mediaJob = undefined;
    bufferJob = undefined;
    player.removeAttribute('src');
    player.load();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = undefined;
    disc.hidden = true;
    updateControls();
    updateTime();
    if (!lifted) return;
    const { card, ghost } = lifted;
    const to = center(card.querySelector('.shelf-disc'));
    if (reducedMotion.matches || to.y < 0 || to.y > window.innerHeight) {
      ghost.remove();
      return;
    }
    ghost.animate([
      { transform: ghost.style.transform, width: ghost.style.width },
      { transform: `translate(${to.x}px, ${to.y}px) translate(-50%, -50%) rotate(10deg)`, width: `${to.size}px` },
    ], { duration: 440, easing: 'ease-in-out', fill: 'forwards' })
      .addEventListener('finish', () => ghost.remove(), { once: true });
  }

  function cueRecord(card, ghost = makeGhost(card)) {
    stop();
    if (recordFlight) {
      recordFlight.card.classList.remove('pulling');
      recordFlight.ghost.remove();
      recordFlight.animation.cancel();
      recordFlight = undefined;
    }

    const from = center(ghost.style.transform ? ghost : card.querySelector('.shelf-disc'));
    const to = center(platter);
    to.size *= .914;
    if (reducedMotion.matches || to.y < 0 || to.y > window.innerHeight) {
      ghost.remove();
      card.classList.remove('pulling');
      deck.dataset.loading = 'false';
      onSelect(card.dataset.track);
      if (to.y < 0 || to.y > window.innerHeight) deck.scrollIntoView({ block: 'center' });
      return;
    }

    const start = placeGhost(ghost, from.x, from.y, from.size);
    const extracted = `translate(${from.x + from.size * .4}px, ${from.y - from.size * .05}px) translate(-50%, -50%) rotate(12deg)`;
    const above = `translate(${to.x + to.size * .06}px, ${to.y - to.size * .06}px) translate(-50%, -50%) rotate(26deg)`;
    const landing = `translate(${to.x}px, ${to.y}px) translate(-50%, -50%) rotate(35deg)`;
    const alreadyHeld = card.classList.contains('pulling');
    card.classList.add('pulling');
    deck.dataset.loading = 'true';
    const lift = { transform: start, width: `${from.size}px` };
    const land = { transform: landing, width: `${to.size}px` };
    const hover = { transform: above, width: `${to.size * 1.05}px`, offset: .8 };
    const frames = alreadyHeld ? [lift, land] : [
      lift, { transform: extracted, width: `${from.size}px`, offset: .28 }, hover, land,
    ];
    const animation = ghost.animate(frames, {
      duration: alreadyHeld ? 290 : 900,
      easing: 'cubic-bezier(.32,.7,.27,1)',
      fill: 'forwards',
    });
    recordFlight = { animation, ghost, card };
    animation.addEventListener('finish', () => {
      ghost.remove();
      card.classList.remove('pulling');
      deck.dataset.loading = 'false';
      recordFlight = undefined;
      onSelect(card.dataset.track);
    }, { once: true });
  }

  function bindShelf(element) {
    shelf = element;
    shelf.addEventListener('pointerdown', (event) => {
      const art = event.target.closest('.record-art');
      if (controls.inert || !art || !event.isPrimary || event.button !== 0 || drag) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, card: art.closest('[data-track]') };
    });

    window.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.id) return;
      if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 9) return;
      if (!drag.ghost) {
        drag.ghost = makeGhost(drag.card);
        const from = center(drag.card.querySelector('.shelf-disc'));
        if (!reducedMotion.matches) {
          drag.ghost.animate([
            { translate: `${from.x - event.clientX}px ${from.y - event.clientY}px`, scale: .8 },
            { translate: '0 0', scale: 1 },
          ], { duration: 150, easing: 'ease-out' });
        }
        deck.dataset.dragging = 'true';
        drag.card.classList.add('pulling');
      }
      placeGhost(drag.ghost, event.clientX, event.clientY, Math.min(280, platter.clientWidth * .78));
      deck.dataset.over = String(isOnPlatter(event));
    });

    function finishDrag(event) {
      if (event.pointerId !== drag?.id) return;
      const { card, ghost } = drag;
      drag = undefined;
      if (!ghost) return;
      skipClick = true;
      setTimeout(() => { skipClick = false; }, 0);
      deck.dataset.over = 'false';
      deck.dataset.dragging = 'false';
      if (event.type === 'pointerup' && isOnPlatter(event)) {
        cueRecord(card, ghost);
      } else {
        ghost.remove();
        card.classList.remove('pulling');
      }
    }
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('lostpointercapture', finishDrag);

    shelf.addEventListener('click', (event) => {
      const card = event.target.closest('[data-track]');
      if (!card || skipClick) return;
      if (controls.inert) {
        lid.scrollIntoView({ block: 'nearest' });
        lid.focus({ preventScroll: true });
        return;
      }
      cueRecord(card);
    });
  }

  return { bindShelf, setTrack, stop };
}
