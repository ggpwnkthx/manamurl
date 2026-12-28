#!/usr/bin/env python3
"""Skills of the task cards.

  skills.py digest <sprint-file>   print a short form of each card: title, files, read, goal, steps, test files
  skills.py check [<sprint-file> ...]   examine the sections `## Skills` against docs/build/skills.md
"""
import glob, os, re, sys
from collections import Counter

BUILD = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINE = ("obra/superpowers/test-driven-development", "obra/superpowers/verification-before-completion")
BASELINE_LINE = "Baseline for each task: %s." % ", ".join("`%s`" % n for n in BASELINE)
REPOSITORIES = ("mattpocock/skills/", "obra/superpowers/", "EveryInc/compound-engineering-plugin/")


def catalog():
    text = open(os.path.join(BUILD, "skills.md")).read()
    part = text.split("## Catalog")[1].split("## The section")[0]
    return set(re.findall(r"^\| `([A-Za-z0-9-]+/[A-Za-z0-9-]+/[a-z0-9-]+)` \|", part, re.M))


def cards(text):
    tasks = text.split("\n## Tasks\n", 1)[1]
    tasks = re.split(r"\n## (?!#)", tasks)[0]
    parts = re.split(r"^### (M\d+-S\d+b?-T\d+[a-d]?) (.*)$", tasks, flags=re.M)
    return [(parts[i], parts[i + 1], parts[i + 2]) for i in range(1, len(parts), 3)]


def digest(path):
    text = open(path).read()
    print(text.split("\n## ", 1)[0].strip())
    for cid, title, body in cards(text):
        print("\n### %s %s" % (cid, title))
        for field in ("Files", "Read", "Implements"):
            m = re.search(r"^- %s: (.*)$" % field, body, re.M)
            if m:
                print("%s: %s" % (field, m.group(1)))
        m = re.search(r"^\*\*Goal\.\*\* (.*?)\n\n", body, re.M | re.S)
        if m:
            print("Goal: " + m.group(1).replace("\n", " "))
        m = re.search(r"^\*\*Steps\*\*\n(.*?)\n\n\*\*Tests\*\*", body, re.M | re.S)
        if m:
            for line in m.group(1).split("\n"):
                print("  " + (line[:260] + " ..." if len(line) > 260 else line))
        m = re.search(r"^\*\*Common mistakes\.\*\* (.*)$", body, re.M)
        if m:
            print("Common mistakes: " + m.group(1)[:400])


def check(paths):
    known = catalog()
    errors = 0

    def err(path, text):
        nonlocal errors
        errors += 1
        print("%s: %s" % (os.path.relpath(path), text))

    for path in paths:
        text = open(path).read()
        ids = [c[0] for c in cards(text)]
        if len(re.findall(r"^## Skills$", text, re.M)) != 1:
            err(path, "needs exactly one section `## Skills`")
            continue
        section = text.split("\n## Skills\n", 1)[1]
        if "\n## " in section:
            err(path, "`## Skills` is not the last section")
        if BASELINE_LINE not in section:
            err(path, "the line `%s` is missing" % BASELINE_LINE)
        m = re.search(r"^Sprint list: (.*)$", section, re.M)
        listed = re.findall(r"`([^`]+)`", m.group(1)) if m else None
        if m is None:
            err(path, "the line `Sprint list:` is missing")
        rows = re.findall(r"^\| (M\S+) \| (.*?) \| (.*) \|$", section, re.M)
        if [r[0] for r in rows] != ids:
            got = [r[0] for r in rows]
            err(path, "rows differ from the cards: missing %s, too many or out of sequence %s"
                % ([i for i in ids if i not in got] or "none", [i for i in got if i not in ids] or
                   ("sequence" if sorted(got) == sorted(ids) and got != ids else "none")))
        count = Counter()
        for cid, skills, why in rows:
            names = re.findall(r"`([^`]+)`", skills)
            if skills.strip() != "none" and skills.strip() != ", ".join("`%s`" % n for n in names):
                err(path, "%s: write `none` or skills in backticks with `, ` between them" % cid)
            if skills.strip() != "none" and not 1 <= len(names) <= 3:
                err(path, "%s: one to three skills, or `none`" % cid)
            if len(set(names)) != len(names):
                err(path, "%s: a skill is there twice" % cid)
            for n in names:
                if n in BASELINE:
                    err(path, "%s: `%s` is a baseline skill, omit it" % (cid, n))
                elif not n.startswith(REPOSITORIES):
                    err(path, "%s: `%s` is not a full path `<owner>/<repository>/<skill>` of the three repositories" % (cid, n))
                elif n not in known:
                    err(path, "%s: `%s` is not in the catalog of docs/build/skills.md" % (cid, n))
                count[n] += 1
            if not why.strip() or len(why.strip()) > 120:
                err(path, "%s: `Why` is empty or longer than 120 characters" % cid)
        if listed is not None:
            want = [n for n, _ in sorted(count.items(), key=lambda p: -p[1])]
            if set(listed) != set(want) or (not want and m.group(1).strip() != "none"):
                err(path, "`Sprint list` must be: " + (", ".join("`%s`" % n for n in want) or "none"))
            elif [count[n] for n in listed] != sorted((count[n] for n in listed), reverse=True):
                err(path, "`Sprint list` is not sorted, the most frequent first: "
                    + ", ".join("`%s`" % n for n in want))
    print("%d sprint files examined, %d errors" % (len(paths), errors))
    return 1 if errors else 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "digest":
        digest(a[1])
    elif a and a[0] == "check":
        sys.exit(check(a[1:] or sorted(glob.glob(os.path.join(BUILD, "m*-*", "sprint-*.md")))))
    else:
        print(__doc__)
        sys.exit(2)
