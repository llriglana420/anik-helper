# -*- coding: utf-8 -*-
"""LaMa inpainting via simple-lama-inpainting (big-lama)."""

import os

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_CACHE = os.path.join(SERVER_DIR, "lama_models")

_lama = None
_device = "cpu"


def models_status():
    cached = os.path.join(MODEL_CACHE, "big-lama.pt")
    if os.path.isfile(cached):
        return {"big-lama": True}
    try:
        import torch

        hub_dir = torch.hub.get_dir()
        for root, _dirs, files in os.walk(hub_dir):
            for name in files:
                if name == "big-lama.pt" or name.endswith("big-lama.pt"):
                    return {"big-lama": True}
    except Exception:
        pass
    return {"big-lama": False}


def _unload_lama():
    global _lama

    import torch

    if _lama is not None:
        del _lama
        _lama = None
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


def load_lama():
    global _lama, _device

    import torch

    _device = "cuda" if torch.cuda.is_available() else "cpu"

    if _lama is not None:
        return _lama

    os.makedirs(MODEL_CACHE, exist_ok=True)
    local_model = os.path.join(MODEL_CACHE, "big-lama.pt")
    if os.path.isfile(local_model):
        os.environ["LAMA_MODEL"] = local_model

    from simple_lama_inpainting import SimpleLama

    _lama = SimpleLama(device=torch.device(_device))
    print("LaMa big-lama ready on {}.".format(_device))
    return _lama


def _build_inpaint_mask_from_diff(input_img, masked_img):
    import numpy as np
    from PIL import Image

    inp = np.array(input_img.convert("RGB"), dtype=np.float32)
    msk = np.array(masked_img.convert("RGB"), dtype=np.float32)
    diff = np.abs(inp - msk).mean(axis=2)
    mgray = msk.mean(axis=2)
    igray = inp.mean(axis=2)

    inpaint = (diff > 6.0) | ((igray > 20.0) & (mgray < 20.0))
    return Image.fromarray((inpaint.astype(np.uint8) * 255), mode="L")


MASK_MODE_SUBTRACT = 67902300


def _open_image_when_ready(path, min_bytes=64, attempts=30, delay=0.05):
    import time

    from PIL import Image

    last_error = None
    for _ in range(attempts):
        try:
            size = os.path.getsize(path)
            if size < min_bytes:
                time.sleep(delay)
                continue
            with Image.open(path) as img:
                img.load()
                return img.convert("RGB")
        except OSError as exc:
            last_error = exc
            time.sleep(delay)
    if last_error:
        raise last_error
    raise OSError("Image file is not ready: {}".format(path))


def _rasterize_vector_mask(data):
    import json
    from PIL import Image, ImageDraw

    if isinstance(data, str):
        with open(data, "r", encoding="utf-8") as handle:
            data = json.load(handle)

    width = int(data["width"])
    height = int(data["height"])
    inpaint = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(inpaint)

    for mask in data.get("masks", []):
        verts = [(float(p[0]), float(p[1])) for p in mask.get("vertices", [])]
        if len(verts) < 3:
            continue

        if mask.get("mode") == MASK_MODE_SUBTRACT:
            draw.polygon(verts, fill=0)
        else:
            draw.polygon(verts, fill=255)

    return inpaint


def inpaint_image(input_path, output_path, mask_path, invert_mask=False, mask_mode=None, unload_other_cb=None):
    from PIL import Image, ImageOps

    if not os.path.isfile(input_path):
        raise FileNotFoundError("Input file not found: {}".format(input_path))
    if not os.path.isfile(mask_path):
        raise FileNotFoundError("Mask file not found: {}".format(mask_path))

    if unload_other_cb:
        unload_other_cb()

    model = load_lama()
    image = _open_image_when_ready(input_path)

    if mask_mode == "vector" or mask_path.lower().endswith(".json"):
        mask = _rasterize_vector_mask(mask_path)
    elif mask_mode == "diff":
        masked = Image.open(mask_path).convert("RGB")
        if masked.size != image.size:
            masked = masked.resize(image.size, Image.Resampling.NEAREST)
        mask = _build_inpaint_mask_from_diff(image, masked)
    else:
        mask = Image.open(mask_path).convert("L")
        if invert_mask:
            mask = ImageOps.invert(mask)

    if mask.size != image.size:
        mask = mask.resize(image.size, Image.Resampling.NEAREST)

    try:
        result = model(image, mask)
    except RuntimeError as exc:
        msg = str(exc)
        if "out of memory" in msg.lower():
            raise RuntimeError(
                "Ne khvatilo VRAM dlya LaMa. Umenshite razreshenie ili zakroyte drugie neyroseti."
            ) from exc
        raise

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir)

    if isinstance(result, Image.Image):
        result.save(output_path, format="PNG")
        width, height = result.size
    else:
        import cv2

        cv2.imwrite(output_path, result)
        height, width = result.shape[:2]

    return {
        "output_path": output_path,
        "width": width,
        "height": height,
        "model": "big-lama",
    }
