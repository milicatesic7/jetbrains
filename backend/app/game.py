"""Authoritative in-memory round. All times exposed to clients are epoch milliseconds."""
from dataclasses import dataclass, field
import random
import uuid

from .questions import QUESTIONS
from .arcade import (
    AGENT_STEP, BOOST_DURATION, BOOST_INTERVAL, BOOST_LIFETIME, BUG_CAP, BUG_RULES,
    BUG_WEIGHTS, CODE, CODE_INTERVAL, CODE_LIFETIME, DURATION, FINAL_RUSH,
    QUESTION_TIMES, QUESTION_WINDOW, SPAWN_INTERVAL, SPEED_SCALE, line_at, position,
)

COUNTDOWN = 5_000
QUESTION_INTERVAL = QUESTION_TIMES[0]
SABOTAGE_DURATION = 5_000
SABOTAGE_COUNT = 8
COLORS = ("#87aaff", "#ff967f", "#73deb2", "#c7a7ff", "#ffce78", "#75dce8",
          "#f898d4", "#adc978", "#ffad72", "#9ea3ff", "#e5aadb", "#8bcfc2")


@dataclass
class Office:
    player: dict
    color: str
    score: int = 0
    bugs_fixed: int = 0
    correct_answers: int = 0
    tokens: int = 0
    sabotages_used: int = 0
    boosts_used: int = 0
    code_hits: int = 0
    sabotage_until: int = 0
    pickup: dict | None = None
    effect: dict | None = None
    agent_remaining: int = 0
    agent_next: int = 0
    feedback: list = field(default_factory=list)
    bugs: dict = field(default_factory=dict)


class Round:
    def __init__(self, session, now):
        self.id = session["id"]
        self.starts = now + COUNTDOWN
        self.ends = self.starts + DURATION
        self.offices = {
            p["id"]: Office(p, COLORS[i]) for i, p in enumerate(session["players"])
        }
        self.solo = len(self.offices) == 1
        self.next_spawn = 0
        self.next_code = 650
        self.next_boost = 13_000
        self.lines = []
        self.question_index = 0
        self.answers = {}
        self.total_answers = 0
        self.random = random.Random(self.id)
        self.boost_random = random.Random(self.id + ":boosts")
        self.boost_types = list(BOOST_DURATION)
        self.boost_random.shuffle(self.boost_types)
        self.effects_random = random.Random()
        self.notice = None
        self.last_phase = "COUNTDOWN"

    def question(self, now):
        elapsed = now - self.starts
        return next((i for i, starts in enumerate(QUESTION_TIMES)
                     if starts <= elapsed < starts + QUESTION_WINDOW), None)

    def phase(self, now):
        if now >= self.ends:
            return "FINISHED"
        if now < self.starts:
            return "COUNTDOWN"
        return "QUESTION" if self.question(now) is not None else "PLAYING"

    def motion_time(self, now):
        elapsed = min(DURATION, max(0, now - self.starts))
        return elapsed - sum(min(QUESTION_WINDOW, max(0, elapsed - starts))
                             for starts in QUESTION_TIMES)

    def make_bug(self, kind, motion_time, rng, level=0):
        points, lifetime, speed, size, wobble = BUG_RULES[kind]
        speed *= SPEED_SCALE[level]
        return {
            "id": uuid.uuid4().hex, "type": kind, "points": points,
            "x": rng.uniform(.16, .84), "y": rng.uniform(.16, .84),
            "velocity_x": rng.choice((-1, 1)) * speed,
            "velocity_y": rng.choice((-1, 1)) * speed * .71,
            "size": size, "wobble": wobble, "frequency": rng.uniform(7, 12) + level * 2,
            "spawned_at": motion_time, "expires_at": motion_time + lifetime,
        }

    def place_bug(self, office, bug, motion):
        effect = office.effect
        if effect and effect["type"] == "breakpoint" and effect["ends_at"] > motion:
            bug = dict(bug, freeze_from=motion, freeze_until=effect["ends_at"])
        office.bugs[bug["id"]] = bug

    def advance(self, now):
        phase = self.phase(now)
        changed = phase != self.last_phase
        self.last_phase = phase
        for i in range(self.question_index, len(QUESTION_TIMES)):
            if now < self.starts + QUESTION_TIMES[i] + QUESTION_WINDOW:
                break
            for pid, choice in self.answers.pop(i, {}).items():
                if choice == QUESTIONS[i]["answer"]:
                    self.offices[pid].correct_answers += 1
                    self.offices[pid].tokens += 1
            self.question_index = i + 1
            changed = True
        if phase != "PLAYING":
            return changed
        motion = self.motion_time(now)
        for office in self.offices.values():
            for bug_id, bug in list(office.bugs.items()):
                if bug["expires_at"] <= motion:
                    del office.bugs[bug_id]
                    changed = True
            if office.pickup and office.pickup["expires_at"] <= motion:
                office.pickup = None
                changed = True
            if office.effect and office.effect["ends_at"] <= motion:
                office.effect = None
                office.agent_remaining = 0
                changed = True
            if office.agent_remaining and motion >= office.agent_next:
                bug = next((b for b in office.bugs.values() if b["points"]), None)
                if bug:
                    self.score_bug(office, bug, motion, automatic=True)
                    office.agent_remaining -= 1
                    office.agent_next = motion + AGENT_STEP
                    changed = True
        elapsed = now - self.starts
        level = 2 if elapsed >= FINAL_RUSH else 1 if elapsed >= QUESTION_TIMES[0] + QUESTION_WINDOW else 0
        lines = [line for line in self.lines if line["expires_at"] > motion]
        changed = changed or len(lines) != len(self.lines)
        self.lines = lines
        if motion >= self.next_code:
            self.lines.append({
                "id": uuid.uuid4().hex, "x": .14, "y": self.random.uniform(.16, .72),
                "width": .72, "height": .15, "text": self.random.choice(CODE),
                "spawned_at": motion, "expires_at": motion + CODE_LIFETIME,
            })
            self.next_code = motion + CODE_INTERVAL[level]
            changed = True
        if motion >= self.next_boost:
            kind = self.boost_types.pop(0)
            pickup = {
                "type": kind, "x": self.boost_random.choice((.18, .82)), "y": .77,
                "spawned_at": motion, "expires_at": motion + BOOST_LIFETIME,
            }
            for office in self.offices.values():
                office.pickup = dict(pickup, id=uuid.uuid4().hex)
            self.next_boost = motion + self.boost_random.randint(*BOOST_INTERVAL)
            if not self.boost_types:
                self.boost_types = list(BOOST_DURATION)
                self.boost_random.shuffle(self.boost_types)
            changed = True
        if motion >= self.next_spawn:
            kind = self.random.choices(("normal", "fast", "golden", "glitch"), BUG_WEIGHTS[level])[0]
            bug = self.make_bug(kind, motion, self.random, level)
            for office in self.offices.values():
                if sum(b["type"] != "sabotage" for b in office.bugs.values()) < BUG_CAP[level]:
                    self.place_bug(office, dict(bug, id=uuid.uuid4().hex), motion)
            self.next_spawn = motion + SPAWN_INTERVAL[level]
            changed = True
        return changed

    def score_bug(self, office, bug, motion, automatic=False):
        del office.bugs[bug["id"]]
        if not bug["points"]:
            return
        x, y = position(bug, motion)
        line = None if automatic else line_at(self.lines, x, y, motion)
        points = bug["points"] * (3 if line else 1)
        office.score += points
        office.bugs_fixed += 1
        office.code_hits += int(line is not None)
        office.feedback = [*office.feedback[-7:], {
            "id": bug["id"], "x": x, "y": y, "points": points, "at": motion,
            "line_id": line["id"] if line else None, "type": bug["type"], "automatic": automatic,
        }]

    def activate(self, office, kind, motion):
        end = motion + BOOST_DURATION[kind]
        office.effect = {"type": kind, "ends_at": end}
        office.boosts_used += 1
        if kind == "breakpoint":
            for key, bug in office.bugs.items():
                paused = max(0, min(motion, bug.get("freeze_until", 0)) - bug.get("freeze_from", 0))
                office.bugs[key] = dict(bug, paused_ms=bug.get("paused_ms", 0) + paused,
                                        freeze_from=motion, freeze_until=end)
        elif kind == "quick_fix":
            for bug in [b for b in office.bugs.values() if b["points"]][:3]:
                self.score_bug(office, bug, motion, automatic=True)
        elif kind == "air_agent":
            office.agent_remaining = 3
            office.agent_next = motion + 350

    def action(self, pid, event, data, now, connected):
        office = self.offices.get(pid)
        if office is None or pid not in connected:
            return "Reconnect to your office."
        phase = self.phase(now)
        if event == "question:answer":
            index = self.question(now)
            if phase != "QUESTION" or index is None:
                return "The question is closed."
            question = QUESTIONS[index]
            choice = data.get("choice")
            if data.get("questionId") != question["id"] or type(choice) is not int or not 0 <= choice < len(question["options"]):
                return "Choose an answer for the current question."
            answers = self.answers.setdefault(index, {})
            if pid in answers:
                return "Your answer is already locked in."
            answers[pid] = choice
            self.total_answers += 1
            return None
        if phase != "PLAYING":
            return "Gameplay is paused."
        motion = self.motion_time(now)
        if event == "bug:hit":
            bug_id = data.get("bugId")
            bug = office.bugs.get(bug_id) if isinstance(bug_id, str) else None
            if bug is None or bug["expires_at"] <= motion:
                return "That bug has already gone."
            self.score_bug(office, bug, motion)
            return None
        if event == "boost:collect":
            pickup = office.pickup
            if not pickup or data.get("boostId") != pickup["id"] or motion >= pickup["expires_at"]:
                return "That boost is gone."
            if office.effect and office.effect["ends_at"] > motion:
                return "Your current boost is still active."
            office.pickup = None
            self.activate(office, pickup["type"], motion)
            return None
        if not office.tokens:
            return "Answer an Air question correctly to earn an ability."
        if event == "agent:activate" and self.solo:
            if office.effect and office.effect["ends_at"] > motion:
                return "Your current boost is still active."
            office.tokens -= 1
            self.activate(office, "air_agent", motion)
            return None
        if event == "sabotage:send" and not self.solo:
            target_id = data.get("targetPlayerId")
            if not isinstance(target_id, str) or target_id == pid or target_id not in connected or target_id not in self.offices:
                return "Choose a connected opponent."
            target = self.offices[target_id]
            if target.sabotage_until > motion:
                return "That office is already sabotaged."
            office.tokens -= 1
            office.sabotages_used += 1
            target.sabotage_until = motion + SABOTAGE_DURATION
            for _ in range(SABOTAGE_COUNT):
                bug = self.make_bug("sabotage", motion, self.effects_random)
                self.place_bug(target, bug, motion)
            self.notice = {
                "attacker": office.player["nickname"], "target": target.player["nickname"],
                "ends_at": motion + SABOTAGE_DURATION,
            }
            return None
        return "That ability is unavailable in this round."

    def leaderboard(self):
        offices = sorted(self.offices.values(), key=lambda o: (-o.score, -o.bugs_fixed, o.player["id"]))
        return [
            {**office.player, "color": office.color, "rank": rank, "score": office.score,
             "bugs_fixed": office.bugs_fixed, "correct_answers": office.correct_answers,
             "sabotages_used": office.sabotages_used, "boosts_used": office.boosts_used,
             "code_hits": office.code_hits}
            for rank, office in enumerate(offices, 1)
        ]

    def snapshot(self, now, view, pid, connected):
        index = self.question(now)
        question = None
        motion = self.motion_time(now)
        if index is not None:
            item = QUESTIONS[index]
            question = {"number": index + 1,
                        "ends_at": self.starts + QUESTION_TIMES[index] + QUESTION_WINDOW}
            if view in ("display", "admin"):
                question["answered_count"] = len(self.answers.get(index, {}))
                question["prompt"] = item["prompt"]
            if view == "player" and pid in self.offices:
                question.update({key: item[key] for key in ("id", "fact", "prompt", "options")})
                question["answered"] = pid in self.answers.get(index, {})
        return {
            "session_id": self.id, "phase": self.phase(now), "starts_at": self.starts,
            "ends_at": self.ends, "motion_at": motion,
            "question_starts": [self.starts + starts for starts in QUESTION_TIMES],
            "final_rush_at": self.starts + FINAL_RUSH, "lines": list(self.lines),
            "solo": self.solo, "question": question,
            "question_number": sum(now >= self.starts + start for start in QUESTION_TIMES),
            "answered_count": self.total_answers if view == "admin" else None,
            "leaderboard": [dict(row, connected=row["id"] in connected) for row in self.leaderboard()],
            "offices": [
                {**office.player, "color": office.color, "score": office.score,
                 "bugs_fixed": office.bugs_fixed, "connected": key in connected,
                 "bugs": list(office.bugs.values()), "sabotage_until": office.sabotage_until,
                 "effect": office.effect, "pickup": office.pickup,
                 "feedback": [item for item in office.feedback if motion - item["at"] < 950],
                 "tokens": office.tokens if key == pid else 0}
                for key, office in self.offices.items() if view in ("display", "admin") or key == pid
            ],
            "notice": self.notice if self.notice and self.notice["ends_at"] > motion else None,
        }

