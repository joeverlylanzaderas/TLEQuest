# backend/apps/feedback/questions.py
# The questionnaire in one place: the wording, the scales and the scoring rules.
# The mobile app asks the server for these (GET /api/feedback/questions/), and the admin page uses the same labels,
# so a wording change is made here once. The first three sections copy the Google Form
# "TLEQuest Usability and Functionality Questionnaire". The "extra" questions are added for the paper's objectives.

# 1 = Strongly Disagree ... 5 = Strongly Agree
LIKERT = [
    (1, "Strongly disagree"), (2, "Disagree"), (3, "Neutral"), (4, "Agree"), (5, "Strongly agree"),
]

# System Usability Scale (Brooke). Odd items are positive, even items are negative.
SUS_ITEMS = [
    "I think that I would like to use this app frequently.",
    "I found the app unnecessarily complex.",
    "I thought the app was easy to use.",
    "I think that I would need the support of a technical person to be able to use this app.",
    "I found the various functions in this app were well integrated.",
    "I thought there was too much inconsistency in this app.",
    "I would imagine that most people would learn to use this app very quickly.",
    "I found the app very cumbersome/awkward to use.",
    "I felt very confident using the system.",
    "I needed to learn a lot of things before I could get going with this app.",
]

# Functionality scale (ISO/IEC 25010 functional suitability): completeness 1-4, correctness 5-8, appropriateness 9-12
FUNCTIONALITY_ITEMS = [
    "The app has all the features I needed to do my tasks.",
    "Every feature I expected to find in the app was available.",
    "I could finish each task from start to end inside the app.",
    "The app covers the whole quest process, from opening a quest to seeing the result.",
    "The features gave correct results.",
    "The app did what I tapped or selected, every time.",
    "The image checker gave results that matched what my photo showed.",
    "My points, badges and progress were recorded correctly.",
    "The features helped me finish tasks quickly.",
    "The features are suitable for TLE (Technology and Livelihood Education) classwork.",
    "There were no unnecessary steps to complete a task.",
    "The app is useful for the purpose it was made for.",
]
FUNCTIONALITY_SUBSCALES = [
    ("completeness", "Completeness", 0, 4),
    ("correctness", "Correctness", 4, 8),
    ("appropriateness", "Appropriateness", 8, 12),
]

# Feature checklist: did each feature work? full / partly / none. Blank = not tried.
CHECKLIST_CHOICES = [("full", "Works fully"), ("partly", "Works partly"), ("none", "Does not work")]
STUDENT_FEATURES = [
    ("login", "Log in"),
    ("quests", "See my assigned quests"),
    ("steps", "Follow the quest steps and checklist"),
    ("submit_photo", "Take and submit a photo of my output"),
    ("ai_result", "See the image checker result"),
    ("points_badges", "See my points and badges"),
    ("notifications", "Receive notifications"),
    ("password", "Change my password"),
]
TEACHER_FEATURES = [
    ("login", "Log in"),
    ("classes", "See my classes and students"),
    ("create_quest", "Create a quest with steps"),
    ("assign_quest", "Assign a quest"),
    ("review", "Review student submissions"),
    ("points_badges", "Give points and badges"),
    ("notifications", "Receive notifications"),
    ("password", "Change my password"),
]

# Extra 1-5 questions added for the study's objectives (agree scale, same as above). Role specific.
EXTRA_ITEMS = {
    "student": [
        ("sample_helped", "Seeing the sample table setting before I started helped me know what to do."),
        ("practice_helped", "Practising with TLEQuest helped me get ready for the hands-on activity."),
        ("ai_helped", "The image checker's result helped me improve my work."),
        ("motivation", "Points, badges and the quest map made me want to finish my tasks."),
    ],
    "teacher": [
        ("workload_lessened", "TLEQuest lessened my workload in preparing and checking student work."),
        ("review_faster", "Reviewing submissions in the app was faster than checking by hand."),
        ("ai_trust", "I could trust the image checker's result as a first check."),
        ("engagement", "My students were more engaged in TLE when they used TLEQuest."),
    ],
}
RECOMMEND_LABEL = "How likely are you to recommend TLEQuest to a classmate or a fellow teacher?"  # 0-10
WOULD_USE_CHOICES = [("yes", "Yes"), ("maybe", "Maybe"), ("no", "No")]
WOULD_USE_LABEL = "Would you use TLEQuest again in your TLE class?"

COMMENT_QUESTIONS = [
    ("liked", "What did you like most about TLEQuest?", True),
    ("confusing", "What was confusing or hard to do?", False),
    ("broken", "Did any feature not work or give a wrong result? What were you doing when it happened?", False),
    ("change", "What would you change or add?", False),
]


def features_for(role):
    return TEACHER_FEATURES if role == "teacher" else STUDENT_FEATURES


def sus_score(answers):
    """0-100. Odd items score (answer - 1), even items score (5 - answer), the sum is multiplied by 2.5."""
    total = 0
    for i, a in enumerate(answers):
        total += (a - 1) if i % 2 == 0 else (5 - a)
    return round(total * 2.5, 1)


def sus_label(score):
    if score is None:
        return ""
    if score >= 80.3:
        return "Excellent (grade A)"
    if score >= 68:
        return "Good (above the 68 average)"
    if score >= 51:
        return "OK (below average)"
    return "Poor"


def questionnaire(role):
    """Everything the mobile screen needs to draw the form."""
    role = "teacher" if role == "teacher" else "student"
    return {
        "likert": [{"value": v, "label": l} for v, l in LIKERT],
        "sus": SUS_ITEMS,
        "functionality": [
            {"text": t, "group": g}
            for i, t in enumerate(FUNCTIONALITY_ITEMS)
            for (_k, g, lo, hi) in FUNCTIONALITY_SUBSCALES if lo <= i < hi
        ],
        "checklist_choices": [{"value": v, "label": l} for v, l in CHECKLIST_CHOICES],
        "features": [{"key": k, "label": l} for k, l in features_for(role)],
        "extra": [{"key": k, "text": t} for k, t in EXTRA_ITEMS[role]],
        "recommend_label": RECOMMEND_LABEL,
        "would_use_label": WOULD_USE_LABEL,
        "would_use_choices": [{"value": v, "label": l} for v, l in WOULD_USE_CHOICES],
        "comments": [{"key": k, "label": l, "required": r} for k, l, r in COMMENT_QUESTIONS],
    }
