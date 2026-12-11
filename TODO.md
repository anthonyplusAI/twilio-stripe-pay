# Demo build checklist

The storefront, cart, turntable audio, and checkout rehearsal run locally. The live SMS, AI call, Stripe test payment, and receipt are the next milestone. See [DEMO.md](DEMO.md) for the show script.

## 1. Make one test purchase end to end

- [ ] Set up a Twilio SMS sender and voice number for the demo. Serve the app's webhook and WebSocket endpoints over public HTTPS and WSS. Keep credentials in the local environment.
- [ ] Connect inbound SMS to Twilio Agent Connect (TAC) and Conversation Orchestrator for shopping. Have the clerk query the three-record catalog and return a short shopping brief with the selected track.
- [ ] Issue an expiring, single-use pairing code. Redeem it on the call and bind the chosen track and order to that call. Load the shopping brief into the voice session.
- [ ] Connect the call directly to ConversationRelay. Let the clerk answer catalog questions and update the selection. Keep the $3.00 price and order confirmation under server control.
- [ ] Configure Twilio Pay and the Stripe test connector. End the ConversationRelay session and continue the same call with TwiML confirmation and `<Pay>`. Verify a $3.00 test charge in Stripe.
- [ ] Handle the payment result on the server. Mark the order paid, unlock the purchased track, and send one receipt with the listening link through Programmable Messaging.

## 2. Make the demo reliable

- [ ] Connect the projected storefront to server order updates. Verify the chosen track, checkout progress, and paid state stay in sync after a refresh or reconnect.
- [ ] Implement the customer checkout screen’s API.
  - `POST /api/checkout` accepts `{ trackId, requestId }`. Validate the record and reuse the order for the same request ID. Return `{ id, phoneNumber, message, status }` with an opaque order ID, the E.164 shop number, and a text message the backend can match to that order.
  - `GET /api/checkout/{id}` returns `{ status, listenUrl? }`. Use `awaiting_text`, `text_connected`, `call_connected`, `payment_pending`, `canceled`, `payment_failed`, or `paid`. Return a same-origin listening link only for confirmed payment.
- [ ] Verify Twilio webhook signatures and correlate callbacks to the expected call and payment attempt. Keep card details outside the AI, transcripts, browser, and app logs.
- [ ] Make payment completion, unlock, and receipt handling safe to repeat. Exercise duplicate callbacks and ensure an uncertain payment result gets resolved before another attempt.
- [ ] Test success, cancel with `*`, retry, hang-up, and a processor decline. Confirm the cart survives cancellation, the track stays locked until a confirmed success, and a retry produces only one successful charge.

## 3. Rehearse on the actual setup

- [ ] Run the complete show with the presenter phone, test card, projected browser, room audio, and Stripe Dashboard. Time all three opening choices and check that the admin-discount gag leaves the cart at $3.00.
- [ ] Record a clean successful run and a short cancellation replay. Keep the local rehearsal open as a fallback and use its reset before going on stage.
