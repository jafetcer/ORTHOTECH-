import json, os
from multiprocessing import Pool
from PIL import Image

M = json.load(open('/home/ubuntu/catalog/images_final_map.json'))
os.makedirs('/home/ubuntu/catalog/images_web/webp', exist_ok=True)
os.makedirs('/home/ubuntu/catalog/images_web/jpg', exist_ok=True)
keys = sorted({v['key'] for v in M.values()})

def work(k):
    im = Image.open(f'/home/ubuntu/catalog/images_final/{k}.png')
    s = min(280 / im.width, 180 / im.height, 1.0)
    if s < 1:
        im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    im.save(f'/home/ubuntu/catalog/images_web/webp/{k}.webp', 'WEBP', quality=74, method=3)
    bg = Image.new('RGB', im.size, (255, 255, 255)); bg.paste(im, (0, 0), im)
    bg.save(f'/home/ubuntu/catalog/images_web/jpg/{k}.jpg', quality=80, optimize=True)
    return k

if __name__ == '__main__':
    with Pool(8) as p:
        for i, _ in enumerate(p.imap_unordered(work, keys, chunksize=16)):
            if i % 300 == 0:
                print(i, flush=True)
    for d in ('webp', 'jpg'):
        t = sum(os.path.getsize(f'/home/ubuntu/catalog/images_web/{d}/{f}') for f in os.listdir(f'/home/ubuntu/catalog/images_web/{d}'))
        print(d, len(os.listdir(f'/home/ubuntu/catalog/images_web/{d}')), round(t / 1e6, 2), 'MB')
    json.dump({c: v['key'] for c, v in M.items()}, open('/home/ubuntu/catalog/images_key.json', 'w'))
