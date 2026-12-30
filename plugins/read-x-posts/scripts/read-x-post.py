#!/usr/bin/env python3
"""Print an X post or thread as text, through FxTwitter's public API."""
import argparse
import json
import re
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://api.fxtwitter.com/2"
MAX_BYTES = 20 * 1024 * 1024


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "read-x-posts"})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        sys.exit(f"{url} is over {MAX_BYTES} bytes")
    return data


def post_id(value):
    match = re.search(r"(?:status(?:es)?/|^)(\d{5,25})(?!\d)", value.strip())
    if not match:
        sys.exit("Give a post link (…/status/<id>) or the id")
    return match.group(1)


def photos(post):
    found = (post.get("media") or {}).get("all") or []
    return [item for item in found if urllib.parse.urlparse(item.get("url", "")).hostname == "pbs.twimg.com"]


def show(post):
    author = post.get("author") or {}
    print(f"@{author.get('screen_name', '?')} ({author.get('name', '?')}), {post.get('created_at', '?')}")
    print(post.get("text") or "")
    article = post.get("article")
    if article:
        print(f"\nArticle: {article.get('title', '')}")
        for block in (article.get("content") or {}).get("blocks") or []:
            print(block.get("text", ""))
    for number, item in enumerate((post.get("media") or {}).get("all") or [], 1):
        alt = item.get("altText")
        print(f"[{item.get('type', 'media')} {number}] {item.get('url', '')}" + (f" alt: {alt}" if alt else ""))
    if post.get("quote"):
        print("\nQuoting:")
        show(post["quote"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("post", help="post link or id")
    parser.add_argument("--thread", action="store_true", help="the author's whole thread")
    parser.add_argument("--images", action="store_true", help="save the photos to a new temporary folder")
    args = parser.parse_args()
    number = post_id(args.post)
    try:
        answer = json.loads(fetch(f"{API}/{'thread' if args.thread else 'status'}/{number}"))
        posts = answer.get("thread") or [answer.get("status")]
        if answer.get("code") != 200 or not posts[0]:
            sys.exit(f"FxTwitter has no post {number}: {answer.get('message', answer.get('code'))}")
        for index, post in enumerate(posts):
            if index:
                print("\n---\n")
            show(post)
        if args.images:
            folder = Path(tempfile.mkdtemp(prefix="x-post-"))
            saved = 0
            for post in posts:
                for item in photos(post):
                    if item.get("type") != "photo":
                        continue
                    saved += 1
                    path = folder / f"{saved:02d}.jpg"
                    path.write_bytes(fetch(item["url"]))
                    print(path)
            print(f"{saved} photos in {folder}")
    except (urllib.error.URLError, json.JSONDecodeError) as error:
        sys.exit(f"FxTwitter did not answer for {number}: {error}")


if __name__ == "__main__":
    main()
