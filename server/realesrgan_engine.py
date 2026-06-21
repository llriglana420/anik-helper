# -*- coding: utf-8 -*-
"""Real-ESRGAN image upscaling."""

import os
import sys

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
REALESRGAN_DIR = os.path.join(SERVER_DIR, "Real-ESRGAN")
MODELS_ROOT = os.path.join(SERVER_DIR, "realesrgan_models")

MODEL_SPECS = {
    "RealESRGAN_x4plus": {
        "label": "General x4",
        "netscale": 4,
        "arch": "rrdb",
        "rrdb_blocks": 23,
        "files": {
            "RealESRGAN_x4plus.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth",
        },
    },
    "RealESRGAN_x4plus_anime_6B": {
        "label": "Anime x4",
        "netscale": 4,
        "arch": "rrdb",
        "rrdb_blocks": 6,
        "files": {
            "RealESRGAN_x4plus_anime_6B.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth",
        },
    },
    "RealESRGAN_x2plus": {
        "label": "General x2",
        "netscale": 2,
        "arch": "rrdb",
        "rrdb_blocks": 23,
        "files": {
            "RealESRGAN_x2plus.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.1/RealESRGAN_x2plus.pth",
        },
    },
    "realesr-animevideov3": {
        "label": "Anime video x4",
        "netscale": 4,
        "arch": "srvgg",
        "srvgg_conv": 16,
        "files": {
            "realesr-animevideov3.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-animevideov3.pth",
        },
    },
    "realesr-general-x4v3": {
        "label": "General x4 (fast)",
        "netscale": 4,
        "arch": "srvgg",
        "srvgg_conv": 32,
        "files": {
            "realesr-general-x4v3.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth",
            "realesr-general-wdn-x4v3.pth": "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-wdn-x4v3.pth",
        },
    },
}

DEFAULT_MODEL = "RealESRGAN_x4plus"
VALID_OUTSCALES = (2, 3, 4)

_upsampler = None
_face_enhancer = None
_loaded_model_key = None
_loaded_tile = None
_loaded_denoise = None
_device = "cpu"


def _apply_compat_patches():
    from torch_compat import apply_torchvision_compat

    apply_torchvision_compat()


def _ensure_realesrgan():
    if not os.path.isdir(REALESRGAN_DIR):
        raise RuntimeError(
            "Real-ESRGAN ne ustanovlen. Zapustite setup.bat ili server\\install_realesrgan.ps1"
        )

    _apply_compat_patches()

    if REALESRGAN_DIR not in sys.path:
        sys.path.insert(0, REALESRGAN_DIR)

    try:
        import realesrgan  # noqa: F401
    except ImportError as exc:
        raise RuntimeError(
            "Paket realesrgan ne ustanovlen v venv. "
            "Zakroyte panel AE (osvobodite port 8765) i zapustite setup.bat"
        ) from exc


def normalize_model_name(name):
    name = (name or DEFAULT_MODEL).strip()
    if name not in MODEL_SPECS:
        return DEFAULT_MODEL
    return name


def normalize_outscale(value):
    try:
        scale = float(value)
    except (TypeError, ValueError):
        scale = 4.0
    if scale < 2:
        return 2.0
    if scale > 4:
        return 4.0
    return scale


def models_status():
    status = {}
    for name, spec in MODEL_SPECS.items():
        ok = True
        for filename in spec["files"]:
            if not os.path.isfile(os.path.join(MODELS_ROOT, filename)):
                ok = False
                break
        status[name] = ok
    return status


def _weight_paths(model_name):
    spec = MODEL_SPECS[model_name]
    missing = []
    paths = {}
    for filename in spec["files"]:
        path = os.path.join(MODELS_ROOT, filename)
        if not os.path.isfile(path):
            missing.append(filename)
        paths[filename] = path
    if missing:
        raise RuntimeError(
            "Real-ESRGAN weights missing ({}): {}. Run: venv\\Scripts\\python.exe download_realesrgan_models.py".format(
                model_name, ", ".join(missing)
            )
        )
    return paths


def _build_arch(model_name):
    spec = MODEL_SPECS[model_name]
    if spec["arch"] == "rrdb":
        from basicsr.archs.rrdbnet_arch import RRDBNet

        return RRDBNet(
            num_in_ch=3,
            num_out_ch=3,
            num_feat=64,
            num_block=spec["rrdb_blocks"],
            num_grow_ch=32,
            scale=spec["netscale"],
        )
    from realesrgan.archs.srvgg_arch import SRVGGNetCompact

    return SRVGGNetCompact(
        num_in_ch=3,
        num_out_ch=3,
        num_feat=64,
        num_conv=spec["srvgg_conv"],
        upscale=spec["netscale"],
        act_type="prelu",
    )


def _model_path_arg(model_name, denoise_strength):
    paths = _weight_paths(model_name)
    if model_name == "realesr-general-x4v3" and denoise_strength != 1:
        return [
            paths["realesr-general-x4v3.pth"],
            paths["realesr-general-wdn-x4v3.pth"],
        ]
    primary = list(paths.values())[0]
    return primary


def _dni_weight(model_name, denoise_strength):
    if model_name == "realesr-general-x4v3" and denoise_strength != 1:
        return [denoise_strength, 1 - denoise_strength]
    return None


def _unload_realesrgan():
    global _upsampler, _face_enhancer, _loaded_model_key, _loaded_tile, _loaded_denoise

    import torch

    if _upsampler is not None:
        del _upsampler
        _upsampler = None
    if _face_enhancer is not None:
        del _face_enhancer
        _face_enhancer = None
    _loaded_model_key = None
    _loaded_tile = None
    _loaded_denoise = None
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def load_upsampler(model_name, tile=0, denoise_strength=0.5, face_enhance=False, outscale=4):
    global _upsampler, _face_enhancer, _loaded_model_key, _loaded_tile, _loaded_denoise, _device

    import torch
    from realesrgan import RealESRGANer

    _ensure_realesrgan()
    model_name = normalize_model_name(model_name)
    tile = int(tile or 0)
    denoise_strength = float(denoise_strength if denoise_strength is not None else 0.5)
    outscale = normalize_outscale(outscale)

    _device = "cuda" if torch.cuda.is_available() else "cpu"

    if (
        _upsampler is not None
        and _loaded_model_key == model_name
        and _loaded_tile == tile
        and _loaded_denoise == round(denoise_strength, 3)
        and (face_enhance == (_face_enhancer is not None))
    ):
        return _upsampler, _face_enhancer

    _unload_realesrgan()

    spec = MODEL_SPECS[model_name]
    model = _build_arch(model_name)
    model_path = _model_path_arg(model_name, denoise_strength)
    dni_weight = _dni_weight(model_name, denoise_strength)

    upsampler = RealESRGANer(
        scale=spec["netscale"],
        model_path=model_path,
        dni_weight=dni_weight,
        model=model,
        tile=tile,
        tile_pad=10,
        pre_pad=0,
        half=_device == "cuda",
        gpu_id=0 if _device == "cuda" else None,
    )

    face = None
    if face_enhance:
        from gfpgan import GFPGANer

        face = GFPGANer(
            model_path="https://github.com/TencentARC/GFPGAN/releases/download/v1.3.0/GFPGANv1.3.pth",
            upscale=outscale,
            arch="clean",
            channel_multiplier=2,
            bg_upsampler=upsampler,
        )

    _upsampler = upsampler
    _face_enhancer = face
    _loaded_model_key = model_name
    _loaded_tile = tile
    _loaded_denoise = round(denoise_strength, 3)
    print("Real-ESRGAN {} ready on {}.".format(model_name, _device))
    return _upsampler, _face_enhancer


def upscale_image(
    input_path,
    output_path,
    model_name=DEFAULT_MODEL,
    outscale=4,
    tile=0,
    face_enhance=False,
    denoise_strength=0.5,
    unload_other_cb=None,
):
    import cv2

    if not os.path.isfile(input_path):
        raise FileNotFoundError("Input file not found: {}".format(input_path))

    if unload_other_cb:
        unload_other_cb()

    model_name = normalize_model_name(model_name)
    outscale = normalize_outscale(outscale)
    upsampler, face_enhancer = load_upsampler(
        model_name,
        tile=tile,
        denoise_strength=denoise_strength,
        face_enhance=face_enhance,
        outscale=outscale,
    )

    img = cv2.imread(input_path, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise RuntimeError("Cannot read image: {}".format(input_path))

    try:
        if face_enhancer is not None:
            _, _, output = face_enhancer.enhance(
                img, has_aligned=False, only_center_face=False, paste_back=True
            )
        else:
            output, _ = upsampler.enhance(img, outscale=outscale)
    except RuntimeError as exc:
        msg = str(exc)
        if "CUDA out of memory" in msg or "out of memory" in msg.lower():
            raise RuntimeError(
                "Ne khvatilo VRAM. Poprobuyte menshee razreshenie ili vklyuchite tile 256/512 v paneli."
            ) from exc
        raise

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir)

    cv2.imwrite(output_path, output)
    height, width = output.shape[:2]
    return {
        "output_path": output_path,
        "model": model_name,
        "outscale": outscale,
        "width": width,
        "height": height,
        "face_enhance": bool(face_enhance),
        "tile": int(tile or 0),
    }
