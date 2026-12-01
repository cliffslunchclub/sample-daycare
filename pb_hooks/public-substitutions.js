const days=['Monday','Tuesday','Wednesday','Thursday','Friday'];
function enabled(school){
  const configured=school.collection().fields.getByName('public_substitutions_enabled');
  return school.getBool('active') && school.getBool('allow_substitutions') && (configured?school.getBool('public_substitutions_enabled'):school.getString('public_slug')==='lightbridge-bergenfield');
}
function ensure(app){
  app.runInTransaction(tx=>{
    const collection=tx.findCollectionByNameOrId('daycares');
    if(collection.fields.getByName('public_substitutions_enabled'))return;
    collection.fields.add(new BoolField({name:'public_substitutions_enabled'}));tx.save(collection);
    for(const school of tx.findRecordsByFilter('daycares','public_slug = "lightbridge-bergenfield"','',0,0)){
      school.set('public_substitutions_enabled',true);tx.save(school);
    }
  });
}
function shortName(name){
  const parts=String(name||'').trim().split(/\s+/).filter(Boolean);
  return parts.length>1?parts[0]+' '+Array.from(parts[parts.length-1])[0]+'.':parts[0]||'Student';
}
function build(app,school){
  if(!enabled(school))throw new Error('Not available');
  const codes=require(__hooks+'/substitution-options.js').enabledCodes(school);
  const schoolId=school.id,today=require(__hooks+'/billing-lib.js').nyDate();
  const rooms=app.findRecordsByFilter('classrooms','daycare = {:school} && active = true','age_order,name',0,0,{school:schoolId});
  const students=app.findRecordsByFilter('students','daycare = {:school} && active = true','name',0,0,{school:schoolId});
  const subs=app.findRecordsByFilter('substitutions','daycare = {:school} && recurring = true','',0,0,{school:schoolId});
  const names=JSON.parse(school.getString('sub_option_names')||'{}')||{},seen={},output=days.map(day=>({day,entries:[]}));
  subs.sort((a,b)=>b.getString('updated').localeCompare(a.getString('updated'))||b.id.localeCompare(a.id));
  for(const sub of subs){
    if(sub.getString('daycare')!==schoolId||!sub.getBool('recurring'))continue;
    const day=sub.getString('weekday'),code=sub.getString('code'),index=days.indexOf(day);
    if(index<0||!codes.includes(code))continue;
    const student=students.find(row=>row.id===sub.getString('student')&&row.getString('daycare')===schoolId&&row.getBool('active'));
    if(!student||(student.getString('last_lunch_date')&&student.getString('last_lunch_date').slice(0,10)<today))continue;
    if(!(JSON.parse(student.getString('service_days')||'[]')||[]).includes(day))continue;
    const room=rooms.find(row=>row.id===student.getString('classroom')&&row.getString('daycare')===schoolId&&row.getBool('active'));
    if(!room||seen[student.id+'|'+day])continue;
    seen[student.id+'|'+day]=true;
    output[index].entries.push({student:shortName(student.getString('name')),substitution:String(names[code]||code),order:rooms.indexOf(room)});
  }
  for(const day of output){day.entries.sort((a,b)=>a.order-b.order||a.student.localeCompare(b.student));for(const row of day.entries)delete row.order;}
  return {school_name:school.getString('name'),as_of:today,days:output,legend:codes.map(code=>({label:String(names[code]||code),description:school.getString('sub_'+code.toLowerCase()+'_label')}))};
}
function save(app,actor,body){
  if(!actor||!actor.getBool('active')||actor.getString('role')!=='clc_admin')throw new Error('CLC admin access is required.');
  if(typeof body.enabled!=='boolean'||!String(body.daycare||''))throw new Error('Choose a school and visibility setting.');
  ensure(app);
  app.runInTransaction(tx=>{const school=tx.findRecordById('daycares',String(body.daycare));school.set('public_substitutions_enabled',body.enabled);require(__hooks+'/audit-lib.js').save(tx,school,actor);});
}
module.exports={enabled,ensure,shortName,build,save};
