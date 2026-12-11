const transitions = {
  text: { advance: 'pairing' },
  pairing: { advance: 'call' },
  call: { advance: 'payment' },
  payment: { advance: 'paid', cancel: 'canceled' },
  canceled: { advance: 'payment' },
  paid: { advance: 'receipt' },
  receipt: {},
};

export function nextStage(stage, action) {
  if (action === 'reset') return 'text';
  return transitions[stage]?.[action] ?? stage;
}
