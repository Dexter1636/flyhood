"""Build self-contained Flyhood Release ZIPs from the current checkout."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import zipfile


TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]
OUTPUT = REPO / 'output' / 'releases'
CITY = Path('maps/shanghai-city-v2')
TARGETS = {
    'macos-arm64': ('darwin', 'arm64'),
    'macos-x64': ('darwin', 'amd64'),
    'windows-x64': ('windows', 'amd64'),
}


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as file:
        for chunk in iter(lambda: file.read(128 * 1024), b''):
            digest.update(chunk)
    return digest


def verify_city(dist):
    city = dist / CITY
    index = json.loads((city / 'index.json').read_text(encoding='utf-8'))
    manifest = json.loads((city / 'download.json').read_text(encoding='utf-8'))
    expected = {'index.json', 'overview.json'} | {f"{tile['id']}.tile" for tile in index['tiles']}
    entries = manifest['files']
    if manifest['format'] != 1 or {name for name, _, _ in entries} != expected or len(entries) != len(expected):
        raise ValueError('上海地图清单与瓦片索引不一致')
    for name, size, checksum in entries:
        file = city / name
        if file.stat().st_size != size or base64.b64encode(sha256(file).digest()).decode() != checksum:
            raise ValueError(f'上海地图文件校验失败：{name}')


def add_executable(archive, source, name):
    info = zipfile.ZipInfo.from_file(source, name)
    info.create_system = 3
    info.external_attr = (stat.S_IFREG | 0o755) << 16
    archive.writestr(info, source.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)


def write_package(work, dist, version, target, build_id, revision, goroot):
    goos, goarch = TARGETS[target]
    windows = goos == 'windows'
    name = f'Flyhood-{version}-{target}'
    binary = 'Flyhood.exe' if windows else 'flyhood-launch'
    launcher = work / binary
    env = dict(os.environ, CGO_ENABLED='0', GOOS=goos, GOARCH=goarch, GOTOOLCHAIN='local')
    subprocess.run(['go', 'build', '-trimpath', '-buildvcs=false', f'-ldflags=-X main.buildID={build_id}',
                    '-o', str(launcher), str(TOOLS / 'main.go')], env=env, cwd=REPO, check=True)

    zip_path = work / f'{name}.zip'
    start = binary if windows else 'Launch Flyhood.command'
    readme = f'''Flyhood {version} · {target}
构建提交：{revision}

1. 完整解压 ZIP，保留 game 文件夹和启动文件在一起。
2. 双击 {start}。启动器会打开默认浏览器。建议使用桌面 Chrome 或 Edge。
3. 若浏览器未自动打开，可手动访问 http://127.0.0.1:34821/ 。保持启动窗口打开。
4. 关闭启动窗口或按 Ctrl+C 可退出。换版本前先退出旧启动器，再从新文件夹启动。

游戏与完整上海地图均已随包提供。浏览器会在本机保存此离线版的设置和成绩。
数据来源与许可见 game/credits.html、game/maps/NOTICE.txt 和 game/licenses/。
'''
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(f'{name}/README.txt', readme.encode('utf-8-sig'))
        add_executable(archive, launcher, f'{name}/{binary}')
        if not windows:
            add_executable(archive, TOOLS / start, f'{name}/{start}')
        for file in sorted(dist.rglob('*')):
            if file.is_file() and file.name != '_headers':
                compression = zipfile.ZIP_STORED if file.suffix == '.tile' else zipfile.ZIP_DEFLATED
                archive.write(file, f'{name}/game/{file.relative_to(dist).as_posix()}', compress_type=compression)
        for license_name in ('LICENSE', 'PATENTS'):
            archive.write(goroot / license_name, f'{name}/game/licenses/go/{license_name}.txt')
        for license in sorted((goroot / 'src/vendor/golang.org/x').glob('*/LICENSE')):
            archive.write(license, f'{name}/game/licenses/go/{license.parent.name}-LICENSE.txt')
    checksum_path = zip_path.with_suffix('.zip.sha256')
    checksum_path.write_text(f'{sha256(zip_path).hexdigest()}  {zip_path.name}\n', encoding='ascii')
    return zip_path, checksum_path


def git(*args):
    return subprocess.check_output(['git', *args], cwd=REPO, text=True).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('version', help='release version, e.g. v1.0.0')
    parser.add_argument('--target', action='append', choices=TARGETS, help='repeat to select targets, default all')
    args = parser.parse_args()
    if not re.fullmatch(r'v\d+\.\d+\.\d+(?:-[\w.-]+)?', args.version, re.ASCII):
        parser.error('expected vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-prerelease')
    if not shutil.which('go') or not shutil.which('pnpm'):
        parser.error('building requires Go 1.24 or later and pnpm on PATH')
    goroot = Path(subprocess.check_output(['go', 'env', 'GOROOT'], text=True).strip())
    revision = git('rev-parse', 'HEAD')
    if git('status', '--porcelain'):
        revision += ' (含工作区改动)'
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.flyhood-', dir=OUTPUT) as directory:
        work = Path(directory)
        dist = work / 'game'
        subprocess.run(['pnpm', 'exec', 'vite', 'build', '--mode', 'offline', '--outDir', str(dist)], cwd=REPO, check=True)
        verify_city(dist)
        identity = f'{args.version}:{revision}:{sha256(dist / "index.html").hexdigest()}:{sha256(dist / CITY / "download.json").hexdigest()}'
        build_id = hashlib.sha256(identity.encode()).hexdigest()
        artifacts = []
        for target in dict.fromkeys(args.target or TARGETS):
            artifacts.extend(write_package(work, dist, args.version, target, build_id, revision, goroot))
        for artifact in artifacts:
            destination = OUTPUT / artifact.name
            artifact.replace(destination)
            print(destination.relative_to(REPO), flush=True)


if __name__ == '__main__':
    main()
