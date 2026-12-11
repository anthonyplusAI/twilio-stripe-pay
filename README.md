# Hold Music Records

**Making Payments with Your Voice** · A 20-minute Twilio and Stripe developer meetup demo

Pick a fictional record, cue it on a browser turntable, and walk through buying it over the phone. The room gets to choose which record we play.

[Run the storefront](#run-it-locally) · [Follow the talk](DEMO.md) · [See what’s next](TODO.md)

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/orbit.webp" width="220" alt="Purple record sleeve with a ringed planet"><br>
      <strong>Please Hold for Orbit</strong><br>
      Elevator in space
    </td>
    <td align="center" width="33%">
      <img src="assets/smooth-jazz-cover.webp" width="220" alt="Gold record sleeve with a saxophone"><br>
      <strong>Smooth Jazz, Rough Deploy</strong><br>
      Production incident with saxophone
    </td>
    <td align="center" width="33%">
      <img src="assets/printer.webp" width="220" alt="Green record sleeve with a printer and a sad face"><br>
      <strong>PC Load Feelings</strong><br>
      Printer having a midlife crisis
    </td>
  </tr>
</table>

## Run it locally

Clone the repo with the GitHub CLI, then start a local server with Python 3. If you already have the files, run the last command from the repository root.

```sh
gh repo clone anthonyplusAI/twilio-stripe-pay
cd twilio-stripe-pay
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [localhost:4173](http://127.0.0.1:4173/). The storefront runs in your browser with bundled audio and artwork. The customer checkout screen needs a live backend to open the SMS handoff and receive order updates. Rehearsal mode provides a local simulation.

1. **Cue a record.** Click the dust cover to lift it. Drag a record from its sleeve onto the platter, or click its sleeve.
2. **Play.** Press the round motor button and drag the needle onto the record. The audio starts once the platter has spun up and the needle is down.
3. **Scratch or eject.** Drag the vinyl around the spindle to scratch. Pull it off the platter to eject it.
4. **Open phone checkout.** Add the record to your cart and continue to phone checkout. The customer screen shows what to text and where to watch for updates.
5. **Run the backup.** Open **Rehearsal mode** in the footer for a guided simulation. Press `*` during the simulated payment to try the cancellation and retry path.

## The planned live flow

```mermaid
flowchart LR
    SMS["Text a request"] --> Shop["AI record clerk<br/>Twilio Agent Connect<br/>Conversation Orchestrator"]
    Shop --> Voice["Call the shop<br/>ConversationRelay"]
    Voice --> Pay["Pay by keypad<br/>Twilio Pay → Stripe"]
    Pay --> Receipt["Unlock the track<br/>Send an SMS receipt"]
```

The shopping conversation gives the voice clerk context for the recommendation. The app carries the selected record into the call, then hands off keypad entry to Twilio Pay on that same call. A confirmed Stripe test payment unlocks the track and triggers the receipt. The [run of show](DEMO.md) covers the handoff, the admin-discount joke, and the backup demo.
