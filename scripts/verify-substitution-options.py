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


 patch('daycares',a['id'],{'allow_substitutions':True});patch('daycares',b['id'],{'allow_substitutions':True})
 def option(code,field,value,token=clc,expected=200):return req('POST','/api/substitution-legend',{'daycare':a['id'],'code':code,'field':field,'value':value},token,expected)
 def metadata():return next(s for s in req('GET','/api/public-schools') if s['public_slug']==a['public_slug'])
 def sub(code,day='Tuesday',kid=None,token=clc,expected=201):return req('POST','/api/substitutions',{'daycare':a['id'],'student':(kid or child)['id'],'service_date':{'Tuesday':'2026-12-01','Wednesday':'2026-12-02','Thursday':'2026-12-03','Friday':'2026-12-04'}[day],'code':code},token,expected)
 assert metadata()['sub_enabled_codes']==['A','B','C','V'] and len(metadata()['substitution_options'])==4
 room=create('classrooms',{'name':'QA Room','daycare':a['id'],'active':True,'meal_size':'standard'})
 child=create('students',{'name':'QA Child','daycare':a['id'],'classroom':room['id'],'active':True,'service_days':['Tuesday','Wednesday','Thursday','Friday'],'size':'standard'})
 option('D','enabled',True,token='',expected=403);option('D','enabled',True,token=staff,expected=403);option('D','enabled','true',expected=400);option('Z','enabled',True,expected=400)
 sub('D',expected=400)
 option('D','name','Turkey Lunch');option('D','description','Turkey & Vegetables');option('D','enabled',True)
 assert metadata()['sub_enabled_codes']==['A','B','C','V','D']
 saved=sub('D');original=saved['id']
 option('D','enabled',False,expected=400);assert 'D' in metadata()['sub_enabled_codes']
 req('PATCH','/api/collections/daycares/records/'+a['id'],{'sub_enabled_codes':['A','B','C','V']},clc,400)
 assert get('substitutions',original)['code']=='D'
 req('POST','/api/substitutions/'+original+'/edit',{'service_date':'2026-12-02','code':'D'},staff)
 req('POST','/api/substitutions/'+original+'/edit',{'service_date':'2026-12-02','code':'E'},staff,400)
 assert next(s for s in req('GET','/api/public-schools') if s['public_slug']==b['public_slug'])['sub_enabled_codes']==['A','B','C','V']
 for code in ['E','F','G']:option(code,'description','Menu option '+code);option(code,'enabled',True)
 assert len(metadata()['sub_enabled_codes'])==8
 option('E','name','Turkey Lunch',expected=400)
 req('POST','/api/public-substitutions-settings',{'daycare':a['id'],'enabled':True},clc)
 data=req('GET','/api/public-substitutions/'+a['public_slug']);assert len(data['legend'])==8 and data['days'][2]['entries']==[{'student':'QA C.','substitution':'Turkey Lunch'}]
 req('POST','/api/substitutions/'+original+'/edit',{'service_date':'2026-12-02','code':'A'},clc)
 option('D','enabled',False);assert 'D' not in metadata()['sub_enabled_codes'];assert get('substitutions',original)['code']=='A'
 assert all(x['label']!='Turkey Lunch' for x in req('GET','/api/public-substitutions/'+a['public_slug'])['legend'])
 # Direct record creates also enforce the enabled set, not just the UI route.
 req('POST','/api/collections/substitutions/records',{'daycare':a['id'],'student':child['id'],'service_date':'2026-12-03','weekday':'Thursday','recurring':True,'code':'D'},clc,400)
 # Upcoming approved and pending one-off requests retain their assigned choices.
 request=create('lunch_requests',{'daycare':a['id'],'kind':'lunch','student_label':'QA Trial','service_date':'2099-12-01','status':'approved','code':'E'})
 option('E','enabled',False,expected=400);patch('lunch_requests',request['id'],{'status':'deleted'});option('E','enabled',False)
 # Extra slots cannot be assigned through the one-off endpoint when disabled.
 req('POST','/api/billing',{'daycare':a['id'],'action':'request','kind':'lunch','student_label':'QA Trial','classroom':room['id'],'service_dates':['2026-12-03'],'note':'QA','code':'D'},clc,400)
 # Hot schema installation adds all 8 enum values without resetting toggles or labels.
 collection=req('GET','/api/collections/daycares',token=supertoken)
 req('PATCH','/api/collections/'+collection['id'],{'fields':[f for f in collection['fields'] if f['name'] not in ['sub_d_label','sub_e_label','sub_f_label','sub_g_label']]},supertoken)
 collection=req('GET','/api/collections/substitutions',token=supertoken)
 for field in collection['fields']:
  if field['name']=='code':field['values']=['A','B','C','V']
 req('PATCH','/api/collections/'+collection['id'],{'fields':collection['fields']},supertoken)
 before=get('daycares',a['id'])['sub_enabled_codes'];option('F','description','Updated Friday Lunch')
 after=get('daycares',a['id']);assert after['sub_enabled_codes']==before and after['sub_option_names']['D']=='Turkey Lunch'
 collection=req('GET','/api/collections/substitutions',token=supertoken);assert len(next(f for f in collection['fields'] if f['name']=='code')['values'])==8
 print('PASS eight options: legacy defaults, 8-slot schema, per-school toggles, admin permissions, create/edit validation, assignment guardrail including direct writes, public legend, upcoming requests and hot schema preservation')
except Exception:
 log.flush();print((tmp/'server.log').read_text()[-5000:]);raise
finally:
 if server:server.terminate();server.wait(timeout=10)
 log.close();shutil.rmtree(tmp)
