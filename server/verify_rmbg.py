# -*- coding: utf-8 -*-
"""Check HuggingFace access for RMBG-2.0. Run: venv\\Scripts\\python.exe verify_rmbg.py"""

import sys

from neuro_server import check_rmbg_access, get_hf_token, load_rmbg_model


def main():
    print("=== RMBG-2.0 access check ===")

    if not get_hf_token():
        print("FAIL: hf_token.local is missing or empty")
        print("Copy hf_token.local.example -> hf_token.local and paste your token")
        return 1

    ok, err = check_rmbg_access()
    if not ok:
        print("FAIL:", err)
        return 1

    print("OK: HuggingFace token can download RMBG-2.0 config")

    try:
        load_rmbg_model()
        print("OK: RMBG-2.0 model loaded")
    except Exception as exc:
        print("FAIL:", exc)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
