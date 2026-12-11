const checkoutStatus = {
  awaiting_text: 'Waiting for your text.',
  text_connected: 'The shop replied. Call the number in your messages.',
  call_connected: 'Call connected.',
  payment_pending: 'Waiting for your keypad payment.',
  canceled: 'Payment canceled. Your order is still here if you retry.',
  payment_failed: 'Payment didn’t go through. Check the call for retry options.',
  paid: 'Payment confirmed. Check your texts for the receipt.',
};

async function request(url, options) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  if ([404, 405, 501].includes(response.status)) return undefined;
  if (!response.ok) throw new Error('Checkout request failed');
  return response.json();
}

export function mountCheckout(dialog) {
  const find = (id) => dialog.querySelector(`#${id}`);
  const message = find('checkout-message');
  const copyStatus = find('checkout-copy-status');
  const sms = find('checkout-sms');
  const listen = find('checkout-listen');
  const number = find('checkout-number');
  const retry = find('checkout-retry');
  const status = find('checkout-status');
  const draftOrders = new Map();
  let current;
  let timer;

  function paint(state, label) {
    if (status.dataset.state === state && status.textContent === label) return;
    status.dataset.state = state;
    status.textContent = label;
  }

  function showOrder(order) {
    const { phoneNumber, status: state } = order;
    const waitingForText = state === 'awaiting_text';
    if (message.textContent !== order.message) message.textContent = order.message;
    sms.href = `sms:${phoneNumber}?body=${encodeURIComponent(order.message)}`;
    sms.hidden = !waitingForText;
    number.textContent = phoneNumber;
    number.hidden = !waitingForText;
    listen.hidden = true;
    if (state === 'paid' && order.listenUrl?.startsWith('/') && !order.listenUrl.startsWith('//')) {
      const url = new URL(order.listenUrl, window.location.origin);
      if (url.origin === window.location.origin) {
        listen.href = url.href;
        listen.hidden = false;
      }
    }
    paint(state, checkoutStatus[state]);
  }

  function isCurrent(session) {
    return session === current && dialog.open;
  }

  function schedulePoll(session) {
    if (!isCurrent(session)) return;
    clearTimeout(timer);
    if (session.entry.order.status === 'paid') return;
    timer = setTimeout(async () => {
      try {
        const { order } = session.entry;
        const result = await request(`/api/checkout/${encodeURIComponent(order.id)}`);
        if (!isCurrent(session)) return;
        if (!Object.hasOwn(checkoutStatus, result?.status ?? '')) throw new Error('Invalid checkout status');
        Object.assign(order, { status: result.status, listenUrl: result.listenUrl });
        showOrder(order);
      } catch {
        if (isCurrent(session)) paint('reconnecting', 'Reconnecting to your order…');
      }
      schedulePoll(session);
    }, 1800);
  }

  async function start(session) {
    const { entry, track } = session;
    retry.hidden = true;
    paint('loading', 'Getting your order ready…');
    try {
      if (!entry.order) {
        entry.pending ??= request('/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trackId: track.id, requestId: entry.requestId }),
        }).finally(() => { entry.pending = undefined; });
        const order = await entry.pending;
        if (order) {
          if (typeof order.id !== 'string' || !order.id || !/^\+[1-9]\d{6,14}$/.test(order.phoneNumber) ||
              typeof order.message !== 'string' || !order.message.trim() || !Object.hasOwn(checkoutStatus, order.status)) {
            throw new Error('Invalid checkout order');
          }
          entry.order = order;
        }
      }
      if (!isCurrent(session)) return;
      if (!entry.order) {
        paint('offline', 'Phone checkout isn’t connected in this local preview.');
        return;
      }
      showOrder(entry.order);
      schedulePoll(session);
    } catch {
      if (!isCurrent(session)) return;
      paint('unavailable', 'Couldn’t connect to the record shop.');
      retry.hidden = false;
    }
  }

  retry.addEventListener('click', () => {
    if (current) void start(current);
  });

  find('copy-checkout-message').addEventListener('click', async () => {
    const session = current;
    let feedback;
    try {
      await navigator.clipboard.writeText(message.textContent);
      feedback = 'Copied.';
    } catch {
      feedback = 'Select the message above to copy it.';
    }
    if (!isCurrent(session)) return;
    copyStatus.textContent = feedback;
    copyStatus.hidden = false;
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    clearTimeout(timer);
    current = undefined;
  });

  return {
    open(track, coverUrl) {
      clearTimeout(timer);
      if (!draftOrders.has(track.id)) draftOrders.set(track.id, { requestId: crypto.randomUUID() });
      current = { track, entry: draftOrders.get(track.id) };
      find('checkout-cover').src = coverUrl;
      find('checkout-record').textContent = track.title;
      message.textContent = track.request;
      copyStatus.hidden = true;
      sms.hidden = true;
      listen.hidden = true;
      number.hidden = true;
      dialog.showModal();
      void start(current);
    },
  };
}
