# Studio Loom: demo store (no backend)

A clickable demo of the Studio Loom clothing store: the shop, customer accounts and the whole admin (products,
stock, orders, counter sales with barcodes, purchases, reports, staff and settings). It is the real React site,
but there is **no server**: every API call is answered inside the browser by a small fake API, and the data is
saved in the browser's localStorage.

It starts with realistic demo data: 36 products with pictures, customers, about 90 days of online orders and
counter sales, supplier bills and returns. The dates move forward on first visit, so the history always ends today.

## Try it

```bash
npm install
npm run dev          # http://localhost:5190
```

| Who | Where | Email | Password |
|---|---|---|---|
| Admin (everything) | `/admin` | `admin@example.com` | `admin12345` |
| Cashier (counter only) | `/admin` | `cashier@example.com` | `cashier1234` |
| Customer | `/account/login` | `customer@example.com` | `customer1234` |

The **Demo · sign-ins** button (bottom left of every page) lists these and has **Reset demo data**, which brings
back the original data.

What's pretend in the demo:
- **Payments.** Checkout runs in test mode: no money moves.
- **Emails.** None are sent. New accounts are confirmed at once, and "forgot password" says email isn't set up.
- **Backups.** These are JSON snapshots kept in the browser. Download gives a `.json` file, which restore accepts.
- **Data.** It lives only in this browser and on this device. Another visitor sees their own copy.

## Publish it

```bash
npm run build        # static files in dist/
```

Upload `dist/` to any static host, at the root of a domain or under a sub-path. Pages use hash links
(`/#/admin`) and every file path is relative, so no server rewrites are needed.
- **Netlify:** `public/_redirects` is included anyway.
- **Vercel:** `vercel.json` does the same.
- **GitHub Pages:** works as a project page (`<user>.github.io/<repo>/`) too.

### Zoho Catalyst

You need Node 22 or newer and a Zoho Catalyst account. The CLI warns about older Node 24 releases: use
v24.22.1+ or v22.23.4+.

One-time setup, from this folder:

```bash
npm install -g zcatalyst-cli
catalyst login                 # opens the browser to sign in to Zoho
catalyst project:list          # create a project in the Catalyst console first if the list is empty
catalyst project:use           # pick the project; writes .catalystrc (not committed)
```

`catalyst.json` already points Catalyst at `client/`. `npm run catalyst:build` builds the site and copies it there
with the `client-package.json` Catalyst needs. Then choose one way to host it:

**A. Web Client Hosting** (simplest; served at `https://<project>-<id>.development.catalystserverless.in/app/`)

```bash
npm run deploy:catalyst        # build + catalyst deploy --only client
```

The CLI prints the URL. Moving it to production is done in the Catalyst console (Deploy to production).

**B. Slate** (served at the root of `https://<name>.onslate.in`)

```bash
npm run catalyst:build
catalyst slate:link --name studio-loom-demo --framework static --source client --default   # once
npm run deploy:slate           # build + catalyst deploy slate
```

`slate:link` writes its settings to `client/.catalyst/`, which the copy script keeps between builds. Slate gets
the built files, so nothing is built on Catalyst's side. Add `--production` to `catalyst deploy slate` to
deploy to production.

Each visitor's data still lives only in their own browser; Catalyst only serves the files.

## How it works

- `src/mock/router.ts` is an axios adapter. The site's single axios instance (`lib/api.ts`) hands it each request
  instead of sending it over the network. The interceptors (tokens, refresh on 401, error messages) still run as
  they would against the server.
- `src/mock/handlers/*.ts` hold the endpoints, ported from the FastAPI backend: `shop` (store, products, cart,
  checkout, orders, accounts), `catalogue` (products, stock, uploads, banners, purchases), `sales` (orders admin,
  counter, reports, dashboard) and `admin` (staff sign-in, staff, settings, messages, backups).
- `src/mock/services.ts` holds the store rules, ported from `services.py` and `gst.py`: prices, shipping, GST
  invoices, and stock changes that always log a movement.
- `src/mock/db.ts` holds the tables. They start from `seed.json`, are saved to localStorage under
  `studio-loom-demo.v2`, and Reset puts the original data back.
- `src/mock/auth.ts` makes sign-ins work as on the server: 15-minute access tokens, and a "session cookie" kept in
  the demo data.
- `src/demo/DemoBar.tsx` is the demo button and reset.

To refresh the demo data from the real project, run its `demo-data` command into a scratch `DATA_DIR`, then export
the SQLite tables to `src/mock/seed.json` and copy its `uploads/` pictures to `public/uploads/`.

## Checks

```bash
npm test             # site tests + the fake API's tests
npm run build        # type check + build
```
