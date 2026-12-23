# 示範店家照片：把 ChatGPT 生的 3×2 拼圖切成 6 張 加上「示範」小標
# python3 art/demo-photos/cut.py art/demo-photos/<類別>.jpg <類別>  → public/demo/photos/<類別>-1..6.webp
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

src, cat = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(int)
white = a.min(axis=2) > 235

def cells(mask_mean, size):
    # 找出整排都是白色的間隔 切出中間的格子
    gap = mask_mean > 0.97
    out, start, i = [], 0, 0
    while i < size:
        if gap[i]:
            j = i
            while j < size and gap[j]: j += 1
            if i - start > 50: out.append((start, i))
            start = j; i = j
        else: i += 1
    if size - start > 50: out.append((start, size))
    return out

xs = cells(white.mean(axis=0), im.width)
ys = cells(white.mean(axis=1), im.height)
assert len(xs) == 3 and len(ys) == 2, (xs, ys)
font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 26, index=3)  # 繁中
n = 0
for y0, y1 in ys:
    for x0, x1 in xs:
        n += 1
        c = im.crop((x0, y0, x1, y1))
        # 裁成 4:3（取中間）輸出 640×480
        w, h = c.size
        th = round(w * 3 / 4)
        if th <= h: c = c.crop((0, (h - th) // 2, w, (h - th) // 2 + th))
        else:
            tw = round(h * 4 / 3); c = c.crop(((w - tw) // 2, 0, (w - tw) // 2 + tw, h))
        c = c.resize((640, 480), Image.LANCZOS)
        d = ImageDraw.Draw(c, 'RGBA')
        # 標籤放在卡片方形縮圖（左右各裁 80px）和詳情頁寬圖（上下各裁 60px）都看得到的位置
        d.rounded_rectangle((94, 72, 176, 112), radius=12, fill=(66, 41, 28, 200))
        d.text((135, 92), '示範', font=font, fill=(255, 255, 255, 255), anchor='mm')
        c.save(f'public/demo/photos/{cat}-{n}.webp', 'WEBP', quality=80, method=6)
print(cat, n)
