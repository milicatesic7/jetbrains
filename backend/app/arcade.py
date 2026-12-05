"""Tuning and geometry shared by round mechanics and their client rendering."""
from math import sin

DURATION = 60_000
QUESTION_TIMES = (15_000, 30_000, 45_000)
QUESTION_WINDOW = 10_000
FINAL_RUSH = 55_000
SPAWN_INTERVAL = (800, 590, 365)
BUG_CAP = (5, 8, 12)
SPEED_SCALE = (1, 1.20, 1.42)
# Points, lifetime (ms), speed (board widths/sec), size (CSS px), wobble (board widths).
BUG_RULES = {
    "normal": (1, 3900, .29, 50, 0),
    "fast": (2, 3400, .49, 48, .055),
    "golden": (5, 2200, .31, 64, .018),
    "glitch": (3, 3600, .39, 54, .15),
    "sabotage": (0, 5000, .32, 51, .035),
}
BUG_WEIGHTS = ((72, 17, 4, 7), (53, 26, 7, 14), (39, 28, 12, 21))
CODE_INTERVAL = (3400, 2600, 1850)
CODE_LIFETIME = 3800
BOOST_INTERVAL = (15_000, 17_000)
BOOST_LIFETIME = 5700
BOOST_DURATION = {"breakpoint": 3000, "quick_fix": 1200, "inspection": 5000, "air_agent": 5000}
AGENT_STEP = 1250
CODE = (
    'print("Hello, world!")', 'fun main() {', 'const bug = findBug();',
    'for bug in bugs:', 'debug.start();', 'val air = launchAgent()',
)


def position(bug, motion):
    paused = bug.get("paused_ms", 0) + max(0, min(motion, bug.get("freeze_until", 0))
                                            - bug.get("freeze_from", 0))
    age = max(0, motion - bug["spawned_at"] - paused) / 1000
    curve = bug["wobble"]
    frequency = bug["frequency"]

    def reflect(value):
        width = .76
        return .12 + width - abs((value - .12) % (2 * width) - width)

    return (
        reflect(bug["x"] + age * bug["velocity_x"] + curve * sin(age * frequency)),
        reflect(bug["y"] + age * bug["velocity_y"] + curve * sin(age * frequency * .71)),
    )


def line_at(lines, x, y, motion):
    return next((line for line in lines
                 if line["spawned_at"] <= motion < line["expires_at"]
                 and line["x"] <= x <= line["x"] + line["width"]
                 and line["y"] <= y <= line["y"] + line["height"]), None)

