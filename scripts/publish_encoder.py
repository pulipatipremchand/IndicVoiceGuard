"""Seed the site's immutable XLS-R files. Only preapproved byte strings qualify."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import time
import sys
from urllib import request
from urllib.error import HTTPError, URLError

SITE = 'https://indicvoiceguard.humbledingo33.chatgpt.site'
manifest = json.loads(Path('web/encoder.json').read_text())
folder = Path(sys.argv[1])
assert manifest == json.loads((folder/'manifest.json').read_text())


def publish(item):
    digest, size = item
    data = (folder/digest).read_bytes()
    assert len(data) == size and hashlib.sha256(data).hexdigest() == digest
    url = SITE + '/encoder/' + digest
    for attempt in range(4):
        try:
            req = request.Request(url, data, method='PUT',
                                  headers={'Content-Type':'application/octet-stream'})
            with request.urlopen(req, timeout=100) as r:
                assert r.status in (200, 201, 204) and r.url == url
            with request.urlopen(url, timeout=120) as r:
                assert r.status == 200 and r.url == url
                assert hashlib.file_digest(r, 'sha256').hexdigest() == digest
            print('Verified', digest[:12], size, flush=True)
            return size
        except (TimeoutError, URLError) as ex:
            if isinstance(ex, HTTPError):
                print('Status', ex.code, flush=True)
                if ex.code in (400, 401, 403, 404, 405, 413, 422):
                    raise
            if attempt == 3:
                raise
            time.sleep(2**attempt)


chunks = [item for layer in manifest['layers'] for item in layer]
total = publish(chunks[0])
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    total += sum(pool.map(publish, chunks[1:]))
assert total == manifest['size']
print('Verified all public encoder bytes', total)
