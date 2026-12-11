# Out of the Triangle Productions

Independent production studio website. This repository contains the current client review version of the studio site: the cinematic opening, production poster portfolio, studio introduction, people and contact sections.

The studio site is a separate project from [Divine Intervention: We Collide](https://github.com/Rauth91/divine-intervention). It does not depend on the series site to build or run.

## Website review

[Open the public client review website](https://rauth91.github.io/out-of-the-triangle-productions/).

## Run locally

Use Node.js 24 and install the dependencies:

```sh
npm ci
npm run dev
```

Open the local address printed by Astro. The main route (`/`) is the current studio homepage; the `/previews/` routes retain earlier design explorations for development reference.

## Verify and build

```sh
npm test
npm run build
npm run preview
```

The site uses Astro and builds to static HTML in `dist/`. No backend or private environment variables are required. For a static hosting provider, use Node.js 24, build command `npm run build`, and publish directory `dist`.

## Content and launch readiness

- `src/data/studio.ts`: studio statement, team, public business email, production destinations and optional trailer information.
- `src/components/ProductionPosters.astro`: production portfolio.
- `src/pages/index.astro`: studio homepage.
- `src/assets/`, `outputs/concept-imagery/`, and `public/media/`: source artwork and media referenced by the site.

The studio homepage uses the selected Divine Intervention poster. The Blitches artwork and ambient hero footage are concept/placeholder assets, not confirmed film stills. Studio statement, team, credit/logo details, contact information, and final media must be approved before public launch. No production release dates or credits have been inferred.

## Connection to the Divine Intervention website

The two sites remain independently hosted and maintained. When the approved series website is live at its intended domain, the studio can set `productions.divine.website` in `src/data/studio.ts` to that public HTTPS address. The series site can link back to the studio's approved public domain from its production information. The studio is the parent portfolio; the series site retains its cinematic identity and Shopify commerce. The studio does not duplicate the series shop, catalog, or checkout.

The final domain cutovers, external links and hosting are pending approval. No current live storefront or domain is changed by this repository.

## Public review deployment

GitHub Pages serves the tested static output from the `gh-pages` branch at `https://rauth91.github.io/out-of-the-triangle-productions/`. The `main` branch holds editable source. To build for this review URL, run:

```sh
SITE_BASE=/out-of-the-triangle-productions npm run build
```

Publish the generated `dist/` contents to the `gh-pages` branch with a `.nojekyll` file. The ordinary root-domain build remains `npm run build`. The review site is marked noindex; it is not a production domain cutover.
