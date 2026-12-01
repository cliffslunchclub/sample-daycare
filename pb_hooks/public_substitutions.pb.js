routerAdd('GET','/api/public-substitutions/{slug}',e=>{
  e.response.header().set('Cache-Control','no-store');
  try{
    const slug=String(e.request.pathValue('slug')||'');
    if(!/^[a-z0-9-]{1,100}$/.test(slug))return e.json(404,{message:'Public substitutions are not available.'});
    let result;e.app.runInTransaction(tx=>{const school=tx.findFirstRecordByFilter('daycares','public_slug = {:slug}',{slug});result=require(__hooks+'/public-substitutions.js').build(tx,school);});
    return e.json(200,result);
  }catch(_){return e.json(404,{message:'Public substitutions are not available.'});}
});
routerAdd('POST','/api/public-substitutions-settings',e=>{
  if(!e.auth||!e.auth.getBool('active')||e.auth.getString('role')!=='clc_admin')return e.json(403,{message:'CLC admin access is required.'});
  try{require(__hooks+'/public-substitutions.js').save(e.app,e.auth,e.requestInfo().body||{});return e.json(200,{saved:true});}
  catch(_){return e.json(400,{message:'Could not save public substitution visibility. Please try again.'});}
});
