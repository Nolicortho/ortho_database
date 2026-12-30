"""從 ortho_suite 帶入共用模組（正本在 ortho_suite/suite/web，這裡只放一模一樣的副本，不要直接改 shared/）。
看 ortho_suite 的 timeline.html（MODEL_FILES）現在載入哪個版本，就帶哪個版本。
用法：python tools/sync_modules.py（update_modules.bat）；--check 只檢查。"""
import hashlib
import json
import os
import re
import sys

if __package__:
    from .common import ROOT, SUITE_WEB
else:
    from common import ROOT, SUITE_WEB

SHARED = os.path.join(ROOT, "shared")
PAGE = os.path.join(SUITE_WEB, "timeline.html")
# 載入順序不能換
WANTED = [r"shared/draw_overlay\.js", r"vendor/three\.min\.js", r"bolton/bolton_core_v\d+\.js", r"bolton/model_show_v\d+\.js", r"bolton/model_view_v\d+\.js"]


def read(path):
    with open(path, "rb") as f:
        return f.read()


def latest():
    page = read(PAGE).decode("utf-8")
    out = []
    for pattern in WANTED:
        m = re.search(r"'/web/(" + pattern + r")[?']", page)
        if not m:
            raise RuntimeError("ortho_suite 的患者資料庫頁面裡找不到模組：" + pattern)
        out.append((os.path.basename(m[1]), read(os.path.join(SUITE_WEB, *m[1].split("/")))))
    rows = json.dumps([dict(file=n, v=hashlib.sha256(b).hexdigest()[:10]) for n, b in out], indent=2)
    out.append(("manifest.js", ("/* 由 tools/sync_modules.py 產生，請不要手動修改 */\nwindow.SHARED_MODULES = " + rows + ";\n").encode("utf-8")))
    return out


def outdated(files):
    return [n for n, b in files if not os.path.isfile(os.path.join(SHARED, n)) or read(os.path.join(SHARED, n)) != b]


def names(files):
    return "、".join(n for n in files if n != "manifest.js") or "manifest.js"


def found():
    if os.path.isfile(PAGE):
        return True
    print("這台電腦找不到 ortho_suite，略過模組檢查。", flush=True)
    return False


def check():
    if found():
        old = outdated(latest())
        print("● ortho_suite 有較新的模組：" + names(old) + "。要帶過來請雙擊 update_modules.bat。" if old else "✓ 共用模組和 ortho_suite 一樣，都是最新版。", flush=True)


def main():
    if "--check" in sys.argv:
        check()
        return
    if not found():
        return
    files = latest()
    old = outdated(files)
    os.makedirs(SHARED, exist_ok=True)
    for name, data in files:
        if name in old:
            with open(os.path.join(SHARED, name), "wb") as f:
                f.write(data)
    clean({n for n, _ in files})
    if old:
        print("✓ 已從 ortho_suite 帶入：" + names(old), flush=True)
        print("  請先雙擊 start.bat 試用，沒問題再雙擊 backup_now.bat 上傳。", flush=True)
    else:
        print("✓ 共用模組和 ortho_suite 一樣，都是最新版。", flush=True)


def clean(keep):
    """shared/ 裡已經沒在用的舊版本刪掉，才不會一起公開"""
    for name in [n for n in os.listdir(SHARED) if n.endswith(".js") and n not in keep]:
        try:
            os.remove(os.path.join(SHARED, name))
        except OSError:
            print("● 舊版本刪不掉，可以自己刪：shared/" + name, flush=True)


if __name__ == "__main__":
    main()
