from unittest.mock import Mock

import pytest

import src.translate.services.ai_vocab_assistant as assistant_module
from src.translate.services.ai_vocab_assistant import AIVocabAssistant


@pytest.mark.asyncio
async def test_missing_meaning_fallback_uses_contextual_ai_meaning():
    assistant = AIVocabAssistant.__new__(AIVocabAssistant)
    assistant._call_gemini_structured = Mock(return_value={"meaning_vi": "bờ sông"})

    meaning = await assistant._resolve_missing_meaning(
        "bank",
        context="They sat on the bank of the river.",
    )

    assert meaning == "bờ sông"
    prompt = assistant._call_gemini_structured.call_args.args[0]
    assert "They sat on the bank of the river." in prompt
    assert "most common meaning" in prompt


@pytest.mark.asyncio
async def test_missing_meaning_fallback_uses_translation_for_standalone_word(monkeypatch):
    class TranslationManager:
        async def translate(self, source, text, target_lang):
            assert (source, text, target_lang) == ("en", "bank", "vi")
            return "ngân hàng"

    assistant = AIVocabAssistant.__new__(AIVocabAssistant)
    assistant._call_gemini_structured = Mock(return_value=None)
    monkeypatch.setattr(
        assistant_module,
        "get_translate_engine_manager",
        lambda: TranslationManager(),
    )

    meaning = await assistant._resolve_missing_meaning("bank")

    assert meaning == "ngân hàng"
    prompt = assistant._call_gemini_structured.call_args.args[0]
    assert "most common meaning" in prompt


@pytest.mark.asyncio
async def test_missing_meaning_fallback_rejects_untranslated_source_word(monkeypatch):
    class TranslationManager:
        async def translate(self, source, text, target_lang):
            return text

    assistant = AIVocabAssistant.__new__(AIVocabAssistant)
    assistant._call_gemini_structured = Mock(return_value=None)
    monkeypatch.setattr(
        assistant_module,
        "get_translate_engine_manager",
        lambda: TranslationManager(),
    )

    assert await assistant._resolve_missing_meaning("bank") == ""
