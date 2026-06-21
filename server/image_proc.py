# Foreground refinement (from BiRefNet image_proc.py, inference-only subset)

import numpy as np
import cv2
import torch
from PIL import Image
from torchvision import transforms


def mean_blur(x, kernel_size):
    if kernel_size % 2 == 0:
        pad_l = kernel_size // 2 - 1
        pad_r = kernel_size // 2
        pad_t = kernel_size // 2 - 1
        pad_b = kernel_size // 2
    else:
        pad_l = pad_r = pad_t = pad_b = kernel_size // 2

    x_padded = torch.nn.functional.pad(
        x, (pad_l, pad_r, pad_t, pad_b), mode="replicate"
    )
    return torch.nn.functional.avg_pool2d(
        x_padded, kernel_size=(kernel_size, kernel_size), stride=1, count_include_pad=False
    )


def FB_blur_fusion_foreground_estimator_cpu(image, FG, B, alpha, r=90):
    if isinstance(image, Image.Image):
        image = np.array(image) / 255.0
    blurred_alpha = cv2.blur(alpha, (r, r))[:, :, None]
    blurred_FGA = cv2.blur(FG * alpha, (r, r))
    blurred_FG = blurred_FGA / (blurred_alpha + 1e-5)
    blurred_B1A = cv2.blur(B * (1 - alpha), (r, r))
    blurred_B = blurred_B1A / ((1 - blurred_alpha) + 1e-5)
    FG = blurred_FG + alpha * (image - alpha * blurred_FG - (1 - alpha) * blurred_B)
    return np.clip(FG, 0, 1), blurred_B


def FB_blur_fusion_foreground_estimator_cpu_2(image, alpha, r=90):
    alpha = alpha[:, :, None]
    FG, blur_B = FB_blur_fusion_foreground_estimator_cpu(image, image, image, alpha, r)
    return FB_blur_fusion_foreground_estimator_cpu(image, FG, blur_B, alpha, r=6)[0]


def FB_blur_fusion_foreground_estimator_gpu(image, FG, B, alpha, r=90):
    as_dtype = lambda x, dtype: x.to(dtype) if x.dtype != dtype else x
    input_dtype = image.dtype
    image = as_dtype(image, torch.float32)
    FG = as_dtype(FG, torch.float32)
    B = as_dtype(B, torch.float32)
    alpha = as_dtype(alpha, torch.float32)

    blurred_alpha = mean_blur(alpha, kernel_size=r)
    blurred_FGA = mean_blur(FG * alpha, kernel_size=r)
    blurred_FG = blurred_FGA / (blurred_alpha + 1e-5)
    blurred_B1A = mean_blur(B * (1 - alpha), kernel_size=r)
    blurred_B = blurred_B1A / ((1 - blurred_alpha) + 1e-5)
    FG_output = blurred_FG + alpha * (image - alpha * blurred_FG - (1 - alpha) * blurred_B)
    return torch.clamp(FG_output, 0, 1), blurred_B


def FB_blur_fusion_foreground_estimator_gpu_2(image, alpha, r=90):
    FG, blur_B = FB_blur_fusion_foreground_estimator_gpu(image, image, image, alpha, r)
    return FB_blur_fusion_foreground_estimator_gpu(image, FG, blur_B, alpha, r=6)[0]


def refine_foreground(image, mask, r=90, device="cpu"):
    if mask.size != image.size:
        mask = mask.resize(image.size)

    use_cuda = device == "cuda" and torch.cuda.is_available()

    if use_cuda:
        image_t = transforms.functional.to_tensor(image).float().cuda()
        mask_t = transforms.functional.to_tensor(mask).float().cuda()
        image_t = image_t.unsqueeze(0)
        mask_t = mask_t.unsqueeze(0)
        estimated = FB_blur_fusion_foreground_estimator_gpu_2(image_t, mask_t, r=r)
        estimated = estimated.squeeze()
        estimated = (estimated.mul(255.0)).to(torch.uint8)
        estimated = estimated.permute(1, 2, 0).contiguous().cpu().numpy().astype(np.uint8)
    else:
        image_np = np.array(image, dtype=np.float32) / 255.0
        mask_np = np.array(mask, dtype=np.float32) / 255.0
        estimated = FB_blur_fusion_foreground_estimator_cpu_2(image_np, mask_np, r=r)
        estimated = (estimated * 255.0).astype(np.uint8)

    return Image.fromarray(np.ascontiguousarray(estimated))
