#!/usr/bin/env python3
"""Run the age CLI with a passphrase, non-interactively.

age reads passphrases only from a terminal (there is no flag or environment
variable for it in age 1.1), so this wrapper runs age inside a pseudo-terminal
and answers its prompts. Used by the interop tests only.

Usage:
  age_passphrase.py encrypt <input> <output> <passphrase>
  age_passphrase.py decrypt <input> <output> <passphrase>

Exits with age's exit code; age's terminal output is echoed to stderr.
"""
import os
import pty
import re
import select
import sys
import time

PROMPT = re.compile(rb"(Enter|Confirm) passphrase[^\n]*: ")
TIMEOUT_SECONDS = 60


def main():
    if len(sys.argv) != 5 or sys.argv[1] not in ("encrypt", "decrypt"):
        sys.stderr.write(__doc__)
        return 2
    mode, src, dst, passphrase = sys.argv[1:]
    args = ["age", "-p", "-o", dst, src] if mode == "encrypt" else ["age", "-d", "-o", dst, src]

    pid, fd = pty.fork()
    if pid == 0:
        os.execvp("age", args)

    transcript = b""
    answered = 0
    deadline = time.monotonic() + TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        ready, _, _ = select.select([fd], [], [], 1)
        if not ready:
            continue
        try:
            chunk = os.read(fd, 1024)
        except OSError:  # EIO: child closed the terminal
            break
        if not chunk:
            break
        transcript += chunk
        while len(PROMPT.findall(transcript)) > answered:
            os.write(fd, passphrase.encode() + b"\n")
            answered += 1
    else:
        os.kill(pid, 9)
        sys.stderr.write("age timed out\n")

    _, status = os.waitpid(pid, 0)
    code = os.waitstatus_to_exitcode(status)
    if code != 0:
        sys.stderr.write(transcript.decode(errors="replace"))
    return code


if __name__ == "__main__":
    sys.exit(main())
