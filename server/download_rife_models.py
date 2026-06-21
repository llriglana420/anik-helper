# -*- coding: utf-8 -*-
"""Download RIFE v4.25 and v4.9 weights. Run: venv\\Scripts\\python.exe download_rife_models.py"""

import os
import shutil
import sys
import zipfile

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_ROOT = os.path.join(SERVER_DIR, "rife_models")
TMP_DIR = os.path.join(SERVER_DIR, "_rife_download_tmp")

MODEL_SOURCES = {
    "v4.25": {
        "gdrive_id": "1ZKjcbmt1hypiFprJPIKW0Tt0lr_2i7bg",
        "label": "RIFE v4.25 (recommended, Practical-RIFE)",
    },
    "v4.9": {
        "gdrive_id": "1UssCvbL8N-ty0xIKM5G5ZTEgp9o4w3hp",
        "label": "RIFE v4.9.2 (official Practical-RIFE)",
    },
}


def _download_gdrive(file_id, dest_zip):
    try:
        import gdown
    except ImportError:
        raise RuntimeError("Install gdown: pip install gdown")

    url = "https://drive.google.com/uc?id={}".format(file_id)
    gdown.download(url, dest_zip, quiet=False)


def _extract_official_zip(version, zip_path):
    dest = os.path.join(MODELS_ROOT, version)
    os.makedirs(dest, exist_ok=True)

    with zipfile.ZipFile(zip_path, "r") as zf:
        for name in zf.namelist():
            if not name.startswith("train_log/"):
                continue
            base = os.path.basename(name)
            if not base or base.startswith("._") or base.endswith("~"):
                continue
            if base.endswith(".py") or base == "flownet.pkl":
                with zf.open(name) as src, open(os.path.join(dest, base), "wb") as out:
                    shutil.copyfileobj(src, out)

    if not os.path.isfile(os.path.join(dest, "flownet.pkl")):
        raise RuntimeError("{}: flownet.pkl not found in archive".format(version))
    if not os.path.isfile(os.path.join(dest, "RIFE_HDv3.py")):
        raise RuntimeError("{}: RIFE_HDv3.py not found in archive".format(version))


def download_version(version):
    meta = MODEL_SOURCES[version]
    dest = os.path.join(MODELS_ROOT, version, "flownet.pkl")
    if os.path.isfile(dest):
        print("OK {} already installed".format(version))
        return True

    os.makedirs(TMP_DIR, exist_ok=True)
    zip_path = os.path.join(TMP_DIR, version + ".zip")

    print("Downloading {} ...".format(meta["label"]))
    _download_gdrive(meta["gdrive_id"], zip_path)
    _extract_official_zip(version, zip_path)
    print("Installed {}".format(version))
    return True


def main():
    os.makedirs(MODELS_ROOT, exist_ok=True)
    ok = True

    for version in ("v4.25", "v4.9"):
        try:
            download_version(version)
        except Exception as exc:
            ok = False
            print("FAIL {}: {}".format(version, exc), file=sys.stderr)

    if os.path.isdir(TMP_DIR):
        shutil.rmtree(TMP_DIR, ignore_errors=True)

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
