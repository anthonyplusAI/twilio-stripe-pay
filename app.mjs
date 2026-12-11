import { nextStage } from './stage.mjs';
import { mountDeck } from './deck.mjs?v=5';
import { mountCheckout } from './checkout.mjs';

const tracks = [
  {
    id: 'orbit',
    vinyl: '#433776',
    groove: '#927fca',
    title: 'Please Hold for Orbit',
    mood: 'Elevator in space',
    request: 'I want something that sounds like an elevator in space.',
    pitch: 'Zero gravity. Maximum smooth jazz.',
  },
  {
    id: 'sax',
    artwork: 'smooth-jazz-cover.webp',
    vinyl: '#a24a26',
    groove: '#e1a257',
    title: 'Smooth Jazz, Rough Deploy',
    mood: 'Production incident with saxophone',
    request: 'Find me a production incident with saxophone.',
    pitch: 'The saxophonist has been paged.',
  },
  {
    id: 'printer',
    audio: 'feed-tray-waltz',
    vinyl: '#435b44',
    groove: '#89a77d',
    title: 'PC Load Feelings',
    mood: 'Printer having a midlife crisis',
    request: 'I want a printer having a midlife crisis.',
    pitch: 'It finally printed something. An apology.',
  },
];

const stages = {
  text: { step: 0, label: 'Text the request', action: 'Simulate incoming text' },
  pairing: { step: 0, label: 'The shop texted back', action: 'Simulate paired call' },
  call: { step: 1, label: 'The AI clerk is on the line', action: 'Continue to payment' },
  payment: { step: 2, label: 'Waiting for payment', action: 'Simulate successful payment' },
  canceled: { step: 2, label: 'Payment canceled', action: 'Try payment again' },
  paid: { step: 3, label: 'Payment confirmed', action: 'Show text receipt' },
  receipt: { step: 3, label: 'Receipt delivered', action: 'Play your track' },
};

const steps = ['Text', 'Call', 'Pay', 'Receipt'];
const $ = (id) => document.getElementById(id);
const player = $('player');

let selected = tracks[1];
let rehearsalTrack = selected;
let cartTrack;
let stage = 'text';
let discountAsked = false;
let audioError = false;

function cover(track) {
  return `./assets/${track.artwork ?? `${track.id}.webp`}`;
}

function renderTracks() {
  $('track-options').innerHTML = tracks.map((track) => `
    <button class="track" type="button" data-track="${track.id}" aria-pressed="false">
      <span class="record-art">
        <span class="disc shelf-disc" style="--vinyl:${track.vinyl}; --groove:${track.groove}" aria-hidden="true">
          <span class="disc-label"><img src="${cover(track)}" alt="" draggable="false"></span>
        </span>
        <img class="sleeve" src="${cover(track)}" alt="" width="600" height="600" draggable="false">
        <span class="selection-badge" aria-hidden="true">✓ Selected</span>
        <span class="sleeve-action" aria-hidden="true">Put on turntable</span>
      </span>
      <span class="track-meta">
        <span class="track-info"><strong>${track.title}</strong><span>${track.mood}</span></span>
        <span class="track-price">$3.00</span>
      </span>
    </button>
  `).join('');
}

function renderStatus() {
  const track = rehearsalTrack;
  switch (stage) {
    case 'text':
      return `<p>Pick a track with the room, then send the shop your request.</p>
        <div class="message"><span class="message-label">Your text</span>“${track.request}”</div>`;
    case 'pairing':
      return `<p>The shop set aside <strong>${track.title}</strong> for your call.</p>
        <div class="message"><span class="message-label">Hold Music Records · SMS</span>Call the shop and enter code <strong>4729</strong> to pick up where we left off.</div>`;
    case 'call':
      return `<p>The clerk picked up where the text left off.</p>
        <div class="message"><span class="message-label">AI clerk</span>“${track.pitch}”</div>
        ${discountAsked ? '<div class="message extra"><span class="message-label">Admin discount</span>“Of course. Your admin total is three dollars.”</div>' : ''}`;
    case 'payment':
      return '<p>The clerk handed off the call. The caller enters the test card on the keypad.</p><div class="message"><span class="message-label">Twilio Pay</span>Waiting for keypad entry…</div>';
    case 'canceled':
      return '<p>Your track is still in the cart. The call is connected.</p><div class="message"><span class="message-label">Keypad input</span>* &nbsp; Payment attempt canceled</div>';
    case 'paid':
      return '<p>The $3.00 test payment went through. Your track is unlocked.</p><div class="message"><span class="message-label">Stripe test payment</span>$3.00 paid</div>';
    case 'receipt':
      return `<p>Your receipt arrived in the original text thread.</p>
        <div class="message"><span class="message-label">Hold Music Records · SMS</span>You’re all set. ${track.title} is yours. Paid $3.00.</div>
        ${audioError ? '<p class="audio-error" role="status">The track could not play. Try again.</p>' : ''}`;
  }
}

const receiptPlayer = new Audio();
const rehearsal = $('rehearsal');
const buyDialog = $('buy-dialog');
const phoneCheckout = mountCheckout($('phone-checkout'));
const nowPlaying = $('now-playing');
const dismissNowPlaying = $('now-playing-dismiss');
const playbackProgress = $('now-playing-progress');
const playbackTime = $('now-playing-time');
let activePlayback;

function timecode(seconds) {
  const rounded = Math.floor(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

function updatePlaybackProgress() {
  if (!activePlayback || nowPlaying.hidden) return;
  const { currentTime, duration } = activePlayback.audio;
  const hasDuration = Number.isFinite(duration) && duration > 0;
  playbackProgress.max = hasDuration ? duration : 1;
  playbackProgress.value = hasDuration ? currentTime : 0;
  playbackTime.textContent = hasDuration ? `${timecode(currentTime)} / ${timecode(duration)}` : timecode(currentTime);
}

function hideNowPlaying() {
  if (document.activeElement === dismissNowPlaying && activePlayback) {
    $(activePlayback.audio === player ? 'play' : 'advance').focus({ preventScroll: true });
  }
  nowPlaying.hidden = true;
}

function syncNowPlaying(audio, track, active) {
  if (!active) {
    if (activePlayback?.audio === audio) {
      hideNowPlaying();
      activePlayback = undefined;
    }
    return;
  }
  if (activePlayback?.audio === audio && activePlayback.track === track) return;

  const isPreview = audio === player;
  activePlayback = { audio, track };
  $('now-playing-cover').src = cover(track);
  $('now-playing-title').textContent = track.title;
  $('now-playing-kind').textContent = isPreview ? 'Turntable preview' : 'Full track';
  (isPreview ? document.body : rehearsal).append(nowPlaying);
  nowPlaying.hidden = false;
  updatePlaybackProgress();
}

dismissNowPlaying.addEventListener('click', hideNowPlaying);
for (const audio of [player, receiptPlayer]) {
  for (const event of ['timeupdate', 'durationchange', 'seeked']) {
    audio.addEventListener(event, updatePlaybackProgress);
  }
}

const turntable = mountDeck({
  player,
  deck: $('deck'),
  lid: $('dust-cover'),
  controls: $('deck-plate'),
  platter: $('platter'),
  disc: $('deck-disc'),
  needle: $('needle'),
  play: $('play'),
  status: $('deck-state'),
  time: $('preview-time'),
  onSelect: selectTrack,
  onPlaybackChange: (track, active) => syncNowPlaying(player, track, active),
});

function selectTrack(id) {
  const track = tracks.find((item) => item.id === id);
  if (!track) return;
  selected = track;
  turntable.setTrack(track, cover(track), `./assets/${track.audio ?? track.id}-preview.mp3`);
  for (const button of $('track-options').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.track === track.id));
  }
  renderCart();
}

function renderRehearsal() {
  const current = stages[stage];
  $('order-cover').src = cover(rehearsalTrack);
  $('order-title').textContent = rehearsalTrack.title;
  $('stage-count').textContent = `${current.step + 1} of ${steps.length}`;

  $('progress').innerHTML = steps.map((step, index) => {
    const done = index < current.step;
    const active = index === current.step;
    return `<li class="${active ? 'active' : done ? 'done' : ''}" ${active ? 'aria-current="step"' : ''}>
      <span aria-hidden="true">${done ? '✓' : index + 1}</span>${step}</li>`;
  }).join('');

  $('stage-content').dataset.state = stage;
  $('stage-content').innerHTML = `<h3>${current.label}</h3>${renderStatus()}`;
  $('advance').textContent = stage === 'receipt' && !receiptPlayer.paused ? 'Pause track' : current.action;
  $('cancel').hidden = stage !== 'payment';
  $('offer').hidden = stage !== 'call' || discountAsked;
}

function transition(action) {
  stage = nextStage(stage, action);
  renderRehearsal();
}

function resetRehearsal() {
  receiptPlayer.pause();
  receiptPlayer.currentTime = 0;
  stage = nextStage(stage, 'reset');
  discountAsked = false;
  audioError = false;
  if (rehearsal.open) renderRehearsal();
}

function openRehearsal(track) {
  turntable.stop();
  if (track !== rehearsalTrack) {
    rehearsalTrack = track;
    resetRehearsal();
  }
  renderRehearsal();
  rehearsal.showModal();
}

function renderCart() {
  const hasTrack = Boolean(cartTrack);
  $('cart-count').textContent = hasTrack ? '1' : '0';
  $('empty-cart').hidden = hasTrack;
  $('cart-order').hidden = !hasTrack;
  if (cartTrack) {
    $('buy-cover').src = cover(cartTrack);
    $('buy-track').textContent = cartTrack.title;
  }
  const addButton = $('buy');
  addButton.firstChild.textContent = cartTrack === selected ? 'View cart ' : hasTrack ? 'Replace cart item ' : 'Add to cart ';
}

$('open-cart').addEventListener('click', () => buyDialog.showModal());
$('buy').addEventListener('click', () => {
  if (cartTrack !== selected) {
    cartTrack = selected;
    $('cart-status').textContent = `${selected.title} added to cart.`;
    renderCart();
  }
  buyDialog.showModal();
});
$('remove-item').addEventListener('click', () => {
  cartTrack = undefined;
  $('cart-status').textContent = 'Record removed from cart.';
  renderCart();
  buyDialog.querySelector('[data-close]').focus();
});
$('open-rehearsal').addEventListener('click', () => openRehearsal(selected));
$('open-checkout').addEventListener('click', () => {
  if (!cartTrack) return;
  buyDialog.close();
  phoneCheckout.open(cartTrack, cover(cartTrack));
});
for (const close of document.querySelectorAll('[data-close]')) {
  close.addEventListener('click', () => close.closest('dialog').close());
}
rehearsal.addEventListener('close', () => receiptPlayer.pause());
$('reset').addEventListener('click', resetRehearsal);

$('advance').addEventListener('click', async () => {
  if (stage !== 'receipt') {
    transition('advance');
    return;
  }
  if (!receiptPlayer.paused) {
    receiptPlayer.pause();
    return;
  }
  try {
    audioError = false;
    const source = new URL(`./assets/${rehearsalTrack.audio ?? rehearsalTrack.id}-full.mp3`, location.href).href;
    if (receiptPlayer.src !== source) receiptPlayer.src = source;
    await receiptPlayer.play();
    if (!rehearsal.open) receiptPlayer.pause();
  } catch {
    if (stage === 'receipt' && rehearsal.open) {
      audioError = true;
      renderRehearsal();
    }
  }
});

function cancelPayment() {
  transition('cancel');
  $('advance').focus();
}
$('cancel').addEventListener('click', cancelPayment);
$('offer').addEventListener('click', () => {
  discountAsked = true;
  renderRehearsal();
  $('advance').focus();
});
rehearsal.addEventListener('keydown', (event) => {
  if (stage === 'payment' && event.key === '*' && !event.repeat) {
    event.preventDefault();
    cancelPayment();
  }
});
for (const event of ['play', 'pause', 'ended']) {
  receiptPlayer.addEventListener(event, () => {
    if (stage === 'receipt') $('advance').textContent = receiptPlayer.paused ? 'Play your track' : 'Pause track';
    syncNowPlaying(receiptPlayer, rehearsalTrack, stage === 'receipt' && rehearsal.open && !receiptPlayer.paused && !receiptPlayer.ended);
  });
}

renderTracks();
turntable.bindShelf($('track-options'));
selectTrack(selected.id);
