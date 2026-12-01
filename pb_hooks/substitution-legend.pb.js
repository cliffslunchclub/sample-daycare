routerAdd('POST','/api/substitution-legend',e=>{
  if(!e.auth||!e.auth.getBool('active')||e.auth.getString('role')!=='clc_admin')return e.json(403,{message:'CLC admin access is required.'});
  try{require(__hooks+'/substitution-options.js').save(e.app,e.auth,e.requestInfo().body||{});return e.json(200,{message:'Saved'});}
  catch(error){const message=String(error.message||error),known=['This option is assigned to a student. Reassign or remove those substitutions before disabling it.','This option is used by an upcoming lunch request. Reassign or remove that request before disabling it.','Each enabled substitution label must be different.','Choose up to eight valid substitution options.','Choose a valid substitution option and setting.','Choose whether this option is enabled.','Enter a label (1–40 characters) or description (up to 100 characters).'];return e.json(400,{message:known.includes(message)?message:'Could not save the substitution legend. Please try again.'});}
});
// Enforce the same guardrail for direct record updates and audit restoration.
onRecordUpdate(e=>{const lib=require(__hooks+'/substitution-options.js');e.app.runInTransaction(tx=>{e.app=tx;lib.validateSchoolChange(tx,e.record);e.next();});},'daycares');
onRecordCreate(e=>{e.app.runInTransaction(tx=>{e.app=tx;require(__hooks+'/substitution-options.js').validateAssignment(tx,e.record);e.next();});},'substitutions');
onRecordUpdate(e=>{const before=e.record.original();if(['code','daycare','recurring'].every(key=>before.getString(key)===e.record.getString(key)))return e.next();e.app.runInTransaction(tx=>{e.app=tx;require(__hooks+'/substitution-options.js').validateAssignment(tx,e.record);e.next();});},'substitutions');
