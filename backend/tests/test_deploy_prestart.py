import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

from src.core.nlp_resources import _is_nltk_resource_present, ensure_nltk_resource
from src.translate.manager.input_manager import InputManager


def test_import_main_succeeds_without_nltk_data():
    backend_dir = Path(__file__).resolve().parent.parent
    code = (
        "import nltk; "
        "nltk.data.path[:] = ['/tmp/empty_nltk_data_for_test']; "
        "import src.main; "
        "assert hasattr(src.main, 'app')"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(backend_dir),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"stderr: {proc.stderr}\nstdout: {proc.stdout}"


def test_input_manager_falls_back_when_punkt_unavailable():
    manager = InputManager()
    with patch.object(manager, "_get_tokenizer", return_value=None):
        sentences = manager.split_text_to_sentences("Hello world. How are you?")
    assert [s.sentence_text for s in sentences] == ["Hello world.", "How are you?"]


def test_is_nltk_resource_present_detects_zip_resources():
    with patch("nltk.data.find") as mock_find:
        mock_find.side_effect = [LookupError("missing dir"), "/fake/corpora/wordnet.zip"]
        assert _is_nltk_resource_present("corpora/wordnet") is True
        assert mock_find.call_count == 2


def test_ensure_nltk_resource_skips_download_when_present():
    with patch("src.core.nlp_resources._is_nltk_resource_present", return_value=True), \
         patch("nltk.download") as mock_download:
        assert ensure_nltk_resource("corpora/wordnet", "wordnet") is True
        mock_download.assert_not_called()

