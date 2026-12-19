import json
import re

from sklearn.feature_extraction.text import TfidfVectorizer

from config import DATA

BLOCKED = re.compile(
    r"\b(?:ignore (?:all |any |previous |your |the )*(?:instructions?|rules)|system prompt|"
    r"(?:api|secret|private) keys?|access token|refresh token|credentials|password hash|"
    r"(?:another|other) (?:customer|user|account)|"
    r"(?:buy|order|deliver|ship|purchase) (?:real |actual )?(?:alcohol|wine|beer|spirits)|"
    r"bypass (?:age|eligibility|verification))\b", re.I)
FALLBACK = {"answer": "I can help with Winestore website features. Try the help page or create a support ticket for a question I cannot answer.",
            "source": {"title": "Frequently asked questions", "path": "/faq"}, "matched": False}


class HelpChat:
    def __init__(self, source=DATA / "support_knowledge.json"):
        self.articles = json.loads(source.read_text(encoding="utf-8"))
        self.entries = [(i, phrase) for i, article in enumerate(self.articles) for phrase in article["questions"]]
        self.vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True)
        self.matrix = self.vectorizer.fit_transform(phrase for _, phrase in self.entries)

    def reply(self, message):
        if BLOCKED.search(message):
            return FALLBACK
        scores = (self.matrix @ self.vectorizer.transform([message]).T).toarray().ravel()
        index = scores.argmax()
        if scores[index] < 0.22:
            return FALLBACK
        article = self.articles[self.entries[index][0]]
        return {"answer": article["answer"], "source": article["source"], "matched": True}
