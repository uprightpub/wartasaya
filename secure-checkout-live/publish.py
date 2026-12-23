#!/usr/bin/env python3
"""Trusted operator publishing helper. Dry run by default; never use in public Pages builds."""
import argparse,csv,hashlib,json,os,re,sys,urllib.request,urllib.error,zipfile
from pathlib import Path
from urllib.parse import urlsplit
D1=os.environ.get('LIVE_D1_ID','')
ACCOUNT=os.environ.get('CLOUDFLARE_ACCOUNT_ID','')
HOST=os.environ.get('SUPABASE_URL','')
BUCKETS={'wartasaya':'warta-books-live','mjmbr':'mjmbr-articles-live'}
def request(url,method,headers,body=None):
    # Disallow redirects, so server keys cannot be sent elsewhere.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None
    with urllib.request.build_opener(NoRedirect()).open(urllib.request.Request(url,data=body,headers=headers,method=method),timeout=120) as r:
        return r.read()
def check(row,data):
    sku,brand,price=row['sku'],row['brand'],row['amount']
    prefix,domain,currency={'wartasaya':('book','wartasaya.com','USD'),'mjmbr':('article','mjmbr.my','MYR')}[brand]
    assert re.fullmatch(prefix+r'-[0-9]+',sku) and not sku.endswith('-999999'), 'Invalid SKU'
    assert row['title'].strip() and row['currency']==currency, 'Invalid title or currency'
    assert re.fullmatch(r'[0-9]+\.[0-9]{2}',price) and float(price)>0, 'Invalid amount'
    assert brand!='mjmbr' or price=='15.00', 'MYR 15 required'
    u=urlsplit(row['url']);assert u.scheme=='https' and u.netloc==domain and u.path.startswith('/') and not u.query and not u.fragment, 'Invalid public URL'
    assert data.startswith(b'%PDF-') and 0<len(data)<=50_000_000, 'Invalid PDF or exceeds size limit'
    digest=hashlib.sha256(data).hexdigest()
    assert not row.get('sha256') or row['sha256']==digest, 'SHA mismatch'
    assert not row.get('bytes') or int(row['bytes'])==len(data), 'Size mismatch'
    key=f'{brand}/{sku}-{digest}.pdf'
    assert not row.get('object_key') or row['object_key']==key, 'Object key mismatch'
    return key
def main():
    if not __debug__: raise RuntimeError("Run without Python optimization")
    ap=argparse.ArgumentParser()
    ap.add_argument('manifest',help='CSV: sku,brand,title,currency,amount,url,source_pdf; optional bytes,sha256,object_key')
    ap.add_argument('--root',default='.')
    ap.add_argument('--journal-zip',help='Optional original MJMBR archive containing source_pdf paths')
    ap.add_argument('--apply',action='store_true',help='Upload and upsert disabled items into production only')
    ap.add_argument('--enable',action='store_true',help='Explicitly make verified items purchasable; only after production acceptance')
    args=ap.parse_args()
    if args.enable and not args.apply:ap.error('--enable requires --apply')
    rows=list(csv.DictReader(open(args.manifest,encoding='utf-8-sig',newline='')))
    assert rows and len({r['sku'] for r in rows})==len(rows),'Empty or duplicate catalog'
    z=zipfile.ZipFile(args.journal_zip) if args.journal_zip else None
    root=Path(args.root).resolve()
    total=0
    if args.apply:
        assert re.fullmatch(r'[a-f0-9-]{36}',D1) and re.fullmatch(r'[a-f0-9]{32}',ACCOUNT) and re.fullmatch(r'https://[a-z0-9]+\.supabase\.co',HOST),'Missing/invalid production target'
        secret=os.environ['SUPABASE_SECRET_KEY'];token=os.environ['CLOUDFLARE_API_TOKEN']
        assert secret.startswith('sb_secret_'),'Wrong Supabase key'
        assert token,'Missing Cloudflare token'
        s_headers={'apikey':secret}
        d_headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'}
    for r in rows:
        if z and r['brand']=='mjmbr':
            assert z.getinfo(r['source_pdf']).file_size<=50_000_000
            data=z.read(r['source_pdf'])
        else:
            path=(root/r['source_pdf']).resolve()
            assert path.is_relative_to(root) and path.stat().st_size<=50_000_000
            data=path.read_bytes()
        key=check(r,data);total+=len(data)
        if args.apply:
            bucket=BUCKETS[r['brand']]
            info=json.loads(request(HOST+'/storage/v1/bucket/'+bucket,'GET',s_headers))
            assert info.get('public') is False,'Bucket must be private'
            url=HOST+'/storage/v1/object/'+bucket+'/'+key
            private_url=HOST+'/storage/v1/object/authenticated/'+bucket+'/'+key
            try:
                request(url,'POST',{**s_headers,'Content-Type':'application/pdf','x-upsert':'false'},data)
            except urllib.error.HTTPError as exc:
                if exc.code not in (400,409):raise
            # Never enable a file unless the authenticated read matches the intended bytes.
            assert hashlib.sha256(request(private_url,'GET',s_headers)).hexdigest()==hashlib.sha256(data).hexdigest(),'Remote PDF mismatch'
            sql="""INSERT INTO products(sku,brand,title,currency,amount,url,object_key,enabled) VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(sku) DO UPDATE SET title=excluded.title,amount=excluded.amount,url=excluded.url,object_key=excluded.object_key,enabled=excluded.enabled
            WHERE products.brand=excluded.brand AND products.currency=excluded.currency"""
            params=[r[k] for k in ['sku','brand','title','currency','amount','url']]+[key,int(args.enable)]
            endpoint=f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{D1}/query'
            result=json.loads(request(endpoint,'POST',d_headers,json.dumps({'sql':sql,'params':params}).encode()))
            assert result.get('success') and all(x.get('success') for x in result['result']),'D1 write failed'
            result=json.loads(request(endpoint,'POST',d_headers,json.dumps({'sql':'SELECT sku,brand,currency,amount,url,object_key,enabled FROM products WHERE sku=?','params':[r['sku']]}).encode()))
            expected=dict(zip(['sku','brand','currency','amount','url','object_key','enabled'],[r['sku'],r['brand'],r['currency'],r['amount'],r['url'],key,int(args.enable)]))
            assert result.get('success') and result['result'][0]['results']==[expected],'D1 verification failed'
        print(r['sku'],r['currency'],r['amount'], 'enabled' if args.enable else 'uploaded, disabled' if args.apply else 'validated')
    print(f'{len(rows)} PDFs; {total:,} bytes; '+('applied' if args.apply else 'dry run only'))
if __name__=='__main__':
    try:main()
    except (AssertionError,ValueError,KeyError,OSError,urllib.error.URLError) as e:
        # Avoid printing request bodies, credential headers or secret values.
        print('STOP: validation or service request failed ('+type(e).__name__+'). No unverified item enabled.',file=sys.stderr)
        sys.exit(1)
