# Credentials and pairing

What you need to connect either SDK to a real robot. The mock robots in both SDKs need none of it.

## What you need from us

A real robot's signaling room is a **private** Supabase Realtime channel. Only the robot's
**paired account** is admitted, so you sign in as that account when you connect.

| Value                               | What it is for                                                             |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | The reference signaling transport. Public values, safe in a client bundle. |
| Room                                | Which robot to connect to: its serial number.                              |
| Your Nori account                   | The email and password of the account the robot is paired to.              |

There is no room token. Open development rooms (`nori-dev`) are public and need no sign-in.

TURN relay credentials are only needed on strict networks. See [Connectivity](/sdk/connectivity).

## Pairing

Pairing links a robot to your Nori account. It is a one-time step, normally done in the Nori app
with the **pair code printed on the robot's box**. The SDKs never use the pair code.

### Pairing without the app

```bash
# 1. Get a JWT for your Nori account (Supabase password grant).
ACCESS_TOKEN=$(curl -s -X POST "$SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
  -d '{"email":"you@co.com","password":"…"}' | jq -r .access_token)

# 2. First time only: create your customer record.
curl -X POST "$NORI_BACKEND_URL/api/v1/customers/me/provision" \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# 3. Pair the robot. The pair code is consumed here.
curl -X POST "$NORI_BACKEND_URL/api/v1/customers/me/pair" \
  -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
  -d '{"robot_serial_number":"NORI-L2-1234","pair_code":"XXXX-XXXX-XXXX-XXXX"}'
```

The pair code ignores case and hyphens. Re-pairing a robot you already own needs no code.

| Error | Meaning                                                                            |
| ----- | ---------------------------------------------------------------------------------- |
| 403   | Wrong or missing pair code, or you are over your robot limit. `detail` says which. |
| 409   | That serial is already paired to another account.                                  |

## Signing in at connect time

::: code-group

```python [Python]
from nori_sdk import SupabaseSignaling, UserAuth

auth = UserAuth(SUPABASE_URL, ANON_KEY, "me@example.com", "password")
signaling = SupabaseSignaling(
    SUPABASE_URL, ANON_KEY, room="NORI-A3-0001", token_provider=auth.token
)
```

```ts [TypeScript]
import { createClient } from "@supabase/supabase-js";
import { SupabaseSignaling } from "@nori/sdk/supabase";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
await supabase.auth.signInWithPassword({ email, password });
const signaling = new SupabaseSignaling(supabase, ROOM, console.log); // private by default
```

:::

In Python, `UserAuth.from_env()` reads `NORI_SUPABASE_URL`, `NORI_SUPABASE_ANON_KEY`,
`NORI_EMAIL` and `NORI_PASSWORD`.

For an open development room, join publicly instead: in Python, leave out `token_provider`; in
TypeScript, pass `{ private: false }` as the fourth argument.
