from fastapi import APIRouter, HTTPException, Request

from schemas import ChatInput

router = APIRouter()


@router.post("/chat")
def chat(body: ChatInput, request: Request):
    chatbot = request.app.state.chatbot
    if chatbot is None:
        raise HTTPException(503, "Website help is temporarily unavailable.")
    return chatbot.reply(body.message)
