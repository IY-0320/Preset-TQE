#!/usr/bin/env python3
"""src/script.js → 프리셋_토글_비교.json (Tavern Helper script import file).

Usage: python3 tools/build.py
The id stays fixed so re-importing replaces the existing script instead of adding a copy.
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'src' / 'script.js'
OUT = ROOT / '프리셋_토글_비교.json'

data = {
    'type': 'script',
    'enabled': True,
    'name': '프리셋 토글 비교',
    'id': 'd76329e9-0728-4bcb-a3da-c6ac1cdcb82e',
    'content': SRC.read_text(encoding='utf-8'),
    'info': '',
    'button': {'enabled': True, 'buttons': []},
    'data': {},
    'export_with': {'data': True, 'button': True},
}
OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
print(f'wrote {OUT.name} ({len(data["content"]):,} chars of script)')
