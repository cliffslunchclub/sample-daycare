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


 def public(slug,expected=200):return req('GET','/api/public-substitutions/'+slug,expected=expected)
 def toggle(school,value,token=clc,expected=200):return req('POST','/api/public-substitutions-settings',{'daycare':school['id'],'enabled':value},token,expected)
 # Cold migration enables only Bergenfield; no other school is exposed.
 schools=req('GET','/api/public-schools');bf=next(s for s in schools if s['public_slug']=='lightbridge-bergenfield')
 assert bf['public_substitutions_enabled'] is True
 assert all(not s['public_substitutions_enabled'] for s in schools if s['public_slug']!='lightbridge-bergenfield')
 public(a['public_slug'],404)
 patch('daycares',a['id'],{'allow_substitutions':True,'sub_option_names':{'A':'Tuesday'},'sub_a_label':'Nuggets'})
 room=create('classrooms',{'name':'QA Purple Cats','daycare':a['id'],'active':True,'meal_size':'standard'})
 kid=create('students',{'name':'Jane Elizabeth Doe','daycare':a['id'],'classroom':room['id'],'active':True,'service_days':['Tuesday','Wednesday'],'size':'standard'})
 create('substitutions',{'daycare':a['id'],'student':kid['id'],'service_date':'2026-11-03','weekday':'Tuesday','recurring':True,'code':'A','note':'Private allergy and medical notes'})
 create('substitutions',{'daycare':a['id'],'student':kid['id'],'service_date':'2026-11-04','weekday':'Wednesday','recurring':False,'code':'V','note':'Private one-off'})
 toggle(a,True,token='',expected=403);toggle(a,True,token=staff,expected=403);toggle(a,True,token=other,expected=403);toggle(a,'true',expected=400)
 toggle(a,True);data=public(a['public_slug']);assert data['days'][1]['entries']==[{'student':'Jane D.','substitution':'Tuesday'}]
 assert not data['days'][2]['entries'];assert 'Elizabeth' not in json.dumps(data) and 'Private' not in json.dumps(data) and 'QA Purple Cats' not in json.dumps(data)
 assert all(set(e)=={'student','substitution'} for d in data['days'] for e in d['entries'])
 assert not req('GET','/api/collections/students/records')['items']
 assert not req('GET','/api/collections/substitutions/records')['items']
 toggle(a,False);public(a['public_slug'],404);toggle(a,True)
 patch('students',kid['id'],{'last_lunch_date':'2026-01-01'});assert not public(a['public_slug'])['days'][1]['entries']
 patch('daycares',a['id'],{'allow_substitutions':False});public(a['public_slug'],404)
 # Hot schema installation preserves explicit off choices after repeated saves.
 collection=req('GET','/api/collections/daycares',token=supertoken)
 req('PATCH','/api/collections/'+collection['id'],{'fields':[f for f in collection['fields'] if f['name']!='public_substitutions_enabled']},supertoken)
 assert next(s for s in req('GET','/api/public-schools') if s['public_slug']=='lightbridge-bergenfield')['public_substitutions_enabled'] is True
 public(a['public_slug'],404);toggle(a,False)
 schools=req('GET','/api/public-schools');assert next(s for s in schools if s['public_slug']=='lightbridge-bergenfield')['public_substitutions_enabled'] is True
 bf_id=req('GET','/api/collections/daycares/records?filter='+urllib.parse.quote('public_slug="lightbridge-bergenfield"'),token=supertoken)['items'][0]['id']
 toggle({'id':bf_id},False);toggle(a,False)
 assert next(s for s in req('GET','/api/public-schools') if s['public_slug']=='lightbridge-bergenfield')['public_substitutions_enabled'] is False
 public('lightbridge-bergenfield',404)
 print('PASS public substitutions: anonymous safe projection, school isolation, recurring only, departures, disabled access, CLC-only visibility, cold and hot schema defaults, explicit off choices preserved')
except Exception:
 log.flush();print((tmp/'server.log').read_text()[-5000:]);raise
finally:
 if server:server.terminate();server.wait(timeout=10)
 log.close();shutil.rmtree(tmp)
