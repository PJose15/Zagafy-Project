"""Synthetic rehearsal only. Use a disposable passphrase, never a real credential."""
import os
import pty
import re
import secrets
import select
import shutil
import signal
import subprocess
import sys
import time
import zipfile
from pathlib import Path


def interactive(command, answers):
    """Give age a private terminal for its prompts. Never print its transcript."""
    pid, fd = pty.fork()
    if pid == 0:
        os.execvp(command[0], command)
    end = time.monotonic() + 60
    output = b""
    try:
        while time.monotonic() < end:
            if not select.select([fd], [], [], 1)[0]:
                continue
            try:
                chunk = os.read(fd, 4096)
            except OSError:
                break  # Linux returns EIO when the child closes its terminal.
            if not chunk:
                break
            output += chunk
            if b"passphrase" in output.lower() and output.rstrip().endswith(b":") and answers:
                os.write(fd, answers.pop(0) + b"\n")
                output = b""
        else:
            os.killpg(pid, signal.SIGKILL)
            raise RuntimeError("Recovery test timed out")
    finally:
        os.close(fd)
        _, status = os.waitpid(pid, 0)
    if answers:
        raise RuntimeError("Unexpected age prompt sequence")
    return status == 0


def run():
    folder = Path(os.environ["PGHOST"])
    if (os.getenv("ZAGAFY_CLEAN_DRILL") != "yes"
            or not re.fullmatch(r"/tmp/zagafy-recovery\.[a-zA-Z0-9]+", str(folder))
            or not (folder / "data/postmaster.pid").is_file()):
        raise RuntimeError("Requires the isolated synthetic rehearsal")
    digest, rows = sys.argv[1:]
    (folder / "recipient.txt").write_text(os.environ["BACKUP_RECIPIENT"] + "\n")
    password = secrets.token_urlsafe(30).encode()
    seal = ["bash", "scripts/backup/seal-key.sh", str(folder)]
    key = folder / "recovery-key.age"
    if interactive(seal, [password, password, b"wrong"]) or key.exists():
        raise RuntimeError("An unverified encrypted identity was published")
    if not interactive(seal, [password, password, password]):
        raise RuntimeError("Could not verify the encrypted identity")

    bundle = folder / "staging.recovery.zip"
    build = ["bash", "scripts/backup/make-recovery-kit.sh", str(folder / "object.dump.age")]
    wrong = "0" * 64
    if subprocess.run(build + [wrong, rows, bundle], capture_output=True).returncode == 0 or bundle.exists():
        raise RuntimeError("Accepted a substituted archive digest")
    subprocess.run(build + [digest, rows, bundle], check=True, stdout=subprocess.DEVNULL)
    isolated = folder / "replacement"
    with zipfile.ZipFile(bundle) as kit:
        expected = {"README.md", "staging.dump.age", "archive.sha256", "rows.sha256",
                    "scripts/rehearse-recovery.sh", "scripts/backup/fingerprint.sh"}
        expected.update(str(p) for p in Path("db/migrations").glob("*.sql"))
        if sorted(kit.namelist()) != sorted(expected):
            raise RuntimeError("Unexpected kit contents")
        kit.extractall(isolated)
    shutil.copy(key, isolated / key.name)
    os.chdir(isolated)
    restore = ["bash", "scripts/rehearse-recovery.sh", str(isolated / "staging.dump.age"),
               str(isolated / key.name), Path("archive.sha256").read_text().strip(),
               Path("rows.sha256").read_text().strip()]
    if not interactive(restore, [password]):
        raise RuntimeError("Recovery with the encrypted identity failed")
    print("[kit] Recovered from the portable kit and encrypted identity without the original key.")


if __name__ == "__main__":
    run()
