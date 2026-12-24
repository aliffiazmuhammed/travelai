# ADR 0003: Who may share the group chat key with a new member

- **Status:** Proposed (investigation only, nothing built)
- **Date:** 2026-12-24
- **Issue:** #40
- **Related:** `backend/src/services/collab/chatKeys.ts`, `frontend/src/hooks/useTripChatCrypto.ts`, `docs/fellowship-mobile-web-continuity.md`

## Context

Fellowship chat is end-to-end encrypted. Each group has one conversation key
per epoch. The server stores only envelopes: the key wrapped to each member
device's public key. A newly accepted member sees the waiting state until a
browser that holds the key wraps it for their device.

Issue #40 asked whether any online member who holds the key should be able to
share it, not only the host.

## What the code does today

This already works for any member, not only the host:

- `addTripChatEnvelopes` accepts envelopes from **any current member**. The
  server checks that each target is a current member's published device key and
  that a v2 envelope names a wrapper key that member really published. It does
  not check the wrapper's role.
- `healSlots` in `useTripChatCrypto` runs in **every** member's open chat. A
  client that holds the key wraps it for every device slot that is empty or not
  provably openable.

So the stall in a pilot is not a permission rule. In a new group, the host is
usually the only member who has ever opened the chat, so they are the only
keyholder. The first newcomer waits for the host. Later newcomers can be let in
by anyone who already reads the chat.

Issue #40 handles the first case without changing the crypto: the newcomer's
browser calls `POST /:id/chat/key-request`, the host gets one email per member
per epoch, and the host sees "N members are waiting" in the fellowship header
on their next visit.

## Trade-offs

**Any keyholder may share (current behaviour)**

- Faster: the chat unlocks when any reader is online.
- Full history for newcomers is a confirmed product decision, so a member
  sharing the key gives the newcomer nothing the host would not.
- Risk: every keyholder's device is a place the key can leak from. This is true
  whether or not they may share, because they can read the chat anyway.
- Risk: the server chooses which public keys it lists. A malicious or
  compromised server could add a fake device key for a member and wait for any
  keyholder to wrap to it. Limiting sharing to the host only narrows this to
  one client; it does not remove it.

**Only the host may share**

- One trust anchor that is easier to explain.
- Makes the stall worse: nobody can read until the host returns, on every
  device change and every new member.
- Needs a client-side role check. The server cannot enforce it, because the
  wrapper field in an envelope is only as honest as the client that wrote it.

**Server-held or escrowed key**

- Removes the wait entirely.
- Breaks the end-to-end promise. Rejected.

## Recommendation

Keep any-member sharing. Do not narrow it to the host.

If the fake-device-key risk needs to be addressed, the right fix is key
verification, which applies to every keyholder equally: show a short
fingerprint for each member device that members can compare out of band, or
warn when a member gains a new device key. That is a separate piece of work and
is not part of #40.
