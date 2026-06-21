# -*- coding: utf-8 -*-
"""RIFE frame interpolation via Practical-RIFE."""

import glob
import os
import shutil
import sys

SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
PRIFE_DIR = os.path.join(SERVER_DIR, "Practical-RIFE")
MODELS_ROOT = os.path.join(SERVER_DIR, "rife_models")

RIFE_VERSIONS = ("v4.25", "v4.9")
VERSION_ALIASES = {
    "v4.6": "v4.25",
}
MAX_FRAMES = 0

_rife_model = None
_rife_loaded_version = None
_rife_device = "cpu"


def _ensure_prife():
    if not os.path.isdir(PRIFE_DIR):
        raise RuntimeError(
            "Practical-RIFE not installed. Run setup.bat (git clone + models)."
        )
    if PRIFE_DIR not in sys.path:
        sys.path.insert(0, PRIFE_DIR)


def normalize_rife_version(version):
    version = (version or "v4.25").strip()
    if version in VERSION_ALIASES:
        version = VERSION_ALIASES[version]
    if version not in RIFE_VERSIONS:
        version = "v4.25"
    return version


def _model_dir(version):
    version = normalize_rife_version(version)
    path = os.path.join(MODELS_ROOT, version)
    if not os.path.isfile(os.path.join(path, "flownet.pkl")):
        raise RuntimeError(
            "RIFE {} weights missing. Run: venv\\Scripts\\python.exe download_rife_models.py".format(
                version
            )
        )
    return path


def _sync_train_log(version):
    src = _model_dir(version)
    dst = os.path.join(PRIFE_DIR, "train_log")
    os.makedirs(dst, exist_ok=True)

    for name in os.listdir(dst):
        if name.endswith(".py") or name.endswith(".pkl"):
            try:
                os.remove(os.path.join(dst, name))
            except OSError:
                pass

    cache_dir = os.path.join(dst, "__pycache__")
    if os.path.isdir(cache_dir):
        shutil.rmtree(cache_dir, ignore_errors=True)

    for name in os.listdir(src):
        if name.startswith("._"):
            continue
        if name.endswith(".pkl") or name.endswith(".py"):
            shutil.copy2(os.path.join(src, name), os.path.join(dst, name))

    _purge_train_log_modules()


def _purge_train_log_modules():
    remove = []
    for name in list(sys.modules.keys()):
        if name == "train_log" or name.startswith("train_log."):
            remove.append(name)
    for name in remove:
        del sys.modules[name]


def _unload_rife():
    global _rife_model, _rife_loaded_version

    import torch

    if _rife_model is not None:
        del _rife_model
        _rife_model = None
        _rife_loaded_version = None
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


def load_rife_model(version):
    global _rife_model, _rife_loaded_version, _rife_device

    version = normalize_rife_version(version)

    import torch

    _ensure_prife()
    _rife_device = "cuda" if torch.cuda.is_available() else "cpu"

    if _rife_model is not None and _rife_loaded_version == version:
        return _rife_model

    _unload_rife()
    _sync_train_log(version)

    torch.set_grad_enabled(False)
    if _rife_device == "cuda":
        torch.backends.cudnn.enabled = True
        torch.backends.cudnn.benchmark = True

    try:
        from train_log.RIFE_HDv3 import Model
    except ImportError:
        from train_log.IFNet_HDv3 import Model

    model = Model()
    if not hasattr(model, "version"):
        model.version = 0
    model.load_model(_model_dir(version), -1)
    model.eval()
    model.device()

    _rife_model = model
    _rife_loaded_version = version
    print("RIFE {} ready on {}.".format(version, _rife_device))
    return _rife_model


def list_input_frames(input_dir):
    patterns = ["*.png", "*.PNG", "*.jpg", "*.jpeg"]
    files = []
    for pattern in patterns:
        files.extend(glob.glob(os.path.join(input_dir, pattern)))
    files = sorted(set(files))

    def sort_key(path):
        base = os.path.splitext(os.path.basename(path))[0]
        try:
            return int(base)
        except ValueError:
            return base

    files.sort(key=sort_key)
    return files


def resolve_multiplier(source_fps, mode, target_fps):
    if mode == "2x":
        return 2
    if mode == "4x":
        return 4
    if mode == "target_fps":
        target = float(target_fps or 60)
        source = float(source_fps or 25)
        if source <= 0:
            source = 25.0
        return max(2, int(round(target / source)))
    return 2


def resolve_scale(width, height):
    if max(width, height) > 1920:
        return 0.5
    return 1.0


def _read_frame(path):
    import cv2

    img = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise RuntimeError("Cannot read frame: {}".format(path))
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    elif img.shape[2] == 4:
        img = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
    return img[:, :, ::-1].copy()


def _write_frame(path, rgb, height, width):
    import cv2

    cv2.imwrite(path, rgb[:, :, ::-1])


def _make_inference(model, i0, i1, count, scale):
    from torch.nn import functional as F

    if model.version >= 3.9:
        out = []
        for i in range(count):
            out.append(model.inference(i0, i1, (i + 1) * 1.0 / (count + 1), scale))
        return out

    middle = model.inference(i0, i1, scale)
    if count == 1:
        return [middle]

    first = _make_inference(model, i0, middle, count // 2, scale)
    second = _make_inference(model, middle, i1, count // 2, scale)
    if count % 2:
        return first + [middle] + second
    return first + second


def interpolate_sequence(
    input_dir,
    output_dir,
    version,
    source_fps,
    mode,
    target_fps,
    unload_biref_cb=None,
):
    import cv2
    import numpy as np
    import torch
    from torch.nn import functional as F

    if unload_biref_cb:
        unload_biref_cb()

    version = normalize_rife_version(version)

    frames = list_input_frames(input_dir)
    if len(frames) < 2:
        raise RuntimeError("Need at least 2 frames, got {}".format(len(frames)))
    if MAX_FRAMES > 0 and len(frames) > MAX_FRAMES:
        raise RuntimeError(
            "Too many frames ({}). Max {}.".format(len(frames), MAX_FRAMES)
        )

    multiplier = resolve_multiplier(source_fps, mode, target_fps)
    if multiplier not in (2, 4, 8):
        if multiplier > 4:
            multiplier = 4
        elif multiplier < 2:
            multiplier = 2

    model = load_rife_model(version)
    device = torch.device(_rife_device)

    first = _read_frame(frames[0])
    height, width = first.shape[:2]
    scale = resolve_scale(width, height)

    tmp = max(128, int(128 / scale))
    ph = ((height - 1) // tmp + 1) * tmp
    pw = ((width - 1) // tmp + 1) * tmp
    padding = (0, pw - width, 0, ph - height)

    os.makedirs(output_dir, exist_ok=True)
    out_index = 0

    def save_rgb(rgb):
        nonlocal out_index
        out_path = os.path.join(output_dir, "{:05d}.png".format(out_index))
        _write_frame(out_path, rgb[:height, :width], height, width)
        out_index += 1

    def to_tensor(frame_rgb):
        tensor = (
            torch.from_numpy(np.transpose(frame_rgb, (2, 0, 1)))
            .to(device, non_blocking=True)
            .unsqueeze(0)
            .float()
            / 255.0
        )
        return F.pad(tensor, padding)

    last = first
    save_rgb(last)

    i1 = to_tensor(last)

    for frame_path in frames[1:]:
        current = _read_frame(frame_path)
        i0 = i1
        i1 = to_tensor(current)

        mids = _make_inference(model, i0, i1, multiplier - 1, scale)
        for mid in mids:
            rgb = (mid[0] * 255.0).byte().cpu().numpy().transpose(1, 2, 0)
            save_rgb(rgb)

        save_rgb(current)
        last = current

    output_fps = float(source_fps or 25) * multiplier
    if mode == "target_fps":
        output_fps = float(target_fps or 60)

    return {
        "input_frames": len(frames),
        "output_frames": out_index,
        "multiplier": multiplier,
        "output_fps": output_fps,
        "version": version,
        "scale": scale,
    }


def models_status():
    status = {}
    for version in RIFE_VERSIONS:
        path = os.path.join(MODELS_ROOT, version, "flownet.pkl")
        status[version] = os.path.isfile(path)
    return status
