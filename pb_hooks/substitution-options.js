const codes=['A','B','C','V','D','E','F','G'];
const defaults=codes.slice(0,4);
function enabledCodes(school){
  let value;try{value=JSON.parse(school.getString('sub_enabled_codes')||'null');}catch(_){value=null;}
  return codes.filter(code=>(Array.isArray(value)?value:defaults).includes(code));
}
function isEnabled(school,code){return enabledCodes(school).includes(String(code));}
function names(school){return JSON.parse(school.getString('sub_option_names')||'null')||{};}
function options(school){const result={};for(const code of enabledCodes(school))result[code]=school.getString('sub_'+code.toLowerCase()+'_label');return result;}
function ensure(app){
  app.runInTransaction(tx=>{
    const school=tx.findCollectionByNameOrId('daycares');let changed=false;
    for(const name of ['sub_option_names','sub_enabled_codes'])if(!school.fields.getByName(name)){school.fields.add(new JSONField({name,maxSize:2000}));changed=true;}
    for(const code of codes.slice(4)){const name='sub_'+code.toLowerCase()+'_label';if(!school.fields.getByName(name)){school.fields.add(new TextField({name,max:100}));changed=true;}}
    if(changed)tx.save(school);
    const subs=tx.findCollectionByNameOrId('substitutions'),field=subs.fields.getByName('code');
    if(codes.some(code=>!Array.from(field.values).includes(code))){field.values=codes;tx.save(subs);}
  });
}
function assertCanDisable(app,school,code){
  if(app.findRecordsByFilter('substitutions','daycare = {:school} && code = {:code} && recurring = true','',1,0,{school:school.id,code}).length)throw new Error('This option is assigned to a student. Reassign or remove those substitutions before disabling it.');
  const date=require(__hooks+'/billing-lib.js').nyDate();
  if(app.findRecordsByFilter('lunch_requests','daycare = {:school} && code = {:code} && kind = "lunch" && service_date >= {:date} && (status = "pending" || status = "approved")','',1,0,{school:school.id,code,date}).length)throw new Error('This option is used by an upcoming lunch request. Reassign or remove that request before disabling it.');
}
function validateSchoolChange(app,school){
  const before=school.original();
  if(before.getString('sub_enabled_codes')===school.getString('sub_enabled_codes')&&before.getString('sub_option_names')===school.getString('sub_option_names'))return;
  const raw=JSON.parse(school.getString('sub_enabled_codes')||'null');
  if(raw!==null&&(!Array.isArray(raw)||raw.length>8||new Set(raw).size!==raw.length||raw.some(code=>!codes.includes(code))))throw new Error('Choose up to eight valid substitution options.');
  const active=enabledCodes(school),labels=names(school),seen=new Set();
  for(const code of active){const label=String(labels[code]||code).trim().toLowerCase();if(seen.has(label))throw new Error('Each enabled substitution label must be different.');seen.add(label);}
  for(const code of enabledCodes(before))if(!active.includes(code))assertCanDisable(app,school,code);
}
function validateAssignment(app,row){
  const code=row.getString('code');if(!code)return;
  const school=app.findRecordById('daycares',row.getString('daycare'));
  if(!school.getBool('allow_substitutions')||!isEnabled(school,code))throw new Error('Choose an enabled substitution option for this school.');
}
function save(app,actor,body){
  if(!actor||!actor.getBool('active')||actor.getString('role')!=='clc_admin')throw new Error('CLC admin access is required.');
  const code=String(body.code||''),field=String(body.field||'');
  if(!codes.includes(code)||!['name','description','enabled'].includes(field))throw new Error('Choose a valid substitution option and setting.');
  if(field==='enabled'&&typeof body.value!=='boolean')throw new Error('Choose whether this option is enabled.');
  const value=field==='enabled'?body.value:String(body.value||'').trim();
  if(field==='name'&&(!value||value.length>40)||field==='description'&&value.length>100)throw new Error('Enter a label (1–40 characters) or description (up to 100 characters).');
  ensure(app);
  app.runInTransaction(tx=>{
    const school=tx.findRecordById('daycares',String(body.daycare||''));
    if(field==='name'){const labels=names(school);labels[code]=value;school.set('sub_option_names',labels);}
    else if(field==='description')school.set('sub_'+code.toLowerCase()+'_label',value);
    else{const selected=enabledCodes(school).filter(item=>item!==code);if(value)selected.push(code);school.set('sub_enabled_codes',codes.filter(item=>selected.includes(item)));}
    validateSchoolChange(tx,school);
    require(__hooks+'/audit-lib.js').save(tx,school,actor);
  });
}
module.exports={codes,defaults,enabledCodes,isEnabled,names,options,ensure,assertCanDisable,validateSchoolChange,validateAssignment,save};
