"""Check long proteins for isoform-only or split records. Run after dictionary.py."""
import json
import sys
import re
from urllib.parse import urlencode
from urllib.request import urlopen
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text())
taxa = ' OR '.join('organism_id:' + t for t in data['taxa'])
query = urlencode(dict(query=f'({taxa}) AND reviewed:true AND length:[2701 TO *]',
                       format='tsv', fields='accession'))
with urlopen('https://rest.uniprot.org/uniprotkb/stream?' + query, timeout=60) as response:
    assert response.headers['x-uniprot-release']==data['release']
    large = set(response.read().decode().splitlines()[1:])
pool = sorted(large.intersection(pair.split()[1] for v in data['taxa'].values() for pair in v.splitlines()))
def check(code):
    try:
        with urlopen('https://alphafold.ebi.ac.uk/api/prediction/'+code,timeout=20) as response:
            models=json.load(response)
    except HTTPError as e:
        if e.code==404:
            return False
        raise
    ids=[m.get('modelEntityId') or m.get('entryId') for m in models]
    return ids.count('AF-'+code+'-F1')==1 and not any(re.fullmatch('AF-'+code+'-F(?:[2-9]|[1-9][0-9]+)', s) for s in ids)
print('Checking',len(pool),flush=True)
with ThreadPoolExecutor(3) as executor:
    unavailable = [a for a,ok in zip(pool,executor.map(check,pool)) if not ok]
print('Unavailable',len(unavailable))
Path(sys.argv[2]).write_text(json.dumps(unavailable,indent=2)+'\n')
