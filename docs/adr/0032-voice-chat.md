# ADR-0032: Voice chat in arcade rooms, relayed by the server

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** ADR-0005, ADR-0006, ADR-0007, ADR-0023, ADR-0027, ADR-0031

## Context

The owner wants players to talk by voice, with the host deciding before the game whether the
microphone may be used. Players are anonymous guests (ADR-0027), Wolf Moon has secrets that voice
must not leak (ADR-0031), and the project allows no third-party origins and keeps the CSP strict.

## Decision

**The host's switch.** A room has `voice`, off when it is created. Only the host may change it, and only
in the lobby (the `voice` action). A player's own microphone is always off until they press **Mic**.

**The server relays; browsers never connect to each other.** A speaking page sends short pieces to
`POST /api/arcade/rooms/:code/voice` (`{ channel, audio }`, the seat token, CSRF as everywhere), and
they leave on the listeners' existing event streams as `{ type: "voice", from, audio }`. **Nothing is
stored, buffered for later or logged**; the route logs nothing below a warning.

**Who hears is the server's decision**, by the same rules as chat (`channel()` and `hears()`): in Wolf
Moon only wolves hear wolves at night, those who are out hear each other, and a villager cannot speak
at night and is sent nothing. A piece carries the audience the page had in mind when it was recorded;
if that is not the speaker's audience now, the piece is **dropped** (`voice_stale`), so a night whisper
that arrives after dawn is never played. The field can only drop sound, never widen who hears it.

**The page closes the microphone whenever the audience changes** and releases the device, so that an
open microphone never starts reaching people its owner did not choose.

**The sound** is 16 kHz mono IMA ADPCM (about 8 kB a second), each piece decodable on its own
(`voice-codec.js`). It is captured with an AudioWorklet from our own origin (`script-src 'self'`; the CSP
did not change), with the browser's echo cancellation and noise suppression, and only sent while the
level says somebody is talking. A listener can switch others' voices off ("Sound", `arcade.voice`).

**Limits.** 12,000 base64 characters a piece; per seat about 14,000 a second (28,000 saved up) and 15
requests a second; 4 speakers at once in a room; 1.5 million characters a second relayed by the whole
server. A listener whose stream is more than 64 kB behind misses pieces. 4,800 requests a minute per
address on the route.

## Alternatives considered

- **WebRTC between browsers:** lower delay, but it shows every player's IP address to the others and
  needs STUN/TURN (a third party, or another service to run and open ports for). Secrecy in Wolf Moon
  would depend on the browser.
- **A media server (SFU):** a heavy new service for a party game.
- **WebSocket:** a new dependency; the event stream and short POSTs already work through Cloudflare.
- **MediaRecorder:** browsers record different formats (WebM, MP4) that others cannot always play.
- **Voice on by default:** guests should not meet an open microphone by surprise.

## Consequences

- Delay is a few tenths of a second plus the network, more than a phone call.
- Every listener costs bandwidth on the server: about 11 kB a second per speaker.
- The host cannot silence one person or switch voice off mid-game; a listener can switch all voices off.
- Echo cancellation is weak for sound played through WebAudio in some browsers: headphones help.
- Voice passes through the server unencrypted beyond TLS. Whoever runs the server could listen.
- Voice needs HTTPS (or localhost).

## Where it lives

- `backend/src/arcade.ts`: the `voice` action, `speak`, `talk`, the route
- `frontend/js/voice.js` (microphone, sending, playing), `voice-codec.js`, `voice-worklet.js`
- `frontend/js/arcade.js`, `frontend/pages/arcade.html`, `frontend/css/arcade.css`: switch, button, who
  is talking; `game-audio.js`: the music ducks

## How to verify

- `backend/test/voice.test.ts`: the switch, limits and Wolf Moon's secrecy; the route in `arcade.test.ts`.
- `frontend/test/voice-codec.test.js`: the codec.
- By hand: two devices, voice on, talk both ways; in Wolf Moon at night a villager hears nothing.

## Changelog

- 2026-12-26: created, together with the implementation. Tried in one browser with a test tone in place
  of the microphone and a scripted second player; not yet with real microphones or two devices.
- 2026-12-27: deployed. Through the production Caddy and Cloudflare, pieces reached a second player in about 0.1 s (median), and the worklet loaded under the production headers. Still a test tone, not a real microphone.
