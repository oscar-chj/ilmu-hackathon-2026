# Page snapshots for the grounded eval

Public pages, no login, no personal data. Scripts, iframes and noscript blocks were removed (`node eval/make-snapshots.mjs`), so the files are static. Page maps were built from them by the extension's own page-map code (`node eval/build-maps.mjs`).

| Snapshot | URL | Fetched | Page language |
|---|---|---|---|
| lhdn-income-declaration.html | https://www.hasil.gov.my/en/individu/lapor-pendapatan/ | 2026-12-03 | en |
| imi-myonline-pasport.html | https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA | 2026-12-03 | ms (with English toggle) |
| jpn-lost-mykad.html | https://www.jpn.gov.my/en/services/identity-card/replacement-application-for-lost-identity-card-mykad-mytentera-mypr-or-mykas/ | 2026-12-03 | en |

Notes
- The snapshots render unstyled (CSS is not saved), so the maps are in DOM order and the `@x,y` positions are not what a user sees. Ids and names are what the eval uses.
- The LHDN map holds 31 text lines, all navigation. The deadline text is not in it because of the current text-block cap, so those answers come from `knowledge/pack.json` (the reason C6 raises the cap).
- The knowledge pack sources and fetch failures are in `knowledge/pack.json` (`entries[].url`, `fetchedAt`, `failed`).
