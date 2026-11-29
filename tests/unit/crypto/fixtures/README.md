# Interop fixtures

Encrypted files made by the **real** CLI tools. `tests/unit/interop/cliFixtures.spec.js`
decrypts them with the app's unmocked providers, so every PR checks that the
app reads what the real tools write. Passphrase for all files: `test1234`.

Do not regenerate these files unless a tool's format changes: they pin the
behaviour of a specific tool version. If you add one, record the command and
version here.

| File | Plaintext | Made with | Command |
|---|---|---|---|
| `gpg-rfc4880.txt.gpg` | `gpg interop fixture: hello from gpg\n` | GnuPG 2.4 | `gpg --batch --rfc4880 --cipher-algo AES256 --passphrase test1234 -c` |
| `gpg-ocb.txt.gpg` | `gpg default-mode fixture\n` | GnuPG 2.4.4 | `gpg --batch --pinentry-mode loopback --passphrase test1234 --cipher-algo AES256 --force-ocb -c` |
| `age-cli-small.txt.age` | `age interop fixture: hello from age\n` | age 1.1.1 | `age -p` (passphrase via `tests/helpers/age_passphrase.py`) |
| `age-cli-multichunk.bin.age` | 200 KiB, byte `i` = `(i * 31 + 7) % 256` | age 1.1.1 | `age -p` (as above) |
| `pyaescrypt-v2.txt.aes` | `aescrypt interop fixture: hello from pyAesCrypt\n` | pyAesCrypt 6.1.1 (AES Crypt format v2) | `pyAesCrypt.encryptFile(src, dst, 'test1234')` |

Notes:

- `--force-ocb` is used because distro builds differ: upstream GnuPG 2.3+ uses
  OCB for `gpg -c` by default, but Debian/Ubuntu builds default to CFB+MDC.
  Forcing it makes the fixture independent of where it was made.
- The age payload spans more than three 64 KiB STREAM chunks, so it covers
  chunk boundaries and the final-chunk flag.
- AES Crypt format v3 (PBKDF2-HMAC-SHA512; written by aescrypt-rs, and
  possibly by newer official AES Crypt releases) is not supported by the app
  and deliberately has no fixture yet.
