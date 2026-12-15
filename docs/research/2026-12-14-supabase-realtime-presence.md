# Supabase Realtime Presence: research for "Online now"

Sources: Supabase docs via Context7, guides/realtime/presence.mdx and guides/realtime/authorization.mdx (Dec 14, 2026). Repo uses @supabase/supabase-js 2.120.0 and @supabase/ssr 0.12.7.

## How it works
- Every open tab joins one channel. `channel.track(payload)` announces you; Supabase drops you automatically when the tab closes or the socket dies. Nothing is written to our tables.
- Listen with `.on('presence', { event: 'sync' }, () => channel.presenceState())`, plus `join` and `leave`.
- `config.presence.key` groups several tabs or devices of the same person under one key. We use the profile id.

```ts
const channel = supabase.channel('portal:online', {
  config: { private: true, presence: { key: profileId } },
})
channel
  .on('presence', { event: 'sync' }, () => setOnline(Object.keys(channel.presenceState())))
  .subscribe(async (status) => {
    if (status === 'SUBSCRIBED' && showMeOnline) await channel.track({ at: Date.now() })
  })
// cleanup: supabase.removeChannel(channel)
```

## Who can see and who can announce
- `private: true` makes Supabase check RLS on `realtime.messages` when the channel is joined, using the user's JWT and `realtime.topic()`.
- Reading presence: a `select` policy where `extension = 'presence'`.
- Announcing presence: an `insert` policy where `extension = 'presence'`.
- Our policies: `to authenticated`, `realtime.topic() = 'portal:online'`, `portal.is_approved()` and `portal.mfa_satisfied()`. Pending, rejected and offboarded accounts can neither see nor appear.
- Permissions are worked out when the channel is joined. Someone offboarded mid-session drops off on their next reconnect or page load, not instantly.
- The project setting "Allow public access" for Realtime should be turned off, so no channel can be joined without RLS. The portal has no other Realtime use today (grep: none), so nothing else depends on it. It's a dashboard setting change: ask before flipping.

## Pitfalls
- The opt-out is enforced in our code: a hidden person never calls `track()`. They can still see others (same as Slack and Teams). That's a choice to confirm.
- Presence carries only the profile id. Names and photos come from the Directory data the viewer can already read, so presence leaks nothing new.
- Connection limits depend on the Supabase plan. Staff is small, but check the plan's concurrent-connection limit before launch.
- The presence key is chosen by the client, and RLS can't see it. An approved staff member could join with someone else's profile id and make that person look online to admins, even if they opted out. It's cosmetic (nothing grants access from the dot, and only ids of real approved people show), and it's inherent to Presence. Known limitation, no code change.
- Tabs left open in the background count as online. Add idle handling: untrack after 10 minutes hidden (`visibilitychange`), track again when the tab comes back.

## Admin-only viewing: verified in source (Dec 14, 2026)
Source: supabase/realtime main, `lib/realtime_web/channels/realtime_channel.ex` and `realtime_channel/presence_handler.ex`.
- Join of a private channel succeeds if the user has broadcast read OR presence read (realtime_channel.ex ~953-957). Otherwise: "You do not have permissions to read from this Channel topic".
- `sync/1` skips `presence_state` for sockets without presence read (presence_handler.ex:117). `presence_diff` is dropped for them (realtime_channel.ex ~338-360, 977-995).
- `track` needs presence write only (presence_handler.ex:208-214).

Policy set for `portal:online`:
| Who | broadcast read | broadcast write | presence read | presence write |
|---|---|---|---|---|
| approved staff, MFA satisfied | yes (only so they can join) | no | no | yes |
| admin / super_admin, MFA satisfied | yes | no | yes | yes |

Caveat: this is the open-source main branch. The hosted Realtime version can lag. After release, confirm on the live portal with a non-admin account that the browser receives no `presence_state` frame (DevTools > Network > WS).
