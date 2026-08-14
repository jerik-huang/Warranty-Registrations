import re, os, glob

SRC = os.path.join(os.path.dirname(__file__), 'src')
MSG = os.path.join(SRC, 'i18n', 'messages.js')

# 1) collect defined top-level keys: lines like "  'some.key': {"
defined = set()
with open(MSG, encoding='utf-8') as f:
    for line in f:
        m = re.match(r"\s*'([^']+)'\s*:\s*\{", line)
        if m:
            defined.add(m.group(1))

# 2) collect used keys: t('x'), t("x"), and t(`x`) literal (no ${})
used = set()
for path in glob.glob(os.path.join(SRC, '**', '*.jsx'), recursive=True) + \
         glob.glob(os.path.join(SRC, '**', '*.js'), recursive=True):
    if os.path.abspath(path) == os.path.abspath(MSG):
        continue
    with open(path, encoding='utf-8') as f:
        txt = f.read()
    for m in re.findall(r"\bt\(\s*['\"]([^'\"]+)['\"]\s*\)", txt):
        used.add(m)

defined_literal = {k for k in defined if re.match(r'^[A-Za-z0-9_.]+$', k)}
unused = sorted(k for k in defined_literal if k not in used)
# also detect keys used but never defined (would render raw key)
missing = sorted(k for k in used if k not in defined)

print(f"defined keys (literal-only): {len(defined_literal)}")
print(f"used keys (literal t()): {len(used & defined_literal)}")
print(f"\n=== UNUSED i18n keys (defined but never t() referenced) ===")
for k in unused:
    print("  ", k)
print(f"\n=== USED-BUT-UNDEFINED (t() called but not in messages.js) ===")
for k in missing:
    print("  ", k)
print(f"\ncounts: unused={len(unused)} missing={len(missing)}")
