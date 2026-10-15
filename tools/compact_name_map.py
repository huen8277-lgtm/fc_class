"""선수명 맵(JSON)을 웹용 경량 JS 파일로 변환합니다.

사용법:
    python tools/compact_name_map.py player_name_map.json data/player_names.js

줄이는 규칙 (조회 결과는 원본과 동일):
  1) 앱은 이름을 소문자 a-z와 공백만 남겨 정규화한 뒤 조회하므로,
     숫자·기호가 섞인 키는 절대 조회되지 않아 제거합니다.
  2) 'kim dae won' 처럼 공백 있는 키는, 공백을 뺀 'kimdaewon' 키가
     같은 값을 가지면 제거합니다. (앱이 공백 제거 키로 한 번 더 찾습니다)
"""
import json
import re
import sys

src, dst = sys.argv[1], sys.argv[2]
data = json.load(open(src, encoding="utf-8"))
entries = data.get("entries", data)
valid = re.compile(r"[a-z ]+")
out = {}
for key, value in entries.items():
    if not valid.fullmatch(key):
        continue
    if " " in key and entries.get(key.replace(" ", "")) == value:
        continue
    out[key] = value
payload = {"version": data.get("version", 1), "generated_at": data.get("generated_at", ""), "entries": out}
with open(dst, "w", encoding="utf-8") as f:
    f.write("window.PLAYER_NAME_MAP=")
    json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
print(f"{len(entries)} -> {len(out)} entries")
