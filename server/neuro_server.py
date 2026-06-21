# -*- coding: utf-8 -*-
"""Neural server (BiRefNet, RMBG, RIFE, Real-ESRGAN, SPAN, LaMa). Run: start.bat"""

import torch_compat  # noqa: F401 - patch basicsr vs torchvision before other imports

import os
import sys
import traceback

from flask import Flask, request, jsonify

from image_proc import refine_foreground
from rife_engine import interpolate_sequence, models_status, normalize_rife_version, MAX_FRAMES as RIFE_MAX_FRAMES
from realesrgan_engine import (
    upscale_image as realesrgan_upscale_image,
    models_status as realesrgan_models_status,
    normalize_model_name as normalize_realesrgan_model,
    _unload_realesrgan,
)
from span_engine import (
    upscale_image as span_upscale_image,
    models_status as span_models_status,
    normalize_model_name as normalize_span_model,
    _unload_span,
)
from lama_engine import (
    inpaint_image as lama_inpaint_image,
    models_status as lama_models_status,
    _unload_lama,
)

PORT = 8765
HOST = "127.0.0.1"
SERVER_VERSION = 13

BIREF_MODELS = {
    "general": "ZhengPeng7/BiRefNet",
    "matting": "ZhengPeng7/BiRefNet-matting",
    "portrait": "ZhengPeng7/BiRefNet-portrait",
    "dynamic": "ZhengPeng7/BiRefNet_dynamic",
}

RMBG_MODEL_ID = "briaai/RMBG-2.0"
RESOLUTIONS = {1024, 2048, 2304}

app = Flask(__name__)
_device = "cpu"
_biref_model = None
_biref_loaded_key = None
_rmbg_model = None


def get_hf_token():
    token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN")
    if token:
        return token.strip()

    token_path = os.path.join(os.path.dirname(__file__), "hf_token.local")
    if os.path.isfile(token_path):
        with open(token_path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line and not line.startswith("#"):
                    return line

    return None


def _collect_error_text(exc):
    parts = []
    current = exc
    while current is not None:
        parts.append(str(current))
        current = getattr(current, "__cause__", None) or getattr(current, "__context__", None)
        if current in parts:
            break
    return " ".join(parts)


def format_rmbg_error(exc):
    msg = _collect_error_text(exc)
    lower = msg.lower()

    if not get_hf_token():
        return (
            "RMBG-2.0: ne ukazan token HuggingFace. "
            "Skopiruyte server/hf_token.local.example v hf_token.local "
            "i vstavte token s https://huggingface.co/settings/tokens"
        )

    if (
        "403" in msg
        or "forbidden" in lower
        or "gated" in lower
        or "fine-grained" in lower
        or "cannot access content" in lower
    ):
        return (
            "RMBG-2.0: token ne imeet dostupa k zakrytoy modeli. "
            "1) Primite litsenziyu: https://huggingface.co/briaai/RMBG-2.0 "
            "2) Sozdayte novyy token (Read) s galochkoy "
            "'Access public gated repositories' na https://huggingface.co/settings/tokens "
            "3) Vstavte ego v server/hf_token.local i pereotkroyte panel"
        )

    if "401" in msg or "unauthorized" in lower:
        return (
            "RMBG-2.0: nevernyy token HuggingFace. "
            "Proverte server/hf_token.local"
        )

    if "couldn't connect to 'https://huggingface.co'" in lower:
        return (
            "RMBG-2.0: net svyazi s huggingface.co pri skachivanii modeli. "
            "Proverite internet ili zapustite server/verify_rmbg.py dlya diagnostiki"
        )

    return str(exc)


def check_rmbg_access():
    token = get_hf_token()
    if not token:
        return False, format_rmbg_error(RuntimeError("no token"))

    try:
        from huggingface_hub import hf_hub_download

        hf_hub_download(
            RMBG_MODEL_ID,
            "config.json",
            token=token,
        )
        return True, None
    except Exception as exc:
        return False, format_rmbg_error(exc)


def add_cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.after_request
def after_request(response):
    return add_cors(response)


def get_transform(size):
    from torchvision import transforms

    return transforms.Compose([
        transforms.Resize((size, size)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])


def resolve_biref_size(image, model_key, resolution):
    if model_key == "dynamic":
        w, h = image.size
        long_side = max(w, h)
        size = min(long_side, resolution)
        return max(32, (size // 32) * 32)
    return resolution


def unload_model(model_ref_name):
    global _biref_model, _biref_loaded_key, _rmbg_model

    import torch

    if model_ref_name == "biref" and _biref_model is not None:
        del _biref_model
        _biref_model = None
        _biref_loaded_key = None
    elif model_ref_name == "rmbg" and _rmbg_model is not None:
        del _rmbg_model
        _rmbg_model = None

    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def load_biref_model(model_key):
    global _biref_model, _biref_loaded_key, _device

    import torch
    from transformers import AutoModelForImageSegmentation

    if model_key not in BIREF_MODELS:
        raise ValueError("Unknown model: {}".format(model_key))

    hf_id = BIREF_MODELS[model_key]
    _device = "cuda" if torch.cuda.is_available() else "cpu"

    if _biref_model is not None and _biref_loaded_key == hf_id:
        return _biref_model

    if _rmbg_model is not None:
        unload_model("rmbg")

    try:
        _unload_realesrgan()
    except Exception:
        pass
    try:
        _unload_span()
    except Exception:
        pass
    try:
        _unload_lama()
    except Exception:
        pass

    if _biref_model is not None:
        unload_model("biref")

    print("Loading BiRefNet {} on {}...".format(hf_id, _device))
    _biref_model = AutoModelForImageSegmentation.from_pretrained(
        hf_id,
        trust_remote_code=True,
        torch_dtype=torch.float32,
    )
    _biref_model.eval().to(_device).float()
    _biref_loaded_key = hf_id
    print("BiRefNet ready: {}".format(hf_id))
    return _biref_model


def load_rmbg_model():
    global _rmbg_model, _device

    import torch
    from transformers import AutoModelForImageSegmentation

    _device = "cuda" if torch.cuda.is_available() else "cpu"

    if _rmbg_model is not None:
        return _rmbg_model

    if _biref_model is not None:
        unload_model("biref")

    try:
        _unload_realesrgan()
    except Exception:
        pass
    try:
        _unload_span()
    except Exception:
        pass
    try:
        _unload_lama()
    except Exception:
        pass

    token = get_hf_token()
    kwargs = {"trust_remote_code": True, "torch_dtype": torch.float32}
    if token:
        kwargs["token"] = token

    ok, access_error = check_rmbg_access()
    if not ok:
        raise RuntimeError(access_error)

    print("Loading RMBG-2.0 on {}...".format(_device))
    try:
        _rmbg_model = AutoModelForImageSegmentation.from_pretrained(
            RMBG_MODEL_ID, **kwargs
        )
    except Exception as exc:
        raise RuntimeError(format_rmbg_error(exc)) from exc

    _rmbg_model.eval().to(_device).float()
    print("RMBG-2.0 ready.")
    return _rmbg_model


def run_inference(model, image, infer_size):
    import torch
    from torchvision import transforms

    transform = get_transform(infer_size)
    original_size = image.size
    tensor = transform(image).unsqueeze(0).to(device=_device, dtype=torch.float32)

    with torch.no_grad():
        if _device == "cuda":
            with torch.autocast("cuda", enabled=False):
                preds = model(tensor)
        else:
            preds = model(tensor)
        if isinstance(preds, (list, tuple)):
            mask = preds[-1].sigmoid()
        else:
            mask = preds.sigmoid()

    mask = mask[0, 0].float().cpu()
    mask = transforms.Resize(original_size[::-1])(mask.unsqueeze(0)).squeeze(0)
    return transforms.ToPILImage()(mask)


def compose_rgba(image, mask_pil, refine):
    import numpy as np
    from PIL import Image

    if refine:
        refine_device = "cuda" if _device == "cuda" else "cpu"
        rgba = refine_foreground(image, mask_pil, device=refine_device)
        rgba.putalpha(mask_pil)
    else:
        arr = np.array(mask_pil)
        if arr.dtype == np.float32 or arr.max() <= 1.0:
            alpha = (arr * 255).clip(0, 255).astype(np.uint8)
        else:
            alpha = arr.astype(np.uint8)
        if alpha.ndim == 3:
            alpha = alpha[:, :, 0]
        rgba = image.convert("RGBA")
        rgba.putalpha(Image.fromarray(alpha))

    return rgba


def remove_background_biref(input_path, output_path, model_key, resolution, refine):
    from PIL import Image

    if model_key not in BIREF_MODELS:
        model_key = "general"
    if resolution not in RESOLUTIONS:
        resolution = 1024

    model = load_biref_model(model_key)

    if not os.path.isfile(input_path):
        raise FileNotFoundError("Input file not found: {}".format(input_path))

    image = Image.open(input_path).convert("RGB")
    infer_size = resolve_biref_size(image, model_key, resolution)
    mask_pil = run_inference(model, image, infer_size)
    rgba = compose_rgba(image, mask_pil, refine)

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir)

    rgba.save(output_path, format="PNG")
    return output_path


def remove_background_rmbg(input_path, output_path, resolution, refine):
    from PIL import Image

    if resolution not in RESOLUTIONS:
        resolution = 1024

    model = load_rmbg_model()

    if not os.path.isfile(input_path):
        raise FileNotFoundError("Input file not found: {}".format(input_path))

    image = Image.open(input_path).convert("RGB")
    mask_pil = run_inference(model, image, resolution)
    rgba = compose_rgba(image, mask_pil, refine)

    out_dir = os.path.dirname(output_path)
    if out_dir and not os.path.isdir(out_dir):
        os.makedirs(out_dir)

    rgba.save(output_path, format="PNG")
    return output_path


@app.route("/health", methods=["GET", "OPTIONS"])
def health():
    if request.method == "OPTIONS":
        return "", 204

    return jsonify({
        "ok": True,
        "version": SERVER_VERSION,
        "device": _device,
        "biref_loaded": _biref_loaded_key,
        "rmbg_loaded": _rmbg_model is not None,
        "rmbg_token": bool(get_hf_token()),
        "rife_models": models_status(),
        "rife_max_frames": RIFE_MAX_FRAMES,
        "realesrgan_models": realesrgan_models_status(),
        "span_models": span_models_status(),
        "lama_models": lama_models_status(),
        "biref_models": list(BIREF_MODELS.keys()),
    })


@app.errorhandler(404)
def not_found(_exc):
    return jsonify({"ok": False, "error": "Unknown route"}), 404


@app.errorhandler(405)
def method_not_allowed(_exc):
    return jsonify({"ok": False, "error": "Method not allowed"}), 405


@app.route("/remove-bg", methods=["POST", "OPTIONS"])
def remove_bg_biref():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_path = data.get("input_path", "").strip()
        output_path = data.get("output_path", "").strip()
        model_key = data.get("model", "general").strip()
        resolution = int(data.get("resolution", 1024))
        refine = bool(data.get("refine", True))

        if not input_path or not output_path:
            return jsonify({"ok": False, "error": "input_path and output_path required"}), 400

        result_path = remove_background_biref(
            input_path, output_path, model_key, resolution, refine
        )
        return jsonify({
            "ok": True,
            "output_path": result_path,
            "engine": "biref",
            "model": model_key,
            "resolution": resolution,
            "refine": refine,
        })

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/rmbg/remove-bg", methods=["POST", "OPTIONS"])
def remove_bg_rmbg():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_path = data.get("input_path", "").strip()
        output_path = data.get("output_path", "").strip()
        resolution = int(data.get("resolution", 1024))
        refine = bool(data.get("refine", True))

        if not input_path or not output_path:
            return jsonify({"ok": False, "error": "input_path and output_path required"}), 400

        result_path = remove_background_rmbg(
            input_path, output_path, resolution, refine
        )
        return jsonify({
            "ok": True,
            "output_path": result_path,
            "engine": "rmbg",
            "resolution": resolution,
            "refine": refine,
        })

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


def _unload_all_neural():
    unload_model("biref")
    unload_model("rmbg")
    try:
        from rife_engine import _unload_rife
        _unload_rife()
    except Exception:
        pass
    try:
        _unload_realesrgan()
    except Exception:
        pass
    try:
        _unload_span()
    except Exception:
        pass
    try:
        _unload_lama()
    except Exception:
        pass


@app.route("/rife/interpolate", methods=["POST", "OPTIONS"])
def rife_interpolate():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_dir = data.get("input_dir", "").strip()
        output_dir = data.get("output_dir", "").strip()
        version = normalize_rife_version(data.get("version", "v4.25"))
        source_fps = float(data.get("source_fps", 25))
        mode = data.get("mode", "2x").strip()
        target_fps = float(data.get("target_fps", 60))

        if not input_dir or not output_dir:
            return jsonify({"ok": False, "error": "input_dir and output_dir required"}), 400

        result = interpolate_sequence(
            input_dir,
            output_dir,
            version,
            source_fps,
            mode,
            target_fps,
            unload_biref_cb=_unload_all_neural,
        )
        return jsonify({"ok": True, **result})

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/realesrgan/upscale", methods=["POST", "OPTIONS"])
def realesrgan_upscale():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_path = data.get("input_path", "").strip()
        output_path = data.get("output_path", "").strip()
        model_name = normalize_realesrgan_model(data.get("model", "RealESRGAN_x4plus"))
        outscale = float(data.get("outscale", 4))
        tile = int(data.get("tile", 0))
        face_enhance = bool(data.get("face_enhance", False))
        denoise_strength = float(data.get("denoise_strength", 0.5))

        if not input_path or not output_path:
            return jsonify({"ok": False, "error": "input_path and output_path required"}), 400

        result = realesrgan_upscale_image(
            input_path,
            output_path,
            model_name=model_name,
            outscale=outscale,
            tile=tile,
            face_enhance=face_enhance,
            denoise_strength=denoise_strength,
            unload_other_cb=_unload_all_neural,
        )
        return jsonify({"ok": True, **result})

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/span/upscale", methods=["POST", "OPTIONS"])
def span_upscale():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_path = data.get("input_path", "").strip()
        output_path = data.get("output_path", "").strip()
        model_name = normalize_span_model(data.get("model", "spanx4_ch48"))
        tile = int(data.get("tile", 0))

        if not input_path or not output_path:
            return jsonify({"ok": False, "error": "input_path and output_path required"}), 400

        result = span_upscale_image(
            input_path,
            output_path,
            model_name=model_name,
            tile=tile,
            unload_other_cb=_unload_all_neural,
        )
        return jsonify({"ok": True, **result})

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/lama/inpaint", methods=["POST", "OPTIONS"])
def lama_inpaint():
    if request.method == "OPTIONS":
        return "", 204

    try:
        data = request.get_json(silent=True) or {}
        input_path = data.get("input_path", "").strip()
        output_path = data.get("output_path", "").strip()
        mask_path = data.get("mask_path", "").strip()
        invert_mask = bool(data.get("invert_mask", False))
        mask_mode = data.get("mask_mode", "").strip() or None

        if not input_path or not output_path or not mask_path:
            return jsonify({
                "ok": False,
                "error": "input_path, mask_path and output_path required",
            }), 400

        result = lama_inpaint_image(
            input_path,
            output_path,
            mask_path,
            invert_mask=invert_mask,
            mask_mode=mask_mode,
            unload_other_cb=_unload_all_neural,
        )
        return jsonify({"ok": True, **result})

    except Exception as exc:
        traceback.print_exc()
        return jsonify({"ok": False, "error": str(exc)}), 500


if __name__ == "__main__":
    import threading

    print("Anik Helper neural server http://{}:{}".format(HOST, PORT))

    def warm_up():
        try:
            load_biref_model("general")
        except Exception as exc:
            print("Failed to load BiRefNet:", exc, file=sys.stderr)
            print("Run setup.bat to install dependencies.", file=sys.stderr)

    threading.Thread(target=warm_up, daemon=True).start()
    app.run(host=HOST, port=PORT, threaded=True)
