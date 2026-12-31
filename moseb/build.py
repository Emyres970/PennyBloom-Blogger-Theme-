#!/usr/bin/env python3
"""Assemble the modular PennyBloom source files into an installable Blogger XML theme."""

import base64
import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / "theme-config.json"
TEMPLATE = ROOT / "src" / "template.xml"
STYLES = ROOT / "src" / "styles.css"
SCRIPTS = ROOT / "src" / "scripts.js"
OUTPUT = ROOT / "dist" / "blogger-theme.xml"

TRANSPARENT_GIF = (
    "data:image/gif;base64,"
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
)

# Maps theme-config.json image keys to (template placeholder, CSS selector, background-position)
IMAGE_SLOTS = (
    ("hero", "{{IMG_HERO}}", ".ns-hero__photo img", "center center"),
    (
        "categoryMoneyManagement",
        "{{IMG_CAT_MONEY_MANAGEMENT}}",
        ".ns-cat-card__image img.ns-cat-card__img--money-mgmt",
        "center center",
    ),
    (
        "categoryDebtsCredits",
        "{{IMG_CAT_DEBTS_CREDITS}}",
        ".ns-cat-card__image img.ns-cat-card__img--debts",
        "center 72%",
    ),
    (
        "categoryWealthBuilding",
        "{{IMG_CAT_WEALTH_BUILDING}}",
        ".ns-cat-card__image img.ns-cat-card__img--wealth",
        "center center",
    ),
    (
        "categoryMoneyMaking",
        "{{IMG_CAT_MONEY_MAKING}}",
        ".ns-cat-card__image img.ns-cat-card__img--making",
        "center 65%",
    ),
    ("founderTop", "{{IMG_FOUNDER_TOP}}", ".ns-polaroid--top img", "center 18%"),
    (
        "founderPortrait",
        "{{IMG_FOUNDER_PORTRAIT}}",
        ".ns-polaroid--bottom img, .ns-single-author-box__photo img",
        "center 18%",
    ),
)

MIME_BY_SUFFIX = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def require_single(text: str, token: str, name: str) -> None:
    count = text.count(token)
    if count != 1:
        raise SystemExit(f"Expected exactly one {name} placeholder ({token}), found {count}.")


def is_external_or_data_url(value: str) -> bool:
    return value.startswith(("http://", "https://", "data:"))


def resolve_local_image(value: str) -> Path | None:
    normalized = value.strip()
    for prefix in ("/moseb-assets/", "/assets/", "assets/"):
        if normalized.startswith(prefix):
            rel = normalized[len(prefix):]
            candidate = (ROOT / "assets" / rel).resolve()
            if candidate.is_file() and ROOT in candidate.parents:
                return candidate
    candidate = (ROOT / normalized.lstrip("/")).resolve()
    if candidate.is_file() and ROOT in candidate.parents:
        return candidate
    return None


def encode_image_data_uri(image_path: Path) -> tuple[str, int]:
    suffix = image_path.suffix.lower()
    mime = MIME_BY_SUFFIX.get(suffix, "image/jpeg")
    raw_bytes = image_path.read_bytes()

    # Keep oversized generated JPEGs compact so the assembled Blogger XML stays fast and upload-safe.
    if mime == "image/jpeg" and len(raw_bytes) > 80_000 and shutil.which("convert"):
        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
            tmp_path = Path(tmp.name)
        try:
            subprocess.run(
                [
                    "convert",
                    str(image_path),
                    "-resize",
                    "760x760>",
                    "-strip",
                    "-sampling-factor",
                    "4:2:0",
                    "-quality",
                    "76",
                    str(tmp_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            optimized = tmp_path.read_bytes()
            if 0 < len(optimized) < len(raw_bytes):
                raw_bytes = optimized
        except (subprocess.SubprocessError, OSError):
            pass
        finally:
            tmp_path.unlink(missing_ok=True)

    encoded = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:{mime};base64,{encoded}", len(raw_bytes)


def main() -> None:
    config_data = json.loads(CONFIG.read_text(encoding="utf-8"))
    images = dict(config_data["images"])
    newsletter = config_data["newsletter"]

    template = TEMPLATE.read_text(encoding="utf-8").lstrip()
    styles = STYLES.read_text(encoding="utf-8").rstrip()
    scripts = SCRIPTS.read_text(encoding="utf-8").rstrip()

    if "]]>" in styles:
        raise SystemExit("src/styles.css contains ']]>' which would break CDATA wrapping.")
    if "]]>" in scripts:
        raise SystemExit("src/scripts.js contains ']]>' which would break CDATA wrapping.")

    for token, label in (
        ("{{STYLES}}", "stylesheet"),
        ("{{EMBEDDED_IMAGE_CSS}}", "embedded image CSS"),
        ("{{SCRIPTS}}", "script"),
        ("{{CONFIG_JSON}}", "config JSON"),
    ):
        require_single(template, token, label)

    for key, token, _selector, _pos in IMAGE_SLOTS:
        if template.count(token) < 1:
            raise SystemExit(f"Expected at least one {key} placeholder ({token}), found 0.")
    if template.count("{{KIT_ACTION_URL}}") < 1:
        raise SystemExit("Expected at least one Kit action URL placeholder ({{KIT_ACTION_URL}}), found 0.")

    # Resolve images: keep external URLs as-is; embed local files safely inside <b:skin><![CDATA[...]]>
    resolved_src: dict[str, str] = {}
    embedded_css_rules: list[str] = []
    encoded_cache: dict[Path, str] = {}
    embedded_count = 0

    for key, _token, selector, bg_pos in IMAGE_SLOTS:
        configured = str(images.get(key, "")).strip()
        if not configured or is_external_or_data_url(configured):
            resolved_src[key] = configured
            continue

        local_path = resolve_local_image(configured)
        if local_path is None:
            raise SystemExit(f"Image '{key}' points to missing local file: {configured}")

        if local_path not in encoded_cache:
            data_uri, _byte_count = encode_image_data_uri(local_path)
            encoded_cache[local_path] = data_uri
        data_uri = encoded_cache[local_path]

        embedded_css_rules.append(
            f"{selector} {{\n"
            f"  background-image: url('{data_uri}');\n"
            f"  background-size: cover;\n"
            f"  background-repeat: no-repeat;\n"
            f"  background-position: {bg_pos};\n"
            f"}}"
        )
        # Tiny 1x1 transparent GIF keeps semantic <img> tags valid with zero broken icons or attribute bloat.
        resolved_src[key] = TRANSPARENT_GIF
        config_data["images"][key] = TRANSPARENT_GIF
        embedded_count += 1

    embedded_css = ""
    if embedded_css_rules:
        embedded_css = (
            "\n/* Self-contained embedded theme images (auto-generated by build.py) */\n"
            + "\n\n".join(embedded_css_rules)
            + "\n"
        )

    config_json = json.dumps(config_data, indent=2, ensure_ascii=False).replace("]]>", "]]\\>")

    assembled = (
        template.replace("{{STYLES}}", styles)
        .replace("{{EMBEDDED_IMAGE_CSS}}", embedded_css)
        .replace("{{SCRIPTS}}", scripts)
        .replace("{{CONFIG_JSON}}", config_json)
        .replace("{{KIT_ACTION_URL}}", html.escape(newsletter["actionUrl"], quote=True))
    )
    for key, token, _selector, _pos in IMAGE_SLOTS:
        assembled = assembled.replace(token, html.escape(resolved_src[key], quote=True))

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
        f"{len(required_hooks)} required page hooks present; "
        f"{embedded_count} image(s) embedded; CDATA verified."
    )


if __name__ == "__main__":
    main()
