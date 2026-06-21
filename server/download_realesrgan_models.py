# -*- coding: utf-8 -*-
"""Download Real-ESRGAN weights. Run: venv\\Scripts\\python.exe download_realesrgan_models.py"""

import os
import sys
import urllib.request

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_ROOT = os.path.join(SERVER_DIR, "realesrgan_models")

from realesrgan_engine import MODEL_SPECS


def _download(url, dest):
    if os.path.isfile(dest):
        print("OK {} already installed".format(os.path.basename(dest)))
        return True

    os.makedirs(os.path.dirname(dest), exist_ok=True)
    print("Downloading {} ...".format(os.path.basename(dest)))

    def progress(block_num, block_size, total_size):
        if total_size <= 0:
            return
        done = block_num * block_size
        pct = min(100, int(done * 100 / total_size))
        sys.stdout.write("\r  {}%".format(pct))
        sys.stdout.flush()

    urllib.request.urlretrieve(url, dest, reporthook=progress)
    sys.stdout.write("\n")
    return True


def main():
    os.makedirs(MODELS_ROOT, exist_ok=True)
    ok = True

    seen = {}
    for model_name, spec in MODEL_SPECS.items():
        for filename, url in spec["files"].items():
            if filename in seen:
                continue
            seen[filename] = url
            dest = os.path.join(MODELS_ROOT, filename)
            try:
                _download(url, dest)
            except Exception as exc:
                ok = False
                print("FAIL {}: {}".format(filename, exc), file=sys.stderr)

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
