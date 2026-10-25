import os
from pathlib import Path
from app.envload import load_env_files

def test_env_file_is_loaded_without_overriding_real_env(tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text('ZT_TEST_FROM_FILE=from_file\nZT_TEST_REAL=from_file\n# comment\n\n')
    monkeypatch.setenv("ZT_TEST_REAL", "from_shell")
    monkeypatch.delenv("ZT_TEST_FROM_FILE", raising=False)
    loaded = load_env_files([env_file])
    assert loaded == [str(env_file)]
    assert os.environ["ZT_TEST_FROM_FILE"] == "from_file"
    assert os.environ["ZT_TEST_REAL"] == "from_shell"  # shell wins over file

def test_missing_env_file_is_fine(tmp_path):
    assert load_env_files([tmp_path / "nope.env"]) == []
