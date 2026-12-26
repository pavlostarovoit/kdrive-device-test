#!/usr/bin/env python3
"""Незалежне читання папки сховища без застосунку (вимога R20).

    pip install "cryptography>=44"
    python3 read_vault.py ПАПКА_PROTOCOLS ПАПКА_РЕЗУЛЬТАТУ

Пароль або ключ відновлення запитується в терміналі. Результат — відкриті дані:
  state.json    діючі значення всіх полів, конфлікти й вилучення
  history.csv   повна історія змін
  photos/       фото й вкладення; ім'я — SHA-256 вмісту
Вихідна папка не змінюється. Опис формату: docs/FORMAT.md.
"""
import argparse, base64, csv, getpass, gzip, hashlib, hmac, json, struct, sys, unicodedata, uuid
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
b64 = base64.b64decode


def hkdf(key, salt, info):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info.encode()).derive(key)


def parse_recovery_key(text):
    """160 бітів ключа + 20 бітів контрольної суми в Crockford Base32; None — це не ключ."""
    text = text.upper().translate(str.maketrans({"O": "0", "I": "1", "L": "1", "-": None, " ": None}))
    if len(text) != 36 or any(c not in ALPHABET for c in text):
        return None
    number = 0
    for c in text:
        number = number * 32 + ALPHABET.index(c)
    secret = (number >> 20).to_bytes(20, "big")
    digest = hashlib.sha256(b"protocols-recovery/1" + secret).digest()
    return secret if int.from_bytes(digest[:3], "big") >> 4 == number & 0xFFFFF else None


def unlock(vault, secret):
    recovery = parse_recovery_key(secret)
    kind = "recovery" if recovery else "password"
    slot = vault[kind]
    kdf = slot["kdf"]
    salt = b64(kdf["salt"])
    if recovery:
        key = hkdf(recovery, salt, "protocols/1/recovery")
    else:
        password = unicodedata.normalize("NFC", secret).encode()
        if kdf["name"] == "argon2id":
            key = Argon2id(salt=salt, length=32, iterations=kdf["passes"], lanes=kdf["lanes"],
                           memory_cost=kdf["memoryKiB"]).derive(password)
        else:
            key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt,
                             iterations=kdf["iterations"]).derive(password)
    aad = f"protocols-vault/1|{vault['vaultId']}|{kind}".encode()
    data_key = AESGCM(key).decrypt(b64(slot["nonce"]), b64(slot["wrappedKey"]), aad)
    salt = uuid.UUID(vault["vaultId"]).bytes
    return hkdf(data_key, salt, "protocols/1/files"), hkdf(data_key, salt, "protocols/1/names")


def open_file(data, vault_id, key):
    if data[:4] != b"PRTK" or data[4] != 1:
        raise ValueError("не файл сховища або невідома версія")
    if data[8:24] != uuid.UUID(vault_id).bytes:
        raise ValueError("файл іншого сховища")
    plain = AESGCM(key).decrypt(data[24:36], data[36:], data[:36])
    (length,) = struct.unpack(">I", plain[:4])
    text = plain[4:4 + length]
    return (gzip.decompress(text) if data[6] & 1 else text).decode(), plain[4 + length:]


def supersedes(a, b):
    if a["device"] == b["device"]:
        return a["seq"] > b["seq"]
    return a["seen"].get(b["device"], 0) >= b["seq"]


def covers(deletion, edit):
    if edit["device"] == deletion["device"]:
        return edit["seq"] < deletion["seq"]
    return deletion["context"].get(edit["device"], 0) >= edit["seq"]


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("folder", type=Path)
    args.add_argument("output", type=Path)
    args = args.parse_args()
    vault = json.loads((args.folder / "vault.json").read_text("utf-8"))
    secret = getpass.getpass("Пароль або ключ відновлення: ") if sys.stdin.isatty() else sys.stdin.readline().rstrip("\n")
    try:
        file_key, name_key = unlock(vault, secret)
    except Exception:
        sys.exit("Неправильний пароль або ключ відновлення.")

    log, warnings, photos = {}, [], {}

    def add_photo(data):
        photos[hashlib.sha256(data).hexdigest()] = data

    for path in sorted(p for p in args.folder.rglob("*") if p.suffix in (".chg", ".bin")):
        try:
            text, tail = open_file(path.read_bytes(), vault["vaultId"], file_key)
            if path.suffix == ".bin":
                name = hmac.new(name_key, hashlib.sha256(tail).digest(), hashlib.sha256).hexdigest()
                if not path.name.startswith(name):
                    warnings.append(f"{path.name}: ім'я не відповідає вмісту")
                add_photo(tail)
                continue
            lines = text.split("\n")
            header, position = json.loads(lines[0]), 1
            for segment in header["segments"]:
                digest = bytes.fromhex(segment["prev"])
                if segment["from"] == 1:
                    start = f"protocols-chain/1|{vault['vaultId']}|{segment['device']}".encode()
                    if digest != hashlib.sha256(start).digest():
                        raise ValueError("неправильний початок ланцюжка")
                for line in lines[position:position + segment["count"]]:
                    digest = hashlib.sha256(digest + line.encode()).digest()
                    change = json.loads(line)
                    known = log.setdefault((change["device"], change["seq"]), (digest, change))
                    if known[0] != digest:
                        warnings.append(f"{path.name}: дві історії пристрою {change['device']}, зміна {change['seq']}")
                if digest.hex() != segment["head"]:
                    raise ValueError("ланцюжок хешів розірвано")
                position += segment["count"]
            for blob in header["blobs"]:
                add_photo(tail[:blob["size"]])
                tail = tail[blob["size"]:]
        except Exception as error:
            warnings.append(f"{path.relative_to(args.folder)}: не прочитано ({type(error).__name__}: {error})")

    changes = sorted((c for _, c in log.values()), key=lambda c: (c["hlc"], c["device"]), reverse=True)
    numbers = {}
    for c in changes:
        numbers.setdefault(c["device"], set()).add(c["seq"])
    for device, seqs in numbers.items():
        if len(seqs) != max(seqs):
            warnings.append(f"пристрій {device}: бракує змін ({max(seqs) - len(seqs)})")

    fields = {}
    for c in changes:
        fields.setdefault((c["entity"], c["id"]), {}).setdefault(c["field"], []).append(c)
    state = []
    for (entity, id_), by_field in sorted(fields.items()):
        heads = {f: [c for c in cs if not any(supersedes(o, c) for o in cs)] for f, cs in by_field.items()}
        mark = heads.pop("_deleted", None)
        deleted = bool(mark and mark[0]["value"])
        item = {"entity": entity, "id": id_, "deleted": deleted, "fields": {f: h[0]["value"] for f, h in sorted(heads.items())}}
        same = lambda h: len({json.dumps(c["value"], sort_keys=True) for c in h}) == 1
        conflicts = {f: [c["value"] for c in h] for f, h in sorted(heads.items()) if not same(h)}
        if conflicts:
            item["conflicts"] = conflicts
        if mark and (not same(mark) or (deleted and any(not covers(mark[0], c) for h in heads.values() for c in h))):
            item["deletionConflict"] = True
        state.append(item)

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", "utf-8")
    with open(args.output / "history.csv", "w", encoding="utf-8-sig", newline="") as file:
        out = csv.writer(file)
        out.writerow(["час UTC", "вид", "id", "поле", "значення", "пристрій", "номер", "людина"])
        for c in changes:
            ms = c.get("at", int(c["hlc"][:12], 16))
            time = datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="milliseconds")
            value = c["value"] if isinstance(c["value"], str) else json.dumps(c["value"], ensure_ascii=False)
            out.writerow([time, c["entity"], c["id"], c["field"], value, c["device"], c["seq"], c.get("by", "")])
    if photos:
        (args.output / "photos").mkdir(exist_ok=True)
        for name, data in photos.items():
            (args.output / "photos" / name).write_bytes(data)
    print(f"Змін: {len(changes)}, сутностей: {len(state)}, фото: {len(photos)}")
    for warning in warnings:
        print(f"УВАГА: {warning}", file=sys.stderr)
    return 1 if warnings else 0


if __name__ == "__main__":
    sys.exit(main())
