import sys
from PIL import Image, ImageDraw
out = sys.argv[1]
def draw(size, pad=0.0, corner=True):
    S = size*4
    im = Image.new('RGBA', (S,S), (0,0,0,0))
    d = ImageDraw.Draw(im)
    bg = (13,15,20,255)
    if corner: d.rounded_rectangle([0,0,S-1,S-1], radius=int(S*0.22), fill=bg)
    else: d.rectangle([0,0,S,S], fill=bg)
    c = S/2; scale = (1-2*pad)
    r = S*0.293*scale; w = int(S*0.07*scale)
    d.ellipse([c-r,c-r,c+r,c+r], outline=(34,40,54,255), width=w)
    d.arc([c-r,c-r,c+r,c+r], start=-90, end=160, fill=(59,130,246,255), width=w)
    ri = S*0.09*scale
    d.ellipse([c-ri,c-ri,c+ri,c+ri], fill=(96,165,250,255))
    return im.resize((size,size), Image.LANCZOS)
draw(192).save(f'{out}/pwa-192.png')
draw(512).save(f'{out}/pwa-512.png')
draw(512, pad=0.12, corner=False).save(f'{out}/pwa-maskable-512.png')
draw(180, corner=False).convert('RGB').save(f'{out}/apple-touch-icon.png')
