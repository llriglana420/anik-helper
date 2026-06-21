# -*- coding: utf-8 -*-
"""SPAN efficient super-resolution (NTIRE ESR 2024)."""

import os

import numpy as np

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_ROOT = os.path.join(SERVER_DIR, "span_models")

MODEL_SPECS = {
    "spanx4_ch48": {
        "label": "SPAN x4 ch48 (official, recommended)",
        "file": "spanx4_ch48.pth",
        "upscale": 4,
        "feature_channels": 48,
    },
    "spanx4_ch52": {
        "label": "SPAN x4 ch52",
        "file": "spanx4_ch52.pth",
        "upscale": 4,
        "feature_channels": 52,
    },
    "spanx2_ch48": {
        "label": "SPAN x2 ch48 (faster)",
        "file": "spanx2_ch48.pth",
        "upscale": 2,
        "feature_channels": 48,
    },
    "spanx2_ch52": {
        "label": "SPAN x2 ch52",
        "file": "spanx2_ch52.pth",
        "upscale": 2,
        "feature_channels": 52,
    },
}

DEFAULT_MODEL = "spanx4_ch48"
GDRIVE_ZIP_ID = "1iYUA2TzKuxI0vzmA-UXr_nB43XgPOXUg"

_model = None
_loaded_model_key = None
_device = "cpu"


def normalize_model_name(name):
    name = (name or DEFAULT_MODEL).strip()
    if name not in MODEL_SPECS:
        return DEFAULT_MODEL
    return name


def models_status():
    status = {}
    for name, spec in MODEL_SPECS.items():
        status[name] = os.path.isfile(os.path.join(MODELS_ROOT, spec["file"]))
    return status


def _weight_path(model_name):
    spec = MODEL_SPECS[model_name]
    path = os.path.join(MODELS_ROOT, spec["file"])
    if not os.path.isfile(path):
        raise RuntimeError(
            "SPAN weights missing ({}). Run: venv\\Scripts\\python.exe download_span_models.py".format(
                spec["file"]
            )
        )
    return path


def _load_state_dict(path):
    import torch

    checkpoint = torch.load(path, map_location="cpu", weights_only=False)
    if isinstance(checkpoint, dict):
        for key in ("params_ema", "params", "state_dict", "net_g"):
            if key in checkpoint and isinstance(checkpoint[key], dict):
                return checkpoint[key]
    return checkpoint


def _unload_span():
    global _model, _loaded_model_key

    import torch

    if _model is not None:
        del _model
        _model = None
        _loaded_model_key = None
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


def load_model(model_name):
    global _model, _loaded_model_key, _device

    import torch
    from span_network import SPAN

    model_name = normalize_model_name(model_name)
    spec = MODEL_SPECS[model_name]
    _device = "cuda" if torch.cuda.is_available() else "cpu"

    if _model is not None and _loaded_model_key == model_name:
        return _model

    _unload_span()

    net = SPAN(
        num_in_ch=3,
        num_out_ch=3,
        feature_channels=spec["feature_channels"],
        upscale=spec["upscale"],
    )
    state = _load_state_dict(_weight_path(model_name))
    net.load_state_dict(state, strict=False)
    net.eval().to(_device)

    _model = net
    _loaded_model_key = model_name
    print("SPAN {} ready on {}.".format(model_name, _device))
    return _model


def _prepare_tensor(img_bgr):
    import torch

    if img_bgr.ndim == 2:
        img_bgr = np.stack([img_bgr] * 3, axis=-1)
    if img_bgr.shape[2] == 4:
        img_bgr = img_bgr[:, :, :3]

    tensor = torch.from_numpy(img_bgr[:, :, ::-1].copy()).float().permute(2, 0, 1).unsqueeze(0) / 255.0
    return tensor.to(_device)


def _tensor_to_bgr(tensor):
    arr = tensor.squeeze(0).permute(1, 2, 0).clamp(0, 1).cpu().numpy()
    return (arr[:, :, ::-1] * 255.0).round().astype(np.uint8)


def _infer_full(model, tensor):
    import torch

    with torch.no_grad():
        if _device == "cuda":
            with torch.autocast("cuda", enabled=False):
                return model(tensor)
        return model(tensor)


def _infer_tiled(model, tensor, tile, overlap=16):
    import torch

    _, _, height, width = tensor.shape
    if tile <= 0 or (height <= tile and width <= tile):
        return _infer_full(model, tensor)

    scale = MODEL_SPECS[_loaded_model_key]["upscale"]
    output = torch.zeros(
        (1, 3, height * scale, width * scale),
        dtype=tensor.dtype,
        device=tensor.device,
    )
    count = torch.zeros_like(output)

    step = max(1, tile - overlap)
    for y in range(0, height, step):
        for x in range(0, width, step):
            y1 = y
            x1 = x
            y2 = min(y + tile, height)
            x2 = min(x + tile, width)
            patch = tensor[:, :, y1:y2, x1:x2]
            with torch.no_grad():
                out_patch = _infer_full(model, patch)
            oy1, ox1 = y1 * scale, x1 * scale
            oy2, ox2 = y2 * scale, x2 * scale
            output[:, :, oy1:oy2, ox1:ox2] += out_patch
            count[:, :, oy1:oy2, ox1:ox2] += 1

    return output / count.clamp(min=1)


def upscale_image(input_path, output_path, model_name=DEFAULT_MODEL, tile=0, unload_other_cb=None):
    import cv2

    if not os.path.isfile(input_path):
        raise FileNotFoundError("Input file not found: {}".format(input_path))

    if unload_other_cb:
        unload_other_cb()

    model_name = normalize_model_name(model_name)
    model = load_model(model_name)
    tile = int(tile or 0)

    img = cv2.imread(input_path, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise RuntimeError("Cannot read image: {}".format(input_path))

    try:
        tensor = _prepare_tensor(img)
        output = _infer_tiled(model, tensor, tile)
        result = _tensor_to_bgr(output)
    except RuntimeError as exc:
        msg = str(exc)
        if "out of memory" in msg.lower():
            raise RuntimeError(
                "Ne khvatilo VRAM. Poprobuyte model SPAN x2 ili vklyuchite tile 256/512."
            ) from exc
        raise

    if img.ndim == 3 and img.shape[2] == 4:
        alpha = cv2.resize(img[:, :, 3], (result.shape[1], result.shape[0]), interpolation=cv2.INTER_LINEAR)
        result = cv2.cvtColor(result, cv2.COLOR_BGR2BGRA)
        result[:, :, 3] = alpha

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir)

    cv2.imwrite(output_path, result)
    height, width = result.shape[:2]
    spec = MODEL_SPECS[model_name]
    return {
        "output_path": output_path,
        "model": model_name,
        "upscale": spec["upscale"],
        "width": width,
        "height": height,
        "tile": tile,
    }
