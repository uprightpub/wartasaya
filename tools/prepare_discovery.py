#!/usr/bin/env python3
"""Prepare static scholarly metadata and sitemap. Preview remains noindex by default."""
import argparse
import json
import re
from pathlib import Path
from html import escape, unescape
from urllib.parse import urljoin
from xml.etree import ElementTree as ET
ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://wartasaya.com/'
BOOKS = json.loads((ROOT/'assets/books.json').read_text())
ORG = {'@type':'Organization','@id':BASE+'#publisher','name':'Warta Saya','url':BASE}
def tag(key, value, attr='name'):
    return f'<meta {attr}="{escape(key,quote=True)}" content="{escape(str(value),quote=True)}">'
def ld(data):
    return '<script type="application/ld+json">'+json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+'</script>'
def canon(path):
    return BASE + path.relative_to(ROOT).as_posix().removesuffix('index.html')
def replace_block(s, block):
    s=re.sub(r'<!-- discovery:begin -->.*?<!-- discovery:end -->','',s,flags=re.S)
    return s.replace('</head>','<!-- discovery:begin -->'+block+'<!-- discovery:end --></head>',1)
def safe_local(relative):
    p=(ROOT/relative).resolve()
    return p if ROOT in p.parents and p.is_file() else None
def update_book(s,b,url):
    # Existing, source-backed bibliographic citation tags are replaced consistently.
    s=re.sub(r'<script type="application/ld\+json">.*?</script>','',s,flags=re.S)
    s=re.sub(r'<meta name="citation_[^"]+" content="[^"]*">','',s)
    abstract=b.get('authorAbstract') or b['synopsis']
    # Use author-supplied abstract when available, not an invented author abstract.
    s=re.sub(r'<h2>About this book</h2><p>.*?</p>','<h2>About this book</h2><p>'+escape(abstract)+'</p>',s,count=1,flags=re.S)
    data={'@context':'https://schema.org','@type':'Book','@id':url+'#book','url':url,'name':b['title'],
          'author':[{'@type':'Person','name':a} for a in b['authors']],
          'publisher':{'@type':'Organization','name':b['publisher']},
          'datePublished':b['date'],'description':abstract,'image':urljoin(BASE,b['cover']),
          'genre':b['category'],'keywords':b['keywords']}
    if b.get('editors'):
        data.pop('author',None)
        data['editor']=[{'@type':'Person','name':a} for a in b['editors']]
    if b.get('chapters'):
        data['hasPart']=[{'@type':'Chapter','@id':url+'#chapter-'+str(c['number']),'name':c['title'],
                          'position':c['number'],'author':[{'@type':'Person','name':n} for n in c['authors']],
                          'pageStart':c['pageStart'],'pageEnd':c['pageEnd']} for c in b['chapters']]
    if b.get('pages'): data['numberOfPages']=b['pages']
    if b.get('language'): data['inLanguage']=b['language']
    if b.get('cataloguePublisher'): data['isPartOf']={'@type':'CollectionPage','@id':BASE+'catalog/','name':'Warta Saya book catalogue'}
    if b.get('doi'): data['identifier']={'@type':'PropertyValue','propertyID':'DOI','value':b['doi']}
    tags=[tag('citation_title',b['title']),*[tag('citation_author',a) for a in b['authors']],
          tag('citation_publication_date',b['date'].replace('-','/')),tag('citation_publisher',b['publisher']),
          tag('citation_abstract_html_url',url),tag('DC.type','Book'),tag('DC.title',b['title']),
          *[tag('DC.creator',a) for a in b['authors']],tag('DC.date',b['date']),tag('DC.publisher',b['publisher'])]
    if b.get('editors'):
        tags.extend(tag('citation_editor',a) for a in b['editors'])
        tags.extend(tag('DC.contributor',a) for a in b['editors'])
    if b.get('doi'): tags.append(tag('citation_doi',b['doi']))
    if b.get('language'): tags.append(tag('citation_language',b['language']))
    # Public PDF only when owner has confirmed rights and local PDF exists.
    # Never point a PDF tag at a checkout, sample, login or external sales listing.
    s=re.sub(r'<!-- fulltext:begin -->.*?<!-- fulltext:end -->','',s,flags=re.S)
    if b.get('plannedAccess') == 'paid' and (b.get('pdf') or b.get('publicFullTextApproved')):
        raise SystemExit('Paid book files must never be stored in the public repository: '+b['id'])
    if b.get('plannedAccess') == 'paid': data['isAccessibleForFree']=False
    if b.get('pdf') and b.get('publicFullTextApproved') is True:
        p=safe_local(b['pdf'])
        if not p or p.suffix.lower()!='.pdf' or p.open('rb').read(5)!=b'%PDF-':
            raise SystemExit('Missing or invalid approved PDF: '+b['id'])
        pdfurl=urljoin(BASE,b['pdf'])
        tags.append(tag('citation_pdf_url',pdfurl))
        data['encoding']={'@type':'MediaObject','contentUrl':pdfurl,'encodingFormat':'application/pdf'}
        s=s.replace('<h2>About this book</h2>', '<!-- fulltext:begin --><p><a class="btn primary" href="'+escape(pdfurl,quote=True)+'">Read full text (PDF)</a></p><!-- fulltext:end --><h2>About this book</h2>',1)
        s=s.replace('Direct ebook access is not enabled on this preview.','Full text is available at the PDF link above.')
    return s, ld(data)+''.join(tags), data
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--launch',action='store_true',help='Enable crawling only when the final custom domain is ready.')
    args=ap.parse_args()
    books={str(b['catalogNumber']):b for b in BOOKS}
    pages=sorted(p for p in ROOT.rglob('index.html') if not p.relative_to(ROOT).as_posix().startswith('catalog/book/'))
    if not pages: raise SystemExit('No pages found')
    for b in BOOKS:
        if not (ROOT/'catalog'/str(b['catalogNumber'])/'index.html').exists():
            raise SystemExit('Create the book detail page first: '+b['id'])
    urls=[]
    for p in pages:
        s=p.read_text()
        # Legacy redirect stubs must not be indexed or included in sitemap.
        if '<!-- legacy-redirect -->' in s:
            continue
        # Remove old generated block before processing, for repeatable runs.
        s=re.sub(r'<!-- discovery:begin -->.*?<!-- discovery:end -->','',s,flags=re.S)
        url=canon(p); checkout=p==ROOT/'checkout/index.html'
        if not checkout: urls.append(url)
        s=re.sub(r'<link rel="canonical" href="[^"]*">','',s)
        s=re.sub(r'<meta name="robots" content="[^"]*">','',s)
        title=unescape(re.search(r'<title>(.*?)</title>',s).group(1))
        desc=unescape(re.search(r'<meta name="description" content="([^"]*)">',s).group(1))
        block=f'<link rel="canonical" href="{url}">'+tag('robots','noindex,nofollow' if checkout else ('index,follow,max-image-preview:large' if args.launch else 'noindex,follow'))
        block+=tag('og:title',title,'property')+tag('og:description',desc,'property')+tag('og:url',url,'property')+tag('og:site_name','Warta Saya','property')+tag('twitter:card','summary')
        b=books.get(p.parent.name) if p.parent.parent==ROOT/'catalog' else None
        if b:
            s,metadata,data=update_book(s,b,url)
            block+=tag('og:type','book','property')+tag('og:image',data['image'],'property')+metadata
        else:
            block+=tag('og:type','website','property')
            if p==ROOT/'index.html':
                block+=ld({'@context':'https://schema.org','@graph':[ORG,{'@type':'WebSite','@id':BASE+'#website','url':BASE,'name':'Warta Saya','publisher':{'@id':BASE+'#publisher'}}]})
            elif p==ROOT/'catalog/index.html':
                block+=ld({'@context':'https://schema.org','@type':'CollectionPage','name':'Warta Saya book catalogue','url':url,'mainEntity':{'@type':'ItemList','itemListElement':[{'@type':'ListItem','position':i,'url':BASE+'catalog/'+str(b['catalogNumber'])+'/','name':b['title']} for i,b in enumerate(BOOKS,1)]}})
            elif p==ROOT/'journals/index.html':
                block+=ld({'@context':'https://schema.org','@type':'Periodical','name':'Malaysian Journal of Medical and Biological Research','alternateName':'MJMBR','url':'https://mjmbr.my/','issn':['2313-0008','2313-0016'],'publisher':ORG})
        p.write_text(replace_block(s,block))
    template=(ROOT/'assets/checkout-preview.template.js').read_text()
    public_fields=('id','catalogNumber','title','authors','editors','cover','priceUsd')
    (ROOT/'assets/checkout-preview.js').write_text(template.replace('/*BOOKS*/[]',json.dumps([{k:b.get(k) for k in public_fields} for b in BOOKS],ensure_ascii=False)))
    ET.register_namespace('','http://www.sitemaps.org/schemas/sitemap/0.9')
    ns='{http://www.sitemaps.org/schemas/sitemap/0.9}'
    root=ET.Element(ns+'urlset')
    for url in urls: ET.SubElement(ET.SubElement(root,ns+'url'),ns+'loc').text=url
    ET.ElementTree(root).write(ROOT/'sitemap.xml',encoding='utf-8',xml_declaration=True)
    (ROOT/'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: '+BASE+'sitemap.xml\n' if args.launch else 'User-agent: *\nDisallow: /\n')
    print(f'{len(pages)} pages, {len(BOOKS)} book records, sitemap regenerated; mode: {"live" if args.launch else "preview"}')
if __name__=='__main__': main()
