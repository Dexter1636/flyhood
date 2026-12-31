#!/usr/bin/env python3
"""盘点或清理当前用户的 Playwright CLI 进程；默认只读。"""

import argparse
import os
import re
import signal
import subprocess
import sys
import time
from dataclasses import dataclass


@dataclass(frozen=True)
class Process:
    pid: int
    ppid: int
    command: str


def processes():
    result = subprocess.run(
        ["ps", "-axo", "uid=,pid=,ppid=,command="],
        capture_output=True, text=True, check=True,
    )
    found = {}
    for line in result.stdout.splitlines():
        fields = line.strip().split(None, 3)
        if len(fields) == 4 and fields[0].isdigit() and int(fields[0]) == os.getuid():
            pid, ppid = int(fields[1]), int(fields[2])
            found[pid] = Process(pid, ppid, fields[3])
    return found


def targets(procs):
    daemons = {p.pid for p in procs.values() if re.search(
        r"(?:^|/)node_modules/playwright-core/lib/entry/cliDaemon\.js(?:\s|$)", p.command
    )}
    browsers = {p.pid for p in procs.values() if
        "playwright_chromiumdev_profile-" in p.command
        and "--type=" not in p.command
        and (p.ppid in daemons or p.ppid == 1)
        and ("--remote-debugging-pipe" in p.command or "--remote-debugging-port" in p.command)
    }
    related = daemons | browsers
    while True:
        expanded = related | {p.pid for p in procs.values() if p.ppid in related}
        if expanded == related:
            break
        related = expanded
    return daemons, browsers, related


def cli(*args):
    return subprocess.run(["playwright-cli", *args], capture_output=True, text=True, timeout=15)


def report_sessions():
    try:
        result = cli("list")
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"会话和标签页无法查询：{exc}")
        return False
    if result.returncode:
        print(f"会话查询失败：{result.stderr.strip() or result.stdout.strip()}")
        return False
    print(result.stdout.rstrip())
    # 只读取当前工作目录登记的会话；可附加的其他浏览器不自动连接。
    registered = result.stdout.split("### Browser servers available for attach", 1)[0]
    names = re.findall(r"^\s*- ([^:\n]+):\s*$", registered, re.MULTILINE)
    complete = True
    tab_count = 0
    for name in names:
        try:
            tabs = cli(f"-s={name}", "tab-list")
            if tabs.returncode:
                complete = False
                print(f"{name} 标签页查询失败：{tabs.stderr.strip() or tabs.stdout.strip()}")
            else:
                print(f"{name} 标签页：\n{tabs.stdout.strip()}")
                tab_count += len(re.findall(r"^\s*- \d+: ", tabs.stdout, re.MULTILINE))
        except (OSError, subprocess.TimeoutExpired) as exc:
            complete = False
            print(f"{name} 标签页无法查询：{exc}")
    print(f"已查询到的标签页：{tab_count}；未登记或无法访问的浏览器标签页数量未知。")
    return complete


def report_processes(procs):
    daemons, browsers, related = targets(procs)
    print(f"Playwright CLI 守护进程：{len(daemons)}；Chrome 主进程：{len(browsers)}；关联进程合计：{len(related)}")
    for pid in sorted(daemons | browsers):
        p = procs[pid]
        print(f"  PID {pid} PPID {p.ppid}: {p.command[:250]}")
    print("独立 crashpad 进程不计入：仅凭进程名无法确认归属。")
    return daemons, browsers, related


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clean", action="store_true", help="结束识别出的进程，并复查")
    args = parser.parse_args()
    try:
        procs = processes()
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f"无法读取系统进程，检查不完整：{exc}", file=sys.stderr)
        return 1
    complete = report_sessions()
    daemons, browsers, related = report_processes(procs)
    if not args.clean:
        print("只读检查完成；使用 --clean 执行清理。")
        return 0 if complete else 1
    print("清理范围包括当前用户所有匹配的 Playwright CLI 会话和孤立浏览器，可能中断其他任务。")
    failed = False
    # 在发信号前重新检查命令行，避免 PID 被复用后误杀无关进程。
    for pid in sorted(daemons | browsers):
        try:
            current = processes().get(pid)
            if current and current.command == procs[pid].command:
                os.kill(pid, signal.SIGTERM)
                print(f"已发送 SIGTERM：{pid}")
        except (OSError, subprocess.CalledProcessError) as exc:
            print(f"无法处理 PID {pid}：{exc}", file=sys.stderr)
            failed = True
    time.sleep(2)
    try:
        after = processes()
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f"无法复查进程：{exc}", file=sys.stderr)
        return 1
    remaining = {pid for pid in related if pid in after and after[pid].command == procs[pid].command}
    _, _, newly_related = targets(after)
    remaining |= newly_related
    print(f"复查：仍有 {len(remaining)} 个已识别的相关进程：{sorted(remaining)}")
    if not report_sessions():
        failed = True
    return 1 if failed or remaining else 0


if __name__ == "__main__":
    sys.exit(main())
