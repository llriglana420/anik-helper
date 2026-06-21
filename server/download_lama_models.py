# -*- coding: utf-8 -*-
"""Pre-download LaMa big-lama weights. Run: venv\\Scripts\\python.exe download_lama_models.py"""

import os
import sys
import urllib.request

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_ROOT = os.path.join(SERVER_DIR, "lama_models")
MODEL_FILE = os.path.join(MODELS_ROOT, "big-lama.pt")

MODEL_URLS = [
    "https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt",
    "https://huggingface.co/fashn-ai/LaMa/resolve/main/big-lama.pt",
    "https://huggingface.co/iimate/big-lama-pt/resolve/main/big-lama.pt",
]


def _download_url(url, dest):
    print("Trying {} ...".format(url))

    def progress(block_num, block_size, total_size):
        if total_size <= 0:
            return
        done = block_num * block_size
        pct = min(100, int(done * 100 / total_size))
        sys.stdout.write("\r  {}%".format(pct))
        sys.stdout.flush()

    req = urllib.request.Request(url, headers={"User-Agent": "AnikHelper/1.0"})
    with urllib.request.urlopen(req, timeout=120) as response:
        total = int(response.headers.get("Content-Length", 0))
        chunk_size = 1024 * 256
        downloaded = 0
        with open(dest, "wb") as handle:
            while True:
                chunk = response.read(chunk_size)
                if not chunk:
                    break
                handle.write(chunk)
                downloaded += len(chunk)
                if total > 0:
                    pct = min(100, int(downloaded * 100 / total))
                    sys.stdout.write("\r  {}%".format(pct))
                    sys.stdout.flush()
    sys.stdout.write("\n")


def _download_hf(dest):
    try:
        from huggingface_hub import hf_hub_download
    except ImportError:
        return False

    for repo in ("fashn-ai/LaMa", "iimate/big-lama-pt"):
        try:
            print("Trying Hugging Face {} ...".format(repo))
            cached = hf_hub_download(repo_id=repo, filename="big-lama.pt")
            with open(cached, "rb") as src, open(dest, "wb") as dst:
                dst.write(src.read())
            return True
        except Exception as exc:
            print("  failed: {}".format(exc))
    return False


def main():
    os.makedirs(MODELS_ROOT, exist_ok=True)
    if os.path.isfile(MODEL_FILE):
        print("OK big-lama.pt already installed")
        return 0

    tmp_file = MODEL_FILE + ".part"
    errors = []

    for url in MODEL_URLS:
        try:
            _download_url(url, tmp_file)
            os.replace(tmp_file, MODEL_FILE)
            print("Installed big-lama.pt")
            return 0
        except Exception as exc:
            errors.append("{}: {}".format(url, exc))
            if os.path.isfile(tmp_file):
                os.remove(tmp_file)

    if _download_hf(MODEL_FILE):
        print("Installed big-lama.pt (Hugging Face)")
        return 0

    print("Failed to download big-lama.pt:")
    for line in errors:
        print("  {}".format(line))
    print("Run install_lama.ps1 again or place big-lama.pt into server/lama_models/")
    return 1


if __name__ == "__main__":
    sys.exit(main())
