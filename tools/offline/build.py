"""Build one self-contained Flyhood Release HTML from the current checkout."""

import argparse
import base64
import hashlib
from html import escape
from io import BytesIO
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo


REPO = Path(__file__).resolve().parents[2]
PUBLIC = REPO / 'public'
OUTPUT = REPO / 'output' / 'releases'
CITY = Path('maps/shanghai-city-v2')
SAMPLES = (Path('maps/shanghai-pipeline-v2'), Path('maps/shanghai-sample'))


def map_files(directory):
    index = json.loads((PUBLIC / directory / 'index.json').read_bytes())
    ids = [tile['id'] for tile in index['tiles']]
    if len(ids) != len(set(ids)) or any(not re.fullmatch(r'-?\d+_-?\d+', tile) for tile in ids):
        raise ValueError(f'地图瓦片索引有误：{directory}')
    names = ['index.json', *(f'{tile}.tile' for tile in ids)]
    if directory == CITY:
        names.append('overview.json')
    return [directory / name for name in names]


def map_archive(dist):
    manifest = json.loads((dist / CITY / 'download.json').read_bytes())
    city_files = map_files(CITY)
    expected = {file.name for file in city_files}
    records = manifest['files']
    if manifest['format'] != 1 or len(records) != len(expected) or {item[0] for item in records} != expected:
        raise ValueError('上海地图清单与瓦片索引不一致')
    checks = {CITY / name: (size, checksum) for name, size, checksum in records}
    sample_files = [file for directory in SAMPLES for file in map_files(directory)]
    files = [Path('maps/NOTICE.txt'), *city_files, *sample_files]

    buffer = BytesIO()
    # Tiles already contain gzip streams. Stored ZIP entries can be sliced directly
    # without inflating the whole archive or changing the existing tile decoder.
    with ZipFile(buffer, 'w') as archive:
        for name in files:
            data = (PUBLIC / name).read_bytes()
            if name in checks:
                digest = base64.b64encode(hashlib.sha256(data).digest()).decode('ascii')
                if (len(data), digest) != checks[name]:
                    raise ValueError(f'上海地图文件校验失败：{name}')
            archive.writestr(ZipInfo(name.as_posix()), data)

    data = buffer.getvalue()
    entries = {}
    with ZipFile(buffer) as archive:
        for info in archive.infolist():
            # The final fields in the 30-byte local header are the name and extra lengths.
            name_length, extra_length = struct.unpack_from('<HH', data, info.header_offset + 26)
            offset = info.header_offset + 30 + name_length + extra_length
            if archive.read(info) != data[offset:offset + info.file_size]:
                raise ValueError(f'离线地图地址校验失败：{info.filename}')
            entries[info.filename] = (offset, info.file_size)
    return data, entries


def replace_once(text, target, replacement):
    if text.count(target) != 1:
        raise ValueError(f'预期构建结果中有且仅有一个 {target}')
    return text.replace(target, replacement, 1)


def inline_app(dist):
    index = dist / 'index.html'
    assets = set(file for file in dist.rglob('*') if file.is_file()) - {index, dist / CITY / 'download.json'}
    scripts = [file for file in assets if file.suffix == '.js']
    styles = [file for file in assets if file.suffix == '.css']
    if len(assets) != 2 or len(scripts) != 1 or len(styles) != 1:
        raise ValueError('离线构建应只生成一个 JavaScript 文件和一个样式表')
    script, style = scripts[0], styles[0]
    html = index.read_text(encoding='utf-8')
    code = re.sub(r'</script', lambda match: '<\\/' + match[0][2:], script.read_text(encoding='utf-8'), flags=re.I)
    css = style.read_text(encoding='utf-8')
    if re.search(r'</style', css, re.I):
        raise ValueError('样式表含有未转义的结束标签')
    html = replace_once(html, f'<script type="module" crossorigin src="/{script.relative_to(dist).as_posix()}"></script>',
                        f'<script type="module">{code}</script>')
    html = replace_once(html, f'<link rel="stylesheet" crossorigin href="/{style.relative_to(dist).as_posix()}">',
                        f'<style id="offline-game-style">{css}</style>')
    html = replace_once(html, 'href="./"', 'href="?"')
    return replace_once(html, 'href="/credits.html"', 'href="?credits=1"')


def inline_credits(version):
    source = (PUBLIC / 'credits.html').read_text(encoding='utf-8')
    style = re.search(r'<style>.*?</style>', source, re.S)[0]
    main = re.search(r'<main>.*?</main>', source, re.S)[0]
    main = replace_once(main, 'href="/"', 'href="?"')
    web_downloads = re.search(r'<section id="map-files">.*?</section>', main, re.S)[0]
    main = replace_once(main, web_downloads, '''
      <section id="map-files">
        <p>离线文件内包含游戏使用的机器可读地图、索引与随附授权告知。</p>
        <button type="button" id="offline-map-export">导出地图数据（ZIP）</button>
      </section>''')
    license_text = escape((PUBLIC / 'licenses' / 'three.txt').read_text(encoding='utf-8'))
    main = replace_once(main, '<p><a href="/licenses/three.txt">Three.js · MIT License</a></p>',
                        f'<details><summary>Three.js · MIT License</summary><pre>{license_text}</pre></details>')
    main = replace_once(main, '</main>', f'<p>Flyhood {version} · 离线版</p></main>')
    return f'<template id="offline-credits">{style}{main}</template>'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('version', help='release version, e.g. v1.0.0')
    args = parser.parse_args()
    if not re.fullmatch(r'v\d+\.\d+\.\d+(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?', args.version, re.ASCII):
        parser.error('expected vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-prerelease')

    OUTPUT.mkdir(parents=True, exist_ok=True)
    name = f'Flyhood-{args.version}-offline.html'
    with tempfile.TemporaryDirectory(prefix='.flyhood-', dir=OUTPUT) as directory:
        work = Path(directory)
        dist = work / 'build'
        subprocess.run(['pnpm', 'exec', 'vite', 'build', '--mode', 'offline', '--outDir', str(dist)], cwd=REPO, check=True)
        html = inline_app(dist)
        archive, entries = map_archive(dist)
        payload = '\n'.join([
            inline_credits(args.version),
            f'<script type="application/json" id="offline-map-entries">{json.dumps(entries, separators=(",", ":"))}</script>',
            f'<script type="application/octet-stream" id="offline-map-archive">{base64.b64encode(archive).decode("ascii")}</script>',
        ])
        result = work / name
        result.write_text(replace_once(html, '</body>', payload + '\n</body>'), encoding='utf-8')
        result.replace(OUTPUT / name)
    artifact = OUTPUT / name
    print(f'{artifact.relative_to(REPO)} ({artifact.stat().st_size:,} B)', flush=True)


if __name__ == '__main__':
    main()
