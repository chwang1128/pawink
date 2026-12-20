# 店員人偶換圍裙顏色：用 Lab 色彩找出圍裙（金黃色 b>40）只留圍裙那幾塊 換色相 保留明暗
# python3 art/npc/recolor.py  → public/pet/npc/clerk_<姿勢>_<類別>.webp
from PIL import Image
import numpy as np, colorsys
from scipy import ndimage as ndi
from skimage import color as skc

CROP = (76, 35, 596, 727)  # 和 clerk_<姿勢>.webp 一樣的裁切 腳底對齊
H_OUT = 240
POSES = ['idle', 'wave', 'guide', 'pat']
# 類別 → 圍裙色相（度）與飽和度倍率：都和地圖的米色底明顯不同
COLORS = {'boarding': (8, 1.15), 'vet': (162, 1.0), 'grooming': (205, 1.05), 'dining': (330, 0.95)}

def load(p): return np.array(Image.open(p).convert('RGBA')).astype(np.float32) / 255
sheet = load('art/npc/petshop-clerk-3x1.png')
cells = [sheet[:, i * 600:(i + 1) * 600] for i in range(3)] + [load('art/npc/petshop-clerk-04.png')]

def apron_mask(c):
    lab = skc.rgb2lab(c[..., :3]); L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    m = (c[..., 3] > 0.3) & (B > 40) & (L > 45) & (A > 10) & (A < 32)
    l, n = ndi.label(m)
    keep = np.zeros_like(m)
    for i in range(1, n + 1):
        part = l == i
        if part.sum() < 1000: continue
        cy, _ = ndi.center_of_mass(part)
        if 380 < cy < 650: keep |= part  # 圍裙本體與背帶（不含鞋底和手）
    # 邊緣抗鋸齒的半透明混色像素也一起換 不然換色後會留一圈金邊
    ring = ndi.binary_dilation(keep, iterations=2) & ~keep & (B > 22) & (c[..., 3] > 0.05)
    return keep | ring

def recolor(c, mask, hue, sat_mul):
    out = c.copy()
    rgb = c[..., :3][mask]
    hsv = np.array([colorsys.rgb_to_hsv(*px) for px in rgb])
    hsv[:, 0] = hue / 360
    hsv[:, 1] = np.clip(hsv[:, 1] * sat_mul, 0, 1)
    out[..., :3][mask] = np.array([colorsys.hsv_to_rgb(*px) for px in hsv])
    return out

def save(arr, path):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), 'RGBA').crop(CROP)
    w = round(im.width * H_OUT / im.height)
    im.resize((w, H_OUT), Image.LANCZOS).save(path, 'WEBP', quality=88, method=6)

for pose, c in zip(POSES, cells):
    m = apron_mask(c)
    for cat, (hue, sm) in COLORS.items():
        save(recolor(c, m, hue, sm), f'public/pet/npc/clerk_{pose}_{cat}.webp')
print('ok')
