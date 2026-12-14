"""Build and verify the Chrome Web Store archive using only runtime assets."""
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "manifest.json").read_text())
assets = {
    "manifest.json", manifest["action"]["default_popup"],
    manifest["background"]["service_worker"], "alert.html", "alert.js",
    "popup.js", "i18n.js", "constants.js", "styles.css", "drop.png", "alert.mp3",
    *manifest["icons"].values(), *manifest["action"]["default_icon"].values(),
}
for language in re.findall(r'code: "([a-z]+)"', (root / "i18n.js").read_text()):
    assets.add(f"_locales/{language}/messages.json")
for page in ("popup.html", "alert.html"):
    assets.update(re.findall(r'(?:src|href)="([^"]+)"', (root / page).read_text()))
archive = root / "dist" / f'AquiReminder-{manifest["version"]}.zip'
archive.parent.mkdir(exist_ok=True)
with ZipFile(archive, "w") as package:
    for name in sorted(assets):
        data = (root / name).read_bytes()
        if not data:
            raise ValueError(f"Empty resource {name}")
        package.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
with ZipFile(archive) as package:
    if package.testzip() or set(package.namelist()) != assets:
        raise ValueError("Invalid archive")
print(archive)
