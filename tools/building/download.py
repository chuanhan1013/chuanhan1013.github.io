"""Fetches the Poly Haven models and materials (CC0) that sets.py mentions by name into the work folder."""
import concurrent.futures as cf, json, os, re, urllib.request
from paths import WORK
HERE = os.path.dirname(os.path.abspath(__file__)); PH = os.path.join(WORK, 'ph', '')
def get(url):
    for i in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'}), timeout=60).read()
        except OSError as e: error = e
    raise error
def save(url, path):
    if os.path.exists(path): return
    assert '..' not in path; os.makedirs(os.path.dirname(path), exist_ok=True); data = get(url); open(path, 'wb').write(data)
def model(name):
    g = json.loads(get('https://api.polyhaven.com/files/' + name))['gltf']['1k']['gltf']
    for k, v in g['include'].items(): save(v['url'], f'{PH}m/{name}/{k}')
    save(g['url'], f'{PH}m/{name}/{name}.gltf')
def material(name):
    f = json.loads(get('https://api.polyhaven.com/files/' + name))
    for kind, keys in (('diff', ('Diffuse', 'diffuse', 'diff', 'Color')), ('nor', ('nor_gl',)), ('rough', ('Rough', 'rough')), ('disp', ('Displacement', 'disp'))):
        k = next((x for x in keys if x in f), None)
        if k: r = f[k]['1k']; r = r.get('jpg') or r['png']; save(r['url'], f"{PH}t/{name}_{kind}.{r['url'].split('.')[-1]}")
used = set(re.findall(r"'([A-Za-z0-9_]+)'", ''.join(open(os.path.join(HERE, f)).read() for f in ('sets.py', 'tex.py', 'assemble.py'))))
models, materials = (used & set(json.loads(get(f'https://api.polyhaven.com/assets?type={t}'))) for t in ('models', 'textures'))
with cf.ThreadPoolExecutor(8) as pool:
    list(pool.map(lambda job: job[0](job[1]), [(model, n) for n in models] + [(material, n) for n in materials]))
print(len(models), 'models,', len(materials), 'materials')
