"""Build the PDF reader's local gene index from reviewed UniProtKB cross-references."""
import csv,json,sys,urllib.request as http,urllib.parse as url
from pathlib import Path
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

def download(tax):
 query=url.urlencode(dict(query=f"organism_id:{tax} AND reviewed:true",format="tsv",fields="accession,gene_primary,xref_alphafolddb"))
 with http.urlopen("https://rest.uniprot.org/uniprotkb/stream?"+query,timeout=100) as f:
  rows=f.read().decode().splitlines()
  version=f.headers['x-uniprot-release']
 groups=defaultdict(set)
 for accession,genes,models in list(csv.reader(rows,delimiter='\t'))[1:]:
  for name in genes.split('; '):
   if name: groups[name.upper()].add((accession,accession+';' in models))
 kept=[gene+' '+next(iter(hits))[0] for gene,hits in sorted(groups.items()) if len(hits)==1 and next(iter(hits))[1] and gene.isascii() and not any(c.isspace() for c in gene)]
 print(tax,version,len(kept),flush=True)
 return version,'\n'.join(kept)
taxa=[9606,10090,3702,7227,10116,559292,7955]
with ThreadPoolExecutor(3) as pool:
 data=dict(zip(taxa,pool.map(download,taxa)))
assert len(set(v for v,_ in data.values()))==1
Path(sys.argv[1]).write_text(json.dumps({'release':data[9606][0],'taxa':{k:s for k,(_,s) in data.items()}},separators=(',',':'))+'\n')
