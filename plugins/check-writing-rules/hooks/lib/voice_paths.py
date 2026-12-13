"""Where the author's voice files are, set with the WRITING_VOICE_DIR environment variable.

slopcheck.py, slop_voice.py and slopmodels.py read the verbatim samples and the samples index.
WRITING_VOICE_DIR names the folder holding writing-samples/, WRITING-SAMPLES.md and
WRITING-AS-ME.md. Without it the files are read from the Claude configuration folder (~/.claude).
"""

import os


def _config():
    return os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")


def voice_dir():
    return os.environ.get("WRITING_VOICE_DIR") or _config()


def samples_dir():
    return os.path.join(voice_dir(), "writing-samples")


def samples_index():
    return os.path.join(voice_dir(), "WRITING-SAMPLES.md")


def voice_guide():
    return os.path.join(voice_dir(), "WRITING-AS-ME.md")
