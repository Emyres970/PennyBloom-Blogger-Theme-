# PennyBloom — Blogger XML Theme

Modular Blogger XML theme for **PennyBloom**, an independent personal finance and financial lifestyle publication founded by **BM Asoshido**.

## Repository layout

```text
theme-config.json    Single place to swap hosted image URLs, Kit form ID, brand details, and routes
src/
  template.xml       Blogger XML document, native widgets, and all page templates
  styles.css         PennyBloom visual design system (Forest Green + Burgundy + Montserrat/Caveat)
  scripts.js         Search modal, mobile drawer, Kit newsletter, JSON feeds, dedup, pagination
assets/images/       Generated editorial reference photos ready to upload to Blogger
build.py             Assembles & validates source files into dist/blogger-theme.xml
preview-server.mjs   Standalone local preview server (node preview-server.mjs)
dist/
  blogger-theme.xml  Installable Blogger theme artifact
```

## Categories

- Money Management
- Debts & Credits
- Wealth Building
- Money Making

## Swapping image URLs

Open `theme-config.json` and replace the URLs inside `"images"` (`hero`, `categoryMoneyManagement`, `categoryDebtsCredits`, `categoryWealthBuilding`, `categoryMoneyMaking`, `founderTop`, `founderPortrait`) with your Blogger-hosted image URLs, then rebuild:

```bash
python3 build.py
```

## Build & validate

```bash
python3 build.py
```

The build validates:
- All placeholders in `src/template.xml` are resolved
- No bare `]]>` sequences break `<b:skin>` or `<script>` CDATA wrappers
- XML is strictly well-formed
- All Blogger widget IDs are unique
- Required Blogger view/data hooks are present

## Local preview

```bash
node preview-server.mjs
```

Opens the theme locally at `http://localhost:4173`.
