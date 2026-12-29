# Scorpion OS: when the disk is encrypted, add a random recovery key as a second
# way to unlock it, and save it in the installed system for the owner to keep.
# It is a safety net for a forgotten password. This job never fails the install:
# if anything goes wrong it logs and returns, so a problem here can't leave the
# computer unable to boot. Runs on the live system, where the LUKS partition and
# the passphrase the person chose are available (Calamares global storage).
import os
import secrets
import string
import subprocess
import tempfile

import libcalamares


def _format_key():
    # 30 characters in six dash-separated groups, easy to read back and type.
    alphabet = string.ascii_uppercase + string.digits
    return "-".join("".join(secrets.choice(alphabet) for _ in range(5)) for _ in range(6))


def _add_key(device, passphrase, recovery_key):
    existing = new = None
    try:
        fd, existing = tempfile.mkstemp()
        os.write(fd, passphrase.encode("utf-8"))
        os.close(fd)
        fd, new = tempfile.mkstemp()
        os.write(fd, recovery_key.encode("utf-8"))
        os.close(fd)
        subprocess.run(
            ["cryptsetup", "luksAddKey", device, new, "--key-file", existing],
            check=True,
        )
        return True
    finally:
        for p in (existing, new):
            if p and os.path.exists(p):
                os.unlink(p)


def run():
    try:
        gs = libcalamares.globalstorage
        partitions = gs.value("partitions") or []
        encrypted = [
            p for p in partitions
            if p.get("luksPassphrase") and p.get("device")
        ]
        if not encrypted:
            return None  # nothing encrypted: no recovery key needed

        recovery_key = _format_key()
        added = 0
        for p in encrypted:
            try:
                if _add_key(p["device"], p["luksPassphrase"], recovery_key):
                    added += 1
            except Exception as exc:
                libcalamares.utils.warning(
                    "recovery key: could not add to %s: %s" % (p.get("device"), exc)
                )

        if not added:
            return None

        root = gs.value("rootMountPoint")
        if root:
            target = os.path.join(root, "root", "scorpion-recovery-key.txt")
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with open(target, "w") as f:
                f.write(
                    "Scorpion OS disk recovery key\n"
                    "\n"
                    "Keep this somewhere safe and off this computer.\n"
                    "If you forget your disk password, type this key at the unlock\n"
                    "screen to open the disk.\n"
                    "\n"
                    + recovery_key + "\n"
                )
            os.chmod(target, 0o600)

        gs.insert("scorpionRecoveryKey", recovery_key)
    except Exception as exc:
        libcalamares.utils.warning("recovery key step skipped: %s" % exc)
    return None  # always succeed: the install must not fail over the recovery key
