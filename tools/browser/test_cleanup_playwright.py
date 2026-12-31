import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("cleanup_playwright", Path(__file__).with_name("cleanup-playwright.py"))
cleanup = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = cleanup
spec.loader.exec_module(cleanup)


class ProcessClassificationTest(unittest.TestCase):
    def test_only_cli_and_orphaned_playwright_browsers(self):
        p = cleanup.Process
        procs = {
            10: p(10, 1, "node /opt/node_modules/@playwright/cli/node_modules/playwright-core/lib/entry/cliDaemon.js demo"),
            11: p(11, 10, "chrome --user-data-dir=/tmp/playwright_chromiumdev_profile-a --remote-debugging-pipe"),
            12: p(12, 11, "chrome --type=renderer --user-data-dir=/tmp/playwright_chromiumdev_profile-a"),
            13: p(13, 1, "chrome --user-data-dir=/tmp/playwright_chromiumdev_profile-b --remote-debugging-pipe"),
            14: p(14, 1, "chrome"),
            15: p(15, 1, "chrome_crashpad_handler"),
            16: p(16, 99, "chrome --user-data-dir=/tmp/playwright_chromiumdev_profile-c --remote-debugging-pipe"),
            17: p(17, 1, "node /tmp/_npx/abc/node_modules/playwright-core/lib/entry/cliDaemon.js other"),
        }
        self.assertEqual(cleanup.targets(procs), ({10, 17}, {11, 13}, {10, 11, 12, 13, 17}))

    def test_cleanup_signals_only_identified_roots(self):
        p = cleanup.Process
        procs = {
            10: p(10, 1, "node /tmp/node_modules/playwright-core/lib/entry/cliDaemon.js demo"),
            11: p(11, 10, "chrome --user-data-dir=/tmp/playwright_chromiumdev_profile-a --remote-debugging-pipe"),
            12: p(12, 11, "chrome --type=renderer"),
            14: p(14, 1, "chrome"),
        }
        with patch.object(sys, "argv", ["cleanup-playwright.py", "--clean"]), \
             patch.object(cleanup, "processes", side_effect=[procs, procs, procs, {14: procs[14]}]), \
             patch.object(cleanup, "report_sessions", return_value=True), \
             patch.object(cleanup.os, "kill") as kill, patch.object(cleanup.time, "sleep"):
            self.assertEqual(cleanup.main(), 0)
        self.assertEqual([call.args[0] for call in kill.call_args_list], [10, 11])


if __name__ == "__main__":
    unittest.main()
