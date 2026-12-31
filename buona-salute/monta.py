"""Gera o index.html do site a partir do index.html do artifact."""
import re,sys,base64,io,hashlib
from PIL import Image
s=open(sys.argv[1]).read()
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
# a tabela de traduções fica de lado, para as trocas abaixo só mexerem na página
TX=re.search(r'<script type="application/json" id="txl">[\s\S]*?</script>\n',s)[0];s=s.replace(TX,'TABELA_DE_TRADUCOES\n')
s=re.sub(r'<meta name="claude:search"[^>]*>\n?','',s,count=1)
BANCO=re.search(r"supabaseUrl: '(https://[a-z0-9]+\.supabase\.co)'",open('config.js').read())[1]
CSP="default-src 'none'; script-src 'self' ASSINATURAS blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' BANCO; manifest-src 'self'; base-uri 'none'; form-action 'none'"
r('<title>Buona Salute</title>',f'<meta http-equiv="Content-Security-Policy" content="{CSP}">\n<meta name="robots" content="noindex,nofollow">\n<meta name="referrer" content="no-referrer">\n<title>Buona Salute</title>\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="img/icone-180.png">\n<meta name="apple-mobile-web-app-title" content="Buona Salute">\n<script src="config.js"></script><script src="vendor/supabase.js"></script><script src="nuvem.js"></script>')
r('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js','vendor/pdf.min.js')
r('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js','vendor/pdf.worker.min.js')
r('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','vendor/jspdf.umd.min.js')
r('Abra este app no claude.ai com a sua conta para ver e salvar registros.','Entre com a sua conta para ver e salvar registros.')
r('Se um estiver com você, ainda dá para chamar o outro.','Se um estiver com você, ainda dá para chamar o outro. No celular, quem tem telefone preenchido aparece também na tela de entrada, sem senha. Para mudar, toque na sua foto e em Conta e cópia de segurança.')
# no site ninguém lê o arquivo sozinho: o texto da tela de envio diz o que acontece aqui
r('O Claude lê o arquivo e você confere tudo antes de salvar. O arquivo original fica guardado junto com o registro, para abrir quando precisar.','O original fica guardado aqui. Para os valores entrarem também, mande o mesmo arquivo para o Claude na conversa: ele devolve um arquivo para abrir no app.')
r('Ou cole um texto: uma lista de vacinas, ou as pesagens copiadas no iPhone','Ou cole as pesagens copiadas no iPhone')
s,n=re.subn(r"'https://claude\.ai/artifact/\w+'","''",s);assert n==1  # o endereço do app no Claude não vai para o site
m=re.search(r'<img src="data:image/png;base64,([^"]+)"',s);im=Image.open(io.BytesIO(base64.b64decode(m[1]))).convert('RGB')
for n in(180,192,512): im.resize((n,n),Image.LANCZOS).save(f'img/icone-{n}.png')
# a página só roda os scripts que saíram daqui: qualquer outro código embutido é recusado pelo navegador
ass=' '.join("'sha256-"+base64.b64encode(hashlib.sha256(x.encode()).digest()).decode()+"'" for x in re.findall(r'<script>([\s\S]*?)</script>',s))
r("ASSINATURAS",ass);r("connect-src 'self' BANCO;",f"connect-src 'self' {BANCO};")
r('TABELA_DE_TRADUCOES\n',TX)
open('index.html','w').write(s)
