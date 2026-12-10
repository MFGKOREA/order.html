"""Phone chat uses the same ANTHROPIC_API_KEY as the hub API, and the shared cap."""
import shutil
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import hub  # noqa: E402
import pipeline  # noqa: E402
import screen_sync  # noqa: E402

FIX = Path(__file__).resolve().parent / "fixtures"
NOW = datetime(2026, 11, 13, 11, 0)
SECRET = "test-secret"
MISSING = "Claude에 연결할 키가 없습니다. 매장 PC의 ANTHROPIC_API_KEY를 확인해 주세요."


def chat_cmd(text, key="chat-abc00001"):
    cmd = {"text": text, "idempotency_key": key, "at": "2026-11-21T16:00:00Z"}
    cmd["sig"] = screen_sync.sign(SECRET, screen_sync.chat_canonical(cmd))
    return cmd


class ClaudeChat(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.drive, self.state, self.cache = root / "drive", root / "state", root / "cache"
        shutil.copytree(FIX, self.cache)

    def tearDown(self):
        self.tmp.cleanup()

    def make(self, askers=None, env=None):
        return hub.Hub(self.cache, self.drive, self.state, askers, confirm=False, env=env or {})

    def test_missing_key_is_korean_and_does_not_call_claude(self):
        calls = []

        def claude(message, system):
            calls.append(message)
            yield "결론: 쓰면 안 됨"

        box = self.make({"Claude": claude}, {})
        self.assertTrue(box.answer_chat(chat_cmd("오늘 비 오면?"), SECRET))
        self.assertEqual(calls, [])
        self.assertEqual(box.chat_log[0]["a"], MISSING)
        self.assertIn("chat", box.public_snapshot())

    def test_the_daily_cap_stops_chat_without_a_call(self):
        calls = []

        def claude(message, system):
            calls.append(message)
            yield "결론: 쓰면 안 됨"

        box = self.make({"Claude": claude}, {"ANTHROPIC_API_KEY": "test-key"})
        box.meter.budget = 0
        box.answer_chat(chat_cmd("오늘 비 오면?"), SECRET)
        self.assertEqual(calls, [])
        self.assertEqual(box.chat_log[0]["a"], pipeline.LIMIT)

    def test_a_signed_chat_calls_claude_once(self):
        calls = []

        def claude(message, system):
            calls.append(message)
            yield from "결론: 비 오는 날은 손님이 줄 수 있음\n근거: 경향\n확인 필요: 없음".splitlines()

        box = self.make({"Claude": claude}, {"ANTHROPIC_API_KEY": "test-key"})
        cmd = chat_cmd("오늘 비 오면 손님 줄어?")
        self.assertTrue(box.answer_chat(cmd, SECRET))
        self.assertTrue(box.answer_chat(cmd, SECRET))
        self.assertEqual(len(calls), 1)
        self.assertIn("비 오는 날", box.chat_log[0]["a"])
        self.assertFalse(box.answer_chat(dict(cmd, sig="nope"), SECRET))
