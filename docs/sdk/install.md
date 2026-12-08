# TypeScript: install

`@nori/sdk` is the browser client. It is not on npm yet. Install from the release tarball we send
you, or from the release on [GitHub](https://github.com/Nori-Robotics/Nori-SDK):

```bash
npm i ./nori-sdk-<version>.tgz
# optional peers, only if you use them:
npm i @supabase/supabase-js   # the reference signaling transport (@nori/sdk/supabase)
npm i three                   # VR (@nori/sdk/vr)
```

The core (`@nori/sdk`) has zero runtime dependencies. VR, Supabase signaling and the mock live
behind their own imports: see [Entry points](/sdk/reference).

To connect to a real robot you also need [credentials and a paired account](/sdk/credentials).

Next: [Quick start](/sdk/quickstart).
