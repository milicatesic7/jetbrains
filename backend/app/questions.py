# The answer is an index into options. Only public fields are sent to players.
QUESTIONS = (
    {"id": "parallel", "fact": "In JetBrains Air, multiple coding agents can work side by side.",
     "prompt": "Can more than one agent work at once?", "options": ["Yes", "No"], "answer": 0},
    {"id": "review", "fact": "In Air, developers can review the work their agents complete.",
     "prompt": "What can developers do with agent results?", "options": ["Only watch", "Review them"], "answer": 1},
    {"id": "delegate", "fact": "With Air, developers can delegate coding tasks to agents.",
     "prompt": "Who can take on a delegated task?", "options": ["An AI coding agent", "Only the developer"], "answer": 0},
)

