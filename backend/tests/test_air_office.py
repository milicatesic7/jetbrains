import asyncio
from concurrent.futures import ThreadPoolExecutor
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing, suppress
from pathlib import Path
from unittest.mock import patch

from app.database import store
from app.game import COUNTDOWN, DURATION, QUESTION_INTERVAL, QUESTION_WINDOW, Round
from app import main
from app.arcade import QUESTION_TIMES, position


def make_round(*ids):
    return Round({
        "id": "round",
        "players": [{"id": pid, "nickname": pid, "avatar": "blue", "connected": True} for pid in ids],
    }, 100_000)


class MechanicsTests(unittest.TestCase):
    def test_requested_round_and_question_durations(self):
        round_ = make_round("a")
        self.assertEqual(round_.ends - round_.starts, 50_000)
        self.assertEqual(QUESTION_WINDOW, 7_000)
        for offset in QUESTION_TIMES:
            self.assertLessEqual(offset + QUESTION_WINDOW, DURATION)
            self.assertIsNotNone(round_.question(round_.starts + offset + QUESTION_WINDOW - 1))
            self.assertIsNone(round_.question(round_.starts + offset + QUESTION_WINDOW))

    def test_correct_answer_unlocks_air_agent_for_multiplayer(self):
        round_ = make_round("a", "b")
        players = {"a", "b"}
        question_at = round_.starts + QUESTION_INTERVAL
        self.assertIsNone(round_.action("a", "question:answer", {
            "questionId": round_.questions[0]["id"], "choice": round_.questions[0]["answer"],
        }, question_at, players))
        round_.advance(question_at + QUESTION_WINDOW)
        office = round_.offices["a"]
        self.assertEqual(office.tokens, 1)
        self.assertIsNone(round_.action("a", "agent:activate", {}, question_at + QUESTION_WINDOW, players))
        self.assertEqual(office.tokens, 0)
        self.assertEqual(office.effect["type"], "air_agent")
        self.assertIsNotNone(round_.action("a", "agent:activate", {}, question_at + QUESTION_WINDOW, players))

    def test_timeline_and_frozen_motion(self):
        round_ = make_round("a")
        start = round_.starts
        self.assertEqual(start, 100_000 + COUNTDOWN)
        self.assertEqual(round_.phase(start - 1), "COUNTDOWN")
        self.assertEqual(round_.phase(start), "PLAYING")
        for offset in QUESTION_TIMES:
            opens = start + offset
            self.assertEqual(round_.phase(opens - 1), "PLAYING")
            self.assertEqual(round_.phase(opens), "QUESTION")
            self.assertEqual(round_.motion_time(opens), round_.motion_time(opens + QUESTION_WINDOW))
            expected_resume = "FINAL_RUSH" if offset == QUESTION_TIMES[-1] else "PLAYING"
            self.assertEqual(round_.phase(opens + QUESTION_WINDOW), expected_resume)
        self.assertEqual(round_.phase(start + DURATION - 1), "FINAL_RUSH")
        self.assertEqual(round_.phase(start + DURATION), "FINISHED")

    def test_equal_spawns_and_validated_hits(self):
        round_ = make_round("a", "b")
        now = round_.starts + 1000
        round_.advance(now)
        a = next(iter(round_.offices["a"].bugs.values()))
        b = next(iter(round_.offices["b"].bugs.values()))
        self.assertEqual({**a, "id": b["id"]}, b)
        data = {"bugId": a["id"], "score": 10000}
        self.assertIsNotNone(round_.action("b", "bug:hit", data, now, {"a", "b"}))
        self.assertIsNotNone(round_.action("a", "bug:hit", data, now, {"b"}))
        self.assertIsNone(round_.action("a", "bug:hit", data, now, {"a", "b"}))
        self.assertIsNotNone(round_.action("a", "bug:hit", data, now, {"a", "b"}))
        self.assertEqual(round_.offices["a"].score, a["points"])
        self.assertEqual(round_.offices["a"].bugs_fixed, 1)
        expired = now + b["expires_at"] - b["spawned_at"]
        self.assertIsNotNone(round_.action("b", "bug:hit", {"bugId": b["id"]}, expired, {"a", "b"}))

    def test_question_privacy_and_sabotage_limits(self):
        round_ = make_round("a", "b", "c")
        players = {"a", "b", "c"}
        now = round_.starts + QUESTION_INTERVAL
        question = round_.snapshot(now, "player", "a", players)
        self.assertNotIn("answer", question["question"])
        self.assertEqual(len(round_.questions), 3)
        self.assertEqual(len({item["id"] for item in round_.questions}), 3)
        self.assertEqual(round_.questions, make_round("a", "b", "c").questions)
        self.assertEqual([office["id"] for office in question["offices"]], ["a"])
        self.assertEqual(len(round_.snapshot(now, "display", None, players)["question"]["options"]), 3)
        self.assertEqual(len(round_.snapshot(now, "display", None, players)["offices"]), 3)
        bug = round_.make_bug("normal", round_.motion_time(now), round_.random)
        round_.offices["a"].bugs[bug["id"]] = bug
        self.assertEqual(round_.action("a", "bug:hit", {"bugId": bug["id"]}, now, players), "Gameplay is paused.")
        correct = round_.questions[0]["answer"]
        for pid, choice in [("a", correct), ("b", (correct + 1) % 3), ("c", correct)]:
            answer = {"questionId": question["question"]["id"], "choice": choice}
            self.assertIsNone(round_.action(pid, "question:answer", answer, now, players))
            self.assertIsNone(round_.action(pid, "question:answer", {**answer, "choice": (choice + 1) % 3}, now + 1000, players))
            self.assertIsNone(round_.action(pid, "question:answer", answer, now + 2000, players))
        self.assertEqual(round_.offices["a"].tokens, 0)
        playing = now + QUESTION_WINDOW
        round_.advance(playing)
        self.assertEqual(round_.offices["a"].score, 5)
        self.assertEqual(round_.offices["b"].score, 0)
        self.assertEqual(round_.offices["b"].tokens, 0)
        self.assertEqual(round_.offices["c"].score, 5)
        self.assertEqual(round_.total_answers, 3)
        self.assertIsNotNone(round_.action("a", "question:answer", {
            "questionId": question["question"]["id"], "choice": correct,
        }, playing, players))
        target = {"targetPlayerId": "b"}
        self.assertIsNotNone(round_.action("a", "sabotage:send", target, playing, {"a", "c"}))
        self.assertIsNone(round_.action("a", "sabotage:send", target, playing, players))
        self.assertEqual(round_.offices["a"].tokens, 0)
        self.assertIsNotNone(round_.action("c", "sabotage:send", target, playing, players))
        self.assertEqual(round_.offices["c"].tokens, 1)
        bugs = round_.offices["b"].bugs
        distractions = [bug for bug in bugs.values() if bug["type"] == "sabotage"]
        self.assertEqual(len(distractions), 8)
        self.assertIsNone(round_.action("b", "bug:hit", {"bugId": distractions[0]["id"]}, playing, players))
        self.assertEqual(round_.offices["b"].score, 0)
        round_.advance(playing + QUESTION_WINDOW + 5000)
        self.assertFalse(any(bug["type"] == "sabotage" for bug in bugs.values()))

    def test_solo_agent_awards_server_points_and_keeps_ties_deterministic(self):
        round_ = make_round("a")
        now = round_.starts + QUESTION_INTERVAL
        question = round_.questions[0]
        self.assertIsNone(round_.action("a", "question:answer", {"questionId": question["id"], "choice": question["answer"]}, now, {"a"}))
        now += QUESTION_WINDOW
        round_.advance(now)
        office = round_.offices["a"]
        motion = round_.motion_time(now)
        office.bugs.clear()
        for kind in ("normal", "golden", "fast", "normal"):
            bug = round_.make_bug(kind, motion, round_.random)
            office.bugs[bug["id"]] = dict(bug, expires_at=motion + 6000)
        expected = sum(bug["points"] for bug in list(office.bugs.values())[:3])
        self.assertIsNone(round_.action("a", "agent:activate", {}, now, {"a"}))
        self.assertEqual(office.score, 5)
        for elapsed in (350, 1600, 2850):
            round_.advance(now + elapsed)
        self.assertEqual((office.score, office.bugs_fixed, office.boosts_used), (expected + 5, 3, 1))
        self.assertEqual(sum(hit["automatic"] for hit in office.feedback), 3)
        self.assertGreater(office.effect["ends_at"], motion)
        self.assertEqual([row["id"] for row in make_round("b", "a").leaderboard()], ["a", "b"])

    def test_collectible_validation_freeze_and_inspection(self):
        round_ = make_round("a", "b")
        now = round_.starts + 13_000
        round_.advance(now)
        a, b = round_.offices.values()
        self.assertEqual(a.pickup["type"], b.pickup["type"])
        self.assertNotEqual(a.pickup["id"], b.pickup["id"])
        a.pickup = dict(a.pickup, type="breakpoint")
        self.assertIsNotNone(round_.action("a", "boost:collect", {"boostId": b.pickup["id"]}, now, {"a", "b"}))
        data = {"boostId": a.pickup["id"]}
        self.assertIsNone(round_.action("a", "boost:collect", data, now, {"a"}))
        self.assertIsNotNone(round_.action("a", "boost:collect", data, now, {"a"}))
        frozen = next(iter(a.bugs.values()))
        moving = next(iter(b.bugs.values()))
        self.assertEqual(position(frozen, 13_000), position(frozen, 15_000))
        self.assertNotEqual(position(moving, 13_000), position(moving, 15_000))
        self.assertNotEqual(position(frozen, 13_000), position(frozen, 16_500))
        active_at = round_.starts + QUESTION_TIMES[0] + QUESTION_WINDOW + 1
        active_motion = round_.motion_time(active_at)
        a.effect = None
        a.pickup = {"id": "inspect", "type": "inspection", "expires_at": active_motion}
        self.assertIsNotNone(round_.action("a", "boost:collect", {"boostId": "inspect"}, active_at, {"a"}))
        a.pickup["expires_at"] += 1
        self.assertIsNone(round_.action("a", "boost:collect", {"boostId": "inspect"}, active_at, {"a"}))
        self.assertEqual(a.effect, {"type": "inspection", "ends_at": active_motion + 5000})

    def test_quick_fix_awards_base_points_only(self):
        round_ = make_round("a")
        office = round_.offices["a"]
        for kind in ("normal", "glitch", "golden", "fast"):
            bug = round_.make_bug(kind, 0, round_.random)
            office.bugs[bug["id"]] = bug
        office.pickup = {"id": "quick", "type": "quick_fix", "expires_at": 1500}
        self.assertIsNone(round_.action("a", "boost:collect", {"boostId": "quick"}, round_.starts + 1000, {"a"}))
        self.assertEqual((office.score, office.bugs_fixed, len(office.bugs)), (9, 3, 1))


class PersistenceTests(unittest.TestCase):
    def test_simultaneous_avatar_claims_only_allow_one_winner(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(store, "DB_PATH", Path(directory) / "claims.sqlite3"):
                store.init()
                def claim(name):
                    # Synchronize callers before they contend for the same transactional claim.
                    gate.wait()
                    try:
                        store.join(name, "green")
                        return True
                    except ValueError:
                        return False
                gate = threading.Barrier(2)
                with ThreadPoolExecutor(max_workers=2) as pool:
                    results = list(pool.map(claim, ("Ada", "Grace")))
                self.assertEqual(sum(results), 1)
                self.assertEqual(len(store.snapshot()["players"]), 1)

    def test_avatar_claims_are_exclusive_validated_and_released_on_disconnect(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "avatars.sqlite3"
            with patch.object(store, "DB_PATH", database):
                store.init()
                first = store.join("Ada", "blue")
                self.assertEqual([p["avatar"] for p in store.snapshot()["players"]], ["blue"])
                with self.assertRaisesRegex(ValueError, "already in use"):
                    store.join("Grace", "blue")
                with self.assertRaisesRegex(ValueError, "six available"):
                    store.join("Grace", "robot")
                public_id = store.player_for(first)
                store.set_connected(public_id, False)
                self.assertEqual(store.snapshot()["players"], [])
                second = store.join("Grace", "blue")
                self.assertNotEqual(first, second)
                with self.assertRaisesRegex(ValueError, "claimed while you were away"):
                    store.join("Ada", "blue", first)

    def test_migration_restart_reset_and_solo_history(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "test.sqlite3"
            with closing(sqlite3.connect(database)) as connection, connection:
                connection.execute("CREATE TABLE session (id TEXT PRIMARY KEY, status TEXT, max_players INTEGER, started_at TEXT, ends_at TEXT, duration INTEGER)")
                connection.execute("CREATE TABLE players (id TEXT PRIMARY KEY, session_id TEXT, nickname TEXT, avatar TEXT, connected INTEGER, joined_at TEXT)")
                connection.execute("INSERT INTO session VALUES ('legacy', 'WAITING', 12, NULL, NULL, 60)")
                connection.execute("INSERT INTO players VALUES ('browser-key', 'legacy', 'Ada', 'blue', 1, '2000')")
            with patch.object(store, "DB_PATH", database):
                store.init()
                player = store.player_for("browser-key")
                self.assertNotEqual(player, "browser-key")
                self.assertEqual(store.join("Ada", "blue", "browser-key"), "browser-key")
                self.assertEqual(len(store.snapshot()["players"]), 1)
                round_ = Round(store.snapshot(), 100_000)
                store.start(round_)
                round_.offices[player].score = 7
                store.save(round_, "FINISHED", round_.ends)
                store.init()
                self.assertEqual(store.snapshot()["status"], "FINISHED")
                self.assertEqual(store.saved_round("legacy")["leaderboard"][0]["score"], 7)
                self.assertEqual(store.solo_best(player), 7)
                store.reset()
                self.assertNotEqual(store.snapshot()["id"], "legacy")
                self.assertFalse(store.snapshot()["players"])
                store.join("Ada", "blue", "browser-key")
                self.assertEqual(store.player_for("browser-key"), player)
                fresh = Round(store.snapshot(), 300_000)
                store.start(fresh)
                fresh.offices[player].score = 3
                store.save(fresh)
                store.init()
                self.assertEqual(store.snapshot()["status"], "INTERRUPTED")
                self.assertEqual(store.saved_round(fresh.id)["leaderboard"][0]["score"], 3)
                self.assertEqual(store.solo_best(player), 7)


class SocketDispatchTests(unittest.IsolatedAsyncioTestCase):
    async def test_send_can_trigger_disconnect_without_deadlocking_game(self):
        lobby = {"id": "test", "status": "WAITING", "players": []}
        disconnected = asyncio.Event()

        async def emit(event, data, to=None):
            if to == "expired":
                await main.disconnect(to)
                disconnected.set()

        with patch.object(main, "clients", {"expired": ("player", "a")}), \
                patch.object(main, "outbox", asyncio.Queue()), \
                patch.object(main.sio, "emit", emit), \
                patch.object(store, "snapshot", return_value=lobby), \
                patch.object(store, "set_connected") as set_connected:
            dispatcher = asyncio.create_task(main.dispatch())
            try:
                async with main.state_lock:
                    main.publish()
                    await asyncio.sleep(0)
                await asyncio.wait_for(disconnected.wait(), timeout=1)
                set_connected.assert_called_once_with("a", False)
            finally:
                dispatcher.cancel()
                with suppress(asyncio.CancelledError):
                    await dispatcher


if __name__ == "__main__":
    unittest.main()

