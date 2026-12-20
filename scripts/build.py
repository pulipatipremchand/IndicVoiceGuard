"""Build a self-contained Worker from the app, with reproducible connector ZIP."""
from pathlib import Path
import hashlib,zipfile,base64,json,io
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
(dist/'server').mkdir(parents=True,exist_ok=True)
(dist/'.openai').mkdir(exist_ok=True)
source=(root/'.openai/hosting.json').read_bytes()
(dist/'.openai/hosting.json').write_bytes(source)
files={}
for name in ['app.js','device.js','inference.js','predict-worker.js','station.js','connection.js','index.html','style.css']:
 p=root/'web'/name
 kind={'.js':'text/javascript','.css':'text/css','.html':'text/html'}[p.suffix]
 files['/'+name]=[kind+'; charset=utf-8',p.read_text()]
for name in ('SVM','CRNN','RawNet2'):
 p=root/'packs'/(name+'.ivg')
 if not p.exists(): raise SystemExit('Run scripts/pack_models.py on the F6 version directory before building.')
 data=p.read_bytes()
 if name+":'"+hashlib.sha256(data).hexdigest()+"'" not in files['/predict-worker.js'][1]:
  raise SystemExit('Unrecognized '+name+' model. Recheck the verified inputs.')
 files['/weights/'+p.name]=['application/octet-stream',base64.b64encode(data).decode('ascii')]
buf=io.BytesIO()
with zipfile.ZipFile(buf,'w') as z:
 for name in ['Connect_PC.cmd','connect.py','baseline.json','README.txt']:
  z.writestr(zipfile.ZipInfo(name), (root/'host'/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
files['/IndicVoiceGuard_Connect.zip']=['application/zip',base64.b64encode(buf.getvalue()).decode()]
js='const FILES='+json.dumps(files,ensure_ascii=True,separators=(',',':'))+';\n'+(root/'server.mjs').read_text()
(dist/'server/index.js').write_text(js)
print('Built hosted application and Windows connector.')

