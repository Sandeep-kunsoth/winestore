from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StringConstraints


def text(maximum):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=maximum)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchInput(Input):
    query: text(100)


class ChatInput(Input):
    message: text(500)


class SentimentInput(Input):
    texts: Annotated[list[text(2200)], Field(min_length=1, max_length=200)]
