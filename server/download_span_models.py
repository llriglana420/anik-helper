# -*- coding: utf-8 -*-
"""Download SPAN weights from Google Drive. Run: venv\\Scripts\\python.exe download_span_models.py"""

import os
import shutil
import sys
import zipfile

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_ROOT = os.path.join(SERVER_DIR, "span_models")
TMP_ZIP = os.path.join(SERVER_DIR, "_span_download_tmp.zip")

from span_engine import GDRIVE_ZIP_ID, MODEL_SPECS


def _download_zip():
    try:
        import gdown
    except ImportError:
        raise RuntimeError("Install gdown: pip install gdown")

    url = "https://drive.google.com/uc?id={}".format(GDRIVE_ZIP_ID)
    gdown.download(url, TMP_ZIP, quiet=False)


def main():
    os.makedirs(MODELS_ROOT, exist_ok=True)
    needed = [spec["file"] for spec in MODEL_SPECS.values()]
    missing = [name for name in needed if not os.path.isfile(os.path.join(MODELS_ROOT, name))]

    if not missing:
        print("OK all SPAN models already installed")
        return 0

    print("Downloading SPAN checkpoints archive (~1.3 GB, contains 4 models)...")
    _download_zip()

    with zipfile.ZipFile(TMP_ZIP, "r") as zf:
        for name in zf.namelist():
            if not name.endswith(".pth"):
                continue
            base = os.path.basename(name)
            if base not in needed:
                continue
            dest = os.path.join(MODELS_ROOT, base)
            if os.path.isfile(dest):
                print("OK {} already installed".format(base))
                continue
            print("Extracting {} ...".format(base))
            with zf.open(name) as src, open(dest, "wb") as out:
                shutil.copyfileobj(src, out)

    if os.path.isfile(TMP_ZIP):
        os.remove(TMP_ZIP)

    ok = all(os.path.isfile(os.path.join(MODELS_ROOT, name)) for name in needed)
    if not ok:
        print("FAIL: some SPAN weights missing", file=sys.stderr)
        return 1

    print("SPAN models ready.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
