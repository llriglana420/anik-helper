# -*- coding: utf-8 -*-
"""Torchvision / basicsr compatibility. Import before realesrgan or basicsr."""

import sys
import types


def apply_torchvision_compat():
    try:
        import torchvision.transforms.functional_tensor  # noqa: F401
    except ImportError:
        import torchvision.transforms.functional as functional

        mod = types.ModuleType("torchvision.transforms.functional_tensor")
        mod.rgb_to_grayscale = functional.rgb_to_grayscale
        sys.modules["torchvision.transforms.functional_tensor"] = mod


apply_torchvision_compat()
