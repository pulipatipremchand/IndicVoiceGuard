"""Loopback-only connector for the verified IndicVoiceGuard Windows installation."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hashlib, json, http.client, os, secrets, subprocess, sys, time, webbrowser, re
from hmac import compare_digest

SITE = 'https://indicvoiceguard.humbledingo33.chatgpt.site'
HOST = '127.0.0.1'
PORT = 18764
ROOT = Path(sys.argv[1] if len(sys.argv)>1 else r'E:\IndicVoiceGuard').resolve()
TOKEN = secrets.token_hex(10)
ENDPOINTS = ('/predict','/predict/compare','/predict/batch')


def audit():
    manifest = Path(__file__).with_name('baseline.json').read_bytes()
    if hashlib.sha256(manifest).hexdigest()!='06bae4006d5f5f05794a26a444305b58981f8bb66fa4fd375c3a99ec75ed279d':
        raise RuntimeError('Connector manifest changed. Download the original kit again.')
    base={'frozen':ROOT,'sources':ROOT/'application/backend','frontend':ROOT/'application/frontend'}
    for group,items in json.loads(manifest).items():
        for name,expected in items.items():
            path = base[group]/name.replace('\\','/')
            h=hashlib.sha256()
            with path.open('rb') as f:
                for chunk in iter(lambda:f.read(2**20),b''):
                    h.update(chunk)
            if h.hexdigest()!=expected:
                raise RuntimeError('This file differs from F6: '+name)


def get(path):
    c=http.client.HTTPConnection(HOST,8000,timeout=10)
    try:
        c.request('GET','/api/v1/'+path)
        r=c.getresponse()
        if r.status!=200:
            raise RuntimeError('Check the backend on 127.0.0.1:8000.')
        return json.loads(r.read(65536))
    finally:
        c.close()


def check():
    h=get('health')
    if h.get('application')!='IndicVoiceGuard' or h.get('status')!='healthy' or h.get('device')!='cpu':
        raise RuntimeError('Unexpected local service on port 8000.')
    ready=get('ready')
    models=get('models')
    if not all(ready.get(k) for k in ('core_backend_ready','database_available','model_files_available','inference_api_implemented')):
        raise RuntimeError('The local models are not ready.')
    if {r['model_id'] for r in models if r.get('file_available')}!={'V4_Multi_'+m for m in ('XLSR','CRNN','SVM','RawNet2')}:
        raise RuntimeError('The four expected models are unavailable.')


class Link(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def origin_ok(self):
        return self.headers.get('Origin')==SITE and self.headers.get('Host')==HOST+':'+str(PORT)

    def respond(self,status,value=None):
        raw=json.dumps(value).encode('utf-8') if value is not None else b''
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        if self.origin_ok():
            self.send_header('Access-Control-Allow-Origin',SITE)
            self.send_header('Access-Control-Allow-Headers','Content-Type, X-IVG-Key')
            self.send_header('Access-Control-Allow-Methods','POST, OPTIONS')
            self.send_header('Access-Control-Allow-Private-Network','true')
        self.end_headers()
        if raw:
            self.wfile.write(raw)

    def do_OPTIONS(self):
        self.respond(204 if self.origin_ok() else 403)

    def do_POST(self):
        if not self.origin_ok() or not compare_digest(self.headers.get('X-IVG-Key',''),TOKEN):
            return self.respond(403,{'error':'Check the code in your connector window.'})
        if self.path=='/ready':
            try:
                check()
                return self.respond(200,{'ready':True})
            except Exception:
                return self.respond(503,{'error':'Your CPU backend is not ready.'})
        if self.path not in ENDPOINTS:
            return self.respond(404)
        mime=self.headers.get('Content-Type','')
        size=self.headers.get('Content-Length','')
        limit=10 if self.path.endswith('batch') else 1
        if not re.fullmatch(r'multipart/form-data; boundary=[A-Za-z0-9._-]{8,120}',mime) or not re.fullmatch(r'[0-9]{1,9}',size) or not 0<int(size)<=limit*25*1024**2+65536:
            return self.respond(400,{'error':'File size or request format rejected.'})
        c=http.client.HTTPConnection(HOST,8000,timeout=900)
        try:
            self.connection.settimeout(120)
            c.putrequest('POST','/api/v1'+self.path)
            c.putheader('Content-Type',mime)
            c.putheader('Content-Length',size)
            c.endheaders()
            left=int(size)
            while left:
                data=self.rfile.read(min(65536,left))
                if not data: return
                c.send(data)
                left-=len(data)
            result=c.getresponse()
            data=json.loads(result.read(262144))
            self.respond(result.status,data)
        except (OSError,ValueError,http.client.HTTPException):
            self.respond(502,{'error':'The local analysis did not finish. Check the backend.'})
        finally:
            c.close()


def main():
    print('Checking the F6 application and model files...',flush=True)
    audit()
    child=None
    try:
        try:
            check()
        except ConnectionRefusedError:
            back=ROOT/'application/backend'
            child=subprocess.Popen([str(back/'.venv/Scripts/python.exe'),'-B','run_backend.py'],cwd=back,
                env=dict(os.environ,IVG_PROJECT_ROOT=str(ROOT),PYTHONDONTWRITEBYTECODE='1',
                         TRANSFORMERS_OFFLINE='1',HF_HUB_OFFLINE='1'))
            deadline=time.monotonic()+150
            while True:
                if child.poll() is not None or time.monotonic()>deadline:
                    raise RuntimeError('Start the F6 backend and try again.')
                try:
                    check()
                    break
                except ConnectionRefusedError:
                    time.sleep(.7)
        with ThreadingHTTPServer((HOST,PORT),Link) as server:
            print('\nOpen',SITE+'/#system')
            print('Enter this private code on that page only.\n\n    '+TOKEN+'\n')
            print('Keep this window and the signed-in browser tab open. Ctrl+C disconnects the PC.',flush=True)
            webbrowser.open_new_tab(SITE+'/#system')
            server.serve_forever()
    finally:
        if child and child.poll() is None:
            child.terminate()
            child.wait(10)


if __name__=='__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('Disconnected.')
    except Exception as exc:
        print('[CHECK]',exc)
        sys.exit(1)

