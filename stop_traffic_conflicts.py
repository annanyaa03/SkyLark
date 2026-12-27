"""Stops last_traffic.json from causing git problems.
From now on the site saves its own copies as my_traffic.json and my_satellites.json, which git ignores. The files on GitHub stay as they are.
Put this file in the main folder (the one that contains skyrag), stop the site, then run:  py stop_traffic_conflicts.py"""
import json, shutil, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parent / "skyrag"
if not (root / "traffic.py").exists(): sys.exit("The skyrag folder was not found. Put this file beside it and run it again.")
EDITS = {
    "traffic.py": ('else "data/last_traffic.json"', 'else "data/my_traffic.json"'),
    "satellites.py": ('if HOSTED else KEPT', 'if HOSTED else Path("data/my_satellites.json")'),
}
text = {n: (root / n).read_bytes().decode("utf-8") for n in EDITS}
for n, (old, new) in EDITS.items():
    if text[n].count(old) + text[n].count(new) != 1: sys.exit(f"Stopped, nothing was changed. {n} is not the version I expected. Send Claude a screenshot of this.")
git = lambda *a: subprocess.run(["git", *a], cwd=root, capture_output=True, text=True)
if git("diff", "--name-only", "--diff-filter=U").stdout.strip(): sys.exit("Stopped, nothing was changed. A merge is not finished yet. Run join_versions.py first, then this file.")

for n, (old, new) in EDITS.items(): (root / n).write_bytes(text[n].replace(old, new).encode("utf-8"))
ignore = root / ".gitignore"
lines = ignore.read_text(encoding="utf-8") if ignore.exists() else ""
add = [x for x in ("data/my_traffic.json", "data/my_satellites.json") if x not in lines.split()]
if add: ignore.write_text(lines.rstrip("\n") + "\n" + "\n".join(add) + "\n", encoding="utf-8")
for kept, mine in (("last_traffic.json", "my_traffic.json"), ("satellites.json", "my_satellites.json")):
    kept, mine = root / "data" / kept, root / "data" / mine
    try:   # keep what this computer has saved so far
        json.loads(kept.read_text(encoding="utf-8"))
        if not mine.exists(): shutil.copyfile(kept, mine)
    except (OSError, ValueError): pass
    git("checkout", "HEAD", "--", f"data/{kept.name}")   # the shared file goes back to the version in git
print("Done. The site will no longer change last_traffic.json or satellites.json.")
