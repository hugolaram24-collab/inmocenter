"""Convierte las tablas de Hacienda (extraídas del BOE) al formato de public/data/vehiculos."""
import json, re, sys, unicodedata, os
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src)); t = d['tablas']
def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
FUEL = {'Elc.': 'Elc', 'g': 'G'}
def clean(r, cvf):
    name = re.sub(r'\s*\.$', '', r[0]).strip()
    flag = None if cvf is None else (1 if cvf > 15 else 0)
    return [name, r[1], r[2], r[3], FUEL.get(r[4], r[4]), r[5], r[6], r[7], flag]
def euro(s): return int(s.replace('.', '').strip())
def limit(label):
    if 'superior' in label: return None
    m = re.findall(r'(\d[\d.]*(?:,\d+)?)\s*(?:kW|c\.c\.)', label)
    return float(m[-1].replace('.', '').replace(',', '.'))
os.makedirs(out, exist_ok=True)
index = {'fuente': 'Orden HAC/1394/2026, de 17 de diciembre (BOE-A-2026-27418), precios medios de venta 2027'}
for sec, pre in (('turismos', 't'), ('autocaravanas', 'a')):
    lst = []
    for brand, rows in sorted(d[sec].items()):
        cv = d['cvf'][f'{sec}:{brand}']
        data = [clean(r, c) for r, c in zip(rows, cv)]
        fn = f'{pre}-{slug(brand)}.json'
        json.dump(data, open(f'{out}/{fn}', 'w'), ensure_ascii=False, separators=(',', ':'))
        lst.append([brand, fn, len(data)])
    index[sec] = lst
index['motos'] = {
    'combustion_cc': [[limit(a), euro(b)] for a, b in t['t203']],
    'quads_cc': [[limit(a), euro(b)] for a, b in t['t204']],
    'buggys_cc': [[limit(a), euro(b)] for a, b in t['t205']],
    'electricas_kw': [[limit(a), euro(b)] for a, b in t['t202']],
}
index['depreciacion'] = {'general': [int(b) for a, b in t['t214']], 'vivienda': [int(b) for a, b in t['t215']]}
json.dump(index, open(f'{out}/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('turismos', sum(x[2] for x in index['turismos']), 'autocaravanas', sum(x[2] for x in index['autocaravanas']))
print(json.dumps(index['motos'])); print(index['depreciacion'])
