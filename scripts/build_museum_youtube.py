#!/usr/bin/env python3
"""Write museum/data/youtube.json: every public AIChainVerse explainer and Short, from the
English and the Urdu channel, for the museum's Explainer Library and Shorts Gallery.

Reads the YouTube cache of the finance-growth dashboard (table YoutubeVideo, refreshed
by its youtubeSync) and, when present, the content map from the aichainverse repo to
link each Short to the explainer it was cut from. Only public videos published by now
are written, so scheduled and private uploads never reach the site.

Re-run after new uploads, check the counts it prints, then commit the JSON:
    python3 scripts/build_museum_youtube.py [--db PATH] [--map PATH]
"""
import argparse
import json
import re
import sqlite3
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "museum/data/youtube.json"
HOME = Path.home() / "personal-projects"
DB = HOME / "finance-growth/dashboard/prisma/dev.db"
MAP = HOME / "aichainverse/.claude/skills/yt-upload/references/youtube-content-map.json"

# First match wins: clear AI topics, then Web3, then companies and the industry, else AI and data.
TOPICS = [
    ("ai", r"chatgpt|\bllms?\b|federated learning|neural|machine learning"),
    ("web3", r"blockchain|bitcoin|crypto|web3|defi|smart contract|stablecoin|wallet|merkle|\bnodes?\b|gas fee|binance|dapp|consensus|trilemma|ethereum|\btoken\b|tokeniz|\brwas?\b|mining|seed phrase|usdt|usdc|q-day|satoshi"),
    ("tech", r"nvidia|chip|openai|deepseek|anthropic|altman|\bram\b|research|thesis|phd|devops|google|gemini|deepmind|starlink|\bxai\b|musk|claude code|apple|microsoft|\bipo\b|museum"),
]

def topic(title):
    t = title.lower()
    for name, rx in TOPICS:
        if re.search(rx, t):
            return name
    return "ai"


def clean_title(title, short):
    t = re.sub(r"\s*#\w+", "", title).strip()
    t = re.sub(r"\s+I\s+AIchainVerse$", "", t, flags=re.I)
    if not short:  # "Hook | Search title | Extra": keep the hook
        t = re.split(r"\s+[|]\s+", t)[0].strip()
    return t.rstrip(" |:")


def summary(desc):
    if not desc:
        return ""
    para = desc.strip().split("\n\n")[0]
    para = re.sub(r"https?://\S+|#\w+", "", para)
    para = re.sub(r"\s+", " ", para).strip()
    return para if len(para) <= 240 else para[:237].rsplit(" ", 1)[0] + "…"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=DB, type=Path)
    ap.add_argument("--map", default=MAP, type=Path)
    a = ap.parse_args()

    content = {}
    if a.map.exists():
        content = {k: v.get("contentId", "") for k, v in json.load(open(a.map))["videos"].items()}
    by_content = {cid: vid for vid, cid in content.items() if cid}

    now_ms = time.time() * 1000
    db = sqlite3.connect(a.db)
    rows = db.execute(
        "select videoId, title, description, publishedAt, durationS, isShort from YoutubeVideo "
        "where privacy = 'public' and publishedAt <= ? order by publishedAt desc", (now_ms,)).fetchall()

    videos = []
    for vid, title, desc, published, dur, short in rows:
        item = {
            "id": vid,
            "title": clean_title(title, short),
            "date": time.strftime("%Y-%m-%d", time.localtime(published / 1000)),
            "duration": dur,
            "short": bool(short),
            "topic": topic(title),
            "summary": summary(desc),
        }
        cid = content.get(vid, "")
        m = re.match(r"c(\d+)-\d+$", cid)
        if short and m and by_content.get(f"y{m.group(1)}"):
            item["parent"] = by_content[f"y{m.group(1)}"]
        videos.append(item)

    # The AIChainVerse Urdu channel: the dashboard caches it in UsageSnapshot("yt-urdu-stats")
    # (refreshed from its YouTube page). Same rules: public and published by now.
    snap = db.execute("select data from UsageSnapshot where key = 'yt-urdu-stats'").fetchone()
    for u in (json.loads(snap[0])["videos"] if snap else []):
        published = time.mktime(time.strptime(u["publishedAt"][:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
        if u.get("privacy") != "public" or published * 1000 > now_ms:
            continue
        dur = u.get("durationS")
        videos.append({
            "id": u["videoId"],
            "title": clean_title(u["title"], True),
            "date": time.strftime("%Y-%m-%d", time.localtime(published)),
            "duration": dur,
            "short": bool(dur and dur <= 180),
            "topic": topic(u["title"]),
            "summary": "",
            "lang": "ur",
        })
    videos.sort(key=lambda v: v["date"], reverse=True)

    # A Short cut from an explainer sits with that explainer's topic.
    topic_of = {v["id"]: v["topic"] for v in videos if not v["short"]}
    for v in videos:
        if v.get("parent") in topic_of:
            v["topic"] = topic_of[v["parent"]]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"updated": time.strftime("%Y-%m-%d"), "videos": videos}, ensure_ascii=False, indent=1) + "\n")
    longs = [v for v in videos if not v["short"]]
    shorts = [v for v in videos if v["short"]]
    count = lambda vs, t: sum(v["topic"] == t for v in vs)
    print(f"{OUT.relative_to(ROOT)}: {len(longs)} explainers, {len(shorts)} Shorts "
          f"({sum('parent' in v for v in shorts)} linked to their explainer)")
    print(f"  Urdu channel: {sum(v.get('lang') == 'ur' for v in longs)} explainers, {sum(v.get('lang') == 'ur' for v in shorts)} Shorts")
    for t in ("ai", "web3", "tech"):
        print(f"  {t:5} explainers {count(longs, t):3}  Shorts {count(shorts, t):3}")


if __name__ == "__main__":
    main()
