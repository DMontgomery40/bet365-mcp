# Regenerates src/jurisdiction/data.ts from docs/research/jurisdictions.json (the legal research).
# Usage: python3 scripts/gen-jurisdictions.py
import json, re
d = json.load(open('docs/research/jurisdictions.json'))
KEY = {'viewOdds': 'view_odds', 'viewAccount': 'view_account', 'placePreMatch': 'place_pre_match', 'placeInPlay': 'place_in_play', 'cashOut': 'cash_out', 'promotions': 'promotions'}
CUR = {'GB': 'GBP', 'GB-NIR': 'GBP', 'IE': 'EUR', 'CA': 'CAD', 'AU': 'AUD', 'NZ': 'NZD', 'ES': 'EUR', 'IT': 'EUR', 'DE': 'EUR', 'GR': 'EUR', 'DK': 'DKK', 'SE': 'SEK', 'NL': 'EUR', 'CY': 'EUR', 'FR': 'EUR', 'PE': 'PEN', 'AR': 'ARS', 'MX': 'MXN', 'BR': 'BRL', 'PT': 'EUR', 'CO': 'COP', 'CL': 'CLP', 'AT': 'EUR', 'MT': 'EUR', 'BG': 'EUR'}
def currency(code):
    if code.startswith('US-') or code.startswith('XX'): return 'USD'
    return CUR.get(code, CUR.get(code.split('-')[0], 'USD'))
rows = []
for j in d:
    caps = {KEY[k]: v for k, v in j['capabilities'].items()}
    h = j.get('helpline')
    if isinstance(h, str):
        phone = re.search(r'(\+?\d[\d\- ]{6,}\d|1-800-[A-Z0-9-]+)', h)
        helpline = {'name': h.split(' (')[0].split(',')[0].strip()[:80], **({'phone': phone.group(0)} if phone else {}), 'text': h[:200]}
    elif isinstance(h, dict): helpline = h
    else: helpline = {'name': 'bet365 Responsible Gambling'}
    notes = {}
    for c, g in caps.items():
        if g == 'unclear' and (c.startswith('place') or c == 'cash_out'):
            notes[c] = 'needs regulator approval of assistant betting' if j['code'].startswith(('US-', 'CA-')) else 'legal position unclear'
        if g == 'no' and c != 'view_odds' and j.get('bet365Live') is False:
            notes[c] = 'bet365 is not licensed here'
    if j['code'] == 'AU': notes['place_in_play'] = 'online in-play betting is banned (Interactive Gambling Act); phone only'
    if j['code'] == 'US-WA': notes['view_odds'] = 'transmitting betting information online can be a felony in Washington'
    rows.append({'code': j['code'], 'name': j['name'], 'regulator': j.get('regulator') or '', 'minAge': j.get('minAge') or (21 if j['code'].startswith('US-') else 18), 'currency': currency(j['code']), 'bet365Live': j.get('bet365Live'), 'capabilities': caps, **({'notes': notes} if notes else {}), 'rules': j.get('rules', []), 'helpline': helpline, 'sources': j.get('sources', [])})
header = open('src/jurisdiction/data.ts').read().split('export const JURISDICTIONS')[0]
open('src/jurisdiction/data.ts', 'w').write(header + 'export const JURISDICTIONS: JurisdictionRule[] = ' + json.dumps(rows, indent=2, ensure_ascii=False) + '\n')
print(len(rows), 'jurisdictions')
