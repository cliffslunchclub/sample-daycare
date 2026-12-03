import subprocess,tempfile,pathlib,time,socket,json,urllib.request,urllib.error,shutil,secrets
root=pathlib.Path(__file__).resolve().parents[1];tmp=pathlib.Path(tempfile.mkdtemp(prefix='clc-lifecycle-'));log=open(tmp/'server.log','w');server=None
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
base=f'http://127.0.0.1:{port}';password='Qa-'+secrets.token_urlsafe(24)
def req(method,path,body=None,token='',expected=200):
 data=json.dumps(body).encode() if body is not None else None
 request=urllib.request.Request(base+path,data=data,method=method,headers={'Content-Type':'application/json',**({'Authorization':token} if token else {})})
 try:
  with urllib.request.urlopen(request,timeout=15) as response:status=response.status;raw=response.read()
 except urllib.error.HTTPError as err:status=err.code;raw=err.read()
 value=json.loads(raw) if raw else {}
 assert status==expected,(method,path,status,value)
 return value
try:
 shutil.copytree(root/'pb_migrations',tmp/'migrations')
 flags=['--dir='+str(tmp/'data'),'--hooksDir='+str(root/'pb_hooks'),'--migrationsDir='+str(tmp/'migrations')]
 subprocess.run([str(root/'.runtime/pocketbase'),'superuser','upsert','qa@example.test',password,*flags],check=True,stdout=log,stderr=log)
 server=subprocess.Popen([str(root/'.runtime/pocketbase'),'serve','--http=127.0.0.1:'+str(port),*flags],stdout=log,stderr=log)
 for _ in range(100):
  try:req('GET','/api/health');break
  except Exception:time.sleep(.1)
 else:raise AssertionError('Server failed to start')
 supertoken=req('POST','/api/collections/_superusers/auth-with-password',{'identity':'qa@example.test','password':password})['token']
 def create(table,data,token=supertoken):return req('POST','/api/collections/'+table+'/records',data,token)
 def patch(table,id,data,token=supertoken):return req('PATCH','/api/collections/'+table+'/records/'+id,data,token)
 def get(table,id,token=supertoken):return req('GET','/api/collections/'+table+'/records/'+id,token=token)
 def school(slug):return create('daycares',{'name':'QA '+slug,'public_slug':slug,'active':True,'operations_enabled':True,'count_mode':'roster','invoice_rate':4,'billing_effective_date':'2026-10-01'})
 a=school('qa-lifecycle-a');b=school('qa-lifecycle-b')
 def user(email,role,school):
  u=create('users',{'email':email,'password':password,'passwordConfirm':password,'display_name':'QA Admin','role':role,'active':True,'daycare':school['id'],'verified':True})
  return req('POST','/api/collections/users/auth-with-password',{'identity':email,'password':password})['token']
 clc=user('qa-clc@example.test','clc_admin',a);staff=user('qa-school@example.test','daycare_admin',a);other=user('qa-other@example.test','daycare_admin',b)

 for token in ['',staff,other]:
  req('GET','/api/kitchen-notes',token=token,expected=403)
  req('POST','/api/kitchen-notes',{'body':'no','revision':0},token,403)
 assert req('GET','/api/kitchen-notes',token=clc)['revision']==0
 text='Pasta: 8 lb\nNuggets: 3 bags\n<script>plain text</script>'
 saved=req('POST','/api/kitchen-notes',{'body':text,'revision':0,'saved_by':'forged'},clc)
 assert saved['body']==text and saved['revision']==1 and saved['saved_by']=='QA Admin'
 second=user('qa-second@example.test','clc_admin',b)
 assert req('GET','/api/kitchen-notes',token=second)['body']==text
 req('POST','/api/kitchen-notes',{'body':'stale','revision':0},second,409)
 assert req('GET','/api/kitchen-notes',token=clc)['body']==text
 assert req('POST','/api/kitchen-notes',{'body':'Updated','revision':1},second)['revision']==2
 for invalid in [{'body':'x','revision':-1},{'body':'x','revision':1.5},{'body':'x'*50001,'revision':2},{'revision':2}]:
  req('POST','/api/kitchen-notes',invalid,clc,400)
 for token in ['',staff,other]:
  assert not req('GET','/api/collections/kitchen_notes/records',token=token)['items']
 req('POST','/api/collections/kitchen_notes/records',{'body':'bypass'},clc,403)
 req('PATCH','/api/collections/kitchen_notes/records/clckitchennotes',{'body':'bypass'},clc,403)
 req('DELETE','/api/collections/kitchen_notes/records/clckitchennotes',token=clc,expected=403)
 req('DELETE','/api/collections/kitchen_notes',token=supertoken,expected=204)
 assert req('GET','/api/kitchen-notes',token=clc)['revision']==0
 assert req('POST','/api/kitchen-notes',{'body':'Hot schema preserved','revision':0},clc)['revision']==1
 assert req('GET','/api/kitchen-notes',token=second)['body']=='Hot schema preserved'
 print('PASS kitchen notes: private authorization, shared persistence, stale edit protection, validation, locked direct writes, cold and hot schema')

except Exception:
 log.flush();print((tmp/'server.log').read_text()[-5000:]);raise
finally:
 if server:server.terminate();server.wait(timeout=10)
 log.close();shutil.rmtree(tmp)
