# Sayd website

Astro site for getsayd.xyz.

## Run it on your Mac

```
cd web
npm install
npm run dev
```

Then open http://localhost:4321/lab to see the sections being designed.

## How the folders work

- `src/pages/lab/` holds one page per section with its design options. These pages are private: they are never indexed and never in the sitemap.
- `src/lab/<section>/` holds the option files for a section while it is being decided. The folder is deleted once an option is approved.
- `src/sections/` holds approved sections. Only these are used on the real pages.
- `src/layouts/Base.astro` sets titles, descriptions, canonical links and structured data for every page.
