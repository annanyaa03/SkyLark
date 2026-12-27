"""The only file that talks to Gemini."""
import json
import os
from functools import lru_cache

from dotenv import load_dotenv
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings

load_dotenv()


def _key():
    key = os.getenv("GOOGLE_API_KEY", "").strip()
    if not key or key.startswith("paste"):
        raise RuntimeError("GOOGLE_API_KEY is missing. Add it to the .env file.")
    return key


@lru_cache
def chat():
    return ChatGoogleGenerativeAI(model=os.getenv("CHAT_MODEL", "gemini-3.8-flash"), google_api_key=_key(), timeout=40, max_retries=2)


@lru_cache
def embeddings():
    return GoogleGenerativeAIEmbeddings(model=os.getenv("EMBEDDING_MODEL", "gemini-embedding-001"), google_api_key=_key())


def text_of(message):
    """The plain text of a reply. Newer models may answer in several parts."""
    content = message.content
    if isinstance(content, list):
        content = "".join(part if isinstance(part, str) else part.get("text", "") for part in content)
    return content.strip()


def ask_json(prompt):
    """Ask for JSON and read it, even if the model wraps it in a code block."""
    text = text_of(chat().invoke(prompt))
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("The reply has no JSON object.")
    return json.loads(text[start:end + 1])
