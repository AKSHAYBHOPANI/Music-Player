#!/usr/bin/env python3
"""Build the Chrome extension zip from extension/ and the website's player code.

The popup reuses js/deck.js, js/tracks.js and js/recorder3d.js from the site so
the extension stays in step with it. Manifest V3 doesn't allow code loaded from
a CDN, so the three.js imports are pointed at the copy in extension/vendor/.

Usage: python3 tools/build_extension.py   ->  writes Extension_V<version>.zip
"""
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'extension'
SHARED_JS = ['deck.js', 'tracks.js', 'recorder3d.js']
EXTRA = ['Retro SaReGaMa Carvaan CD.mp3', 'favicon.jpg']
IMPORTS = {
    "'three'": "'../vendor/three/three.module.min.js'",
    "'three/addons/geometries/RoundedBoxGeometry.js'": "'../vendor/three/addons/RoundedBoxGeometry.js'",
    "'three/addons/environments/RoomEnvironment.js'": "'../vendor/three/addons/RoomEnvironment.js'",
}


def main():
    version = json.loads((SRC / 'manifest.json').read_text())['version']
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / 'extension'
        shutil.copytree(SRC, out, ignore=shutil.ignore_patterns('README.md', '.DS_Store'))
        (out / 'js').mkdir()
        for name in SHARED_JS:
            text = (ROOT / 'js' / name).read_text(encoding='utf-8')
            for bare, local in IMPORTS.items():
                text = text.replace(f'from {bare};', f'from {local};')
            bare_left = re.findall(r"from '(?!\.)([^']+)'", text)
            if bare_left:
                raise SystemExit(f'{name} still imports {bare_left}; add them to IMPORTS')
            (out / 'js' / name).write_text(text, encoding='utf-8')
        for name in EXTRA:
            shutil.copy2(ROOT / name, out / name)

        zip_path = ROOT / f'Extension_V{version}.zip'
        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            for path in sorted(out.rglob('*')):
                if path.is_file():
                    method = zipfile.ZIP_STORED if path.suffix in {'.mp3', '.woff2', '.png', '.jpg'} else zipfile.ZIP_DEFLATED
                    zf.write(path, path.relative_to(out).as_posix(), compress_type=method)
    print(f'{zip_path.name}: {zip_path.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
