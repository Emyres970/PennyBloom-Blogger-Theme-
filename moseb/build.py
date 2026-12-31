#!/usr/bin/env python3
"""Assemble the modular PennyBloom source files into an installable Blogger XML theme."""

import html
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / "theme-config.json"
TEMPLATE = ROOT / "src" / "template.xml"
STYLES = ROOT / "src" / "styles.css"
SCRIPTS = ROOT / "src" / "scripts.js"
OUTPUT = ROOT / "dist" / "blogger-theme.xml"


def require_single(text: str, token: str, name: str) -> None:
    count = text.count(token)
    if count != 1:
        raise SystemExit(f"Expected exactly one {name} placeholder ({token}), found {count}.")


def main() -> None:
    config_data = json.loads(CONFIG.read_text(encoding="utf-8"))
    images = config_data["images"]
    newsletter = config_data["newsletter"]

    template = TEMPLATE.read_text(encoding="utf-8").lstrip()
    styles = STYLES.read_text(encoding="utf-8").rstrip()
    scripts = SCRIPTS.read_text(encoding="utf-8").rstrip()
    config_json = json.dumps(config_data, indent=2, ensure_ascii=False).replace("]]>", "]]\\>")

    if "]]>" in styles:
        raise SystemExit("src/styles.css contains ']]>' which would break CDATA wrapping.")
    if "]]>" in scripts:
        raise SystemExit("src/scripts.js contains ']]>' which would break CDATA wrapping.")

    for token, label in (
        ("{{STYLES}}", "stylesheet"),
        ("{{SCRIPTS}}", "script"),
        ("{{CONFIG_JSON}}", "config JSON"),
    ):
        require_single(template, token, label)

    for token, label in (
        ("{{KIT_ACTION_URL}}", "Kit action URL"),
        ("{{IMG_HERO}}", "hero image"),
        ("{{IMG_CAT_MONEY_MANAGEMENT}}", "Money Management category image"),
        ("{{IMG_CAT_DEBTS_CREDITS}}", "Debts & Credits category image"),
        ("{{IMG_CAT_WEALTH_BUILDING}}", "Wealth Building category image"),
        ("{{IMG_CAT_MONEY_MAKING}}", "Money Making category image"),
        ("{{IMG_FOUNDER_TOP}}", "founder top polaroid image"),
        ("{{IMG_FOUNDER_PORTRAIT}}", "founder portrait image"),
    ):
        if template.count(token) < 1:
            raise SystemExit(f"Expected at least one {label} placeholder ({token}), found 0.")

    assembled = (
        template.replace("{{STYLES}}", styles)
        .replace("{{SCRIPTS}}", scripts)
        .replace("{{CONFIG_JSON}}", config_json)
        .replace("{{KIT_ACTION_URL}}", html.escape(newsletter["actionUrl"], quote=True))
        .replace("{{IMG_HERO}}", html.escape(images["hero"], quote=True))
        .replace("{{IMG_CAT_MONEY_MANAGEMENT}}", html.escape(images["categoryMoneyManagement"], quote=True))
        .replace("{{IMG_CAT_DEBTS_CREDITS}}", html.escape(images["categoryDebtsCredits"], quote=True))
        .replace("{{IMG_CAT_WEALTH_BUILDING}}", html.escape(images["categoryWealthBuilding"], quote=True))
        .replace("{{IMG_CAT_MONEY_MAKING}}", html.escape(images["categoryMoneyMaking"], quote=True))
        .replace("{{IMG_FOUNDER_TOP}}", html.escape(images["founderTop"], quote=True))
        .replace("{{IMG_FOUNDER_PORTRAIT}}", html.escape(images["founderPortrait"], quote=True))
    )

    unresolved = re.findall(r"\{\{[A-Z0-9_]+\}\}", assembled)
    if unresolved:
        raise SystemExit(
            f"Unresolved template placeholder(s) found in assembled XML: {', '.join(unresolved)}"
        )

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(assembled, encoding="utf-8", newline="\n")

    # Validate strict XML well-formedness.
    root = ET.parse(OUTPUT).getroot()

    blogger_ns = "http://www.google.com/2005/gml/b"
    widget_tag = f"{{{blogger_ns}}}widget"
    widget_ids = [node.attrib.get("id") for node in root.iter(widget_tag)]
    if any(not widget_id for widget_id in widget_ids):
        raise SystemExit("A Blogger widget is missing its required id.")

    duplicates = sorted({wid for wid in widget_ids if widget_ids.count(wid) > 1})
    if duplicates:
        raise SystemExit(f"Duplicate Blogger widget IDs: {', '.join(duplicates)}")

    required_hooks = (
        "data:view.isHomepage",
        "data:view.isPost",
        "data:view.isPage",
        "data:view.isError",
        "data:view.isSearch",
        "data:view.isLabelSearch",
        "data:view.isArchive",
        "data:posts",
    )
    missing = [hook for hook in required_hooks if hook not in assembled]
    if missing:
        raise SystemExit(f"Missing Blogger page/data hooks: {', '.join(missing)}")

    # Ensure skin and script CDATA blocks remain intact
    if "<b:skin><![CDATA[" not in assembled or "]]></b:skin>" not in assembled:
        raise SystemExit("Missing CDATA wrapper in <b:skin>.")
    if "//<![CDATA[" not in assembled or "//]]></script>" not in assembled:
        raise SystemExit("Missing CDATA wrapper in <script>.")

    size_kb = OUTPUT.stat().st_size / 1024
    print(f"Built and validated {OUTPUT.relative_to(ROOT)} ({size_kb:.1f} KB)")
    print(
        f"XML well-formed; {len(widget_ids)} unique Blogger widget ID(s); "
        f"{len(required_hooks)} required page hooks present; CDATA verified."
    )


if __name__ == "__main__":
    main()
